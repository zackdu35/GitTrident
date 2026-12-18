use std::collections::HashMap;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Mutex;

use git2::Repository;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Configure a background CLI command (`git`, `gh`) so it finds binaries reliably
/// on both macOS (.app Finder PATH) and Windows (Git for Windows / GitHub CLI)
/// without flashing a console window on Windows.
pub fn configure_cli_command(cmd: &mut Command) {
    cmd.env("PATH", enriched_path_env())
        .env("GIT_TERMINAL_PROMPT", "0");

    #[cfg(not(target_os = "windows"))]
    {
        cmd.env("LC_ALL", "C.UTF-8");
    }

    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
}

pub fn enriched_path_env() -> OsString {
    let mut paths: Vec<PathBuf> = std::env::var_os("PATH")
        .map(|p| std::env::split_paths(&p).collect())
        .unwrap_or_default();

    #[cfg(target_os = "windows")]
    {
        let mut extras = vec![
            PathBuf::from(r"C:\Program Files\Git\cmd"),
            PathBuf::from(r"C:\Program Files\Git\bin"),
            PathBuf::from(r"C:\Program Files (x86)\Git\cmd"),
            PathBuf::from(r"C:\Program Files\GitHub CLI"),
        ];
        if let Some(local_app) = dirs::data_local_dir() {
            extras.push(local_app.join("Programs").join("Git").join("cmd"));
            extras.push(local_app.join("GitHubDesktop").join("bin"));
        }
        if let Some(home) = dirs::home_dir() {
            extras.push(home.join(".cargo").join("bin"));
            extras.push(home.join("scoop").join("shims"));
        }
        for e in extras {
            if !paths.contains(&e) {
                paths.push(e);
            }
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        let mut extras = vec![
            PathBuf::from("/opt/homebrew/bin"),
            PathBuf::from("/usr/local/bin"),
            PathBuf::from("/usr/bin"),
            PathBuf::from("/bin"),
            PathBuf::from("/usr/sbin"),
            PathBuf::from("/sbin"),
        ];
        if let Some(home) = dirs::home_dir() {
            extras.push(home.join(".local").join("bin"));
            extras.push(home.join(".cargo").join("bin"));
        }
        for e in extras.into_iter().rev() {
            if !paths.contains(&e) {
                paths.insert(0, e);
            }
        }
    }

    std::env::join_paths(paths).unwrap_or_else(|_| OsString::from(""))
}

pub async fn run_git(repo_path: &str, args: &[&str]) -> Result<String, String> {
    let mut cmd = Command::new("git");
    cmd.args(args).current_dir(repo_path);
    configure_cli_command(&mut cmd);

    let output = cmd
        .output()
        .await
        .map_err(|e| format!("Échec d'exécution de git : {e}"))?;

    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        let msg = if !stderr.is_empty() { stderr } else { stdout };
        Err(msg)
    }
}

pub async fn run_git_with_stdin(
    repo_path: &str,
    args: &[&str],
    input: &str,
) -> Result<String, String> {
    let mut cmd = Command::new("git");
    cmd.args(args)
        .current_dir(repo_path)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    configure_cli_command(&mut cmd);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Échec de lancement de git : {e}"))?;

    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(input.as_bytes())
            .await
            .map_err(|e| format!("Échec d'écriture du patch vers git : {e}"))?;
    }

    let output = child
        .wait_with_output()
        .await
        .map_err(|e| format!("Erreur d'attente git : {e}"))?;

    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        Err(stderr)
    }
}

#[derive(Debug, Clone)]
pub enum UndoActionKind {
    SoftReset { before_sha: String, after_sha: String },
    HeadMove { before_ref: String, after_ref: String },
    HardOrKeepMove { before_sha: String, after_sha: String },
    StashPush,
    BranchCreated { branch_name: String, prev_ref: String },
}

#[derive(Debug, Clone)]
pub struct UndoRecord {
    pub label: String,
    pub kind: UndoActionKind,
}

#[derive(Default)]
pub struct UndoManager {
    undo_stacks: Mutex<HashMap<String, Vec<UndoRecord>>>,
    redo_stacks: Mutex<HashMap<String, Vec<UndoRecord>>>,
}

impl UndoManager {
    pub fn record(&self, repo_path: &str, record: UndoRecord) {
        if let Ok(mut u) = self.undo_stacks.lock() {
            u.entry(repo_path.to_string()).or_default().push(record);
        }
        if let Ok(mut r) = self.redo_stacks.lock() {
            r.remove(repo_path);
        }
    }

    pub fn status(&self, repo_path: &str) -> (bool, bool, Option<String>, Option<String>) {
        let undo_label = self
            .undo_stacks
            .lock()
            .ok()
            .and_then(|m| m.get(repo_path).and_then(|v| v.last().map(|r| r.label.clone())));
        let redo_label = self
            .redo_stacks
            .lock()
            .ok()
            .and_then(|m| m.get(repo_path).and_then(|v| v.last().map(|r| r.label.clone())));
        (
            undo_label.is_some(),
            redo_label.is_some(),
            undo_label,
            redo_label,
        )
    }

    pub fn pop_undo(&self, repo_path: &str) -> Option<UndoRecord> {
        self.undo_stacks
            .lock()
            .ok()
            .and_then(|mut m| m.get_mut(repo_path).and_then(|v| v.pop()))
    }

    pub fn push_redo(&self, repo_path: &str, rec: UndoRecord) {
        if let Ok(mut m) = self.redo_stacks.lock() {
            m.entry(repo_path.to_string()).or_default().push(rec);
        }
    }

    pub fn pop_redo(&self, repo_path: &str) -> Option<UndoRecord> {
        self.redo_stacks
            .lock()
            .ok()
            .and_then(|mut m| m.get_mut(repo_path).and_then(|v| v.pop()))
    }

    pub fn push_undo_without_clearing_redo(&self, repo_path: &str, rec: UndoRecord) {
        if let Ok(mut m) = self.undo_stacks.lock() {
            m.entry(repo_path.to_string()).or_default().push(rec);
        }
    }
}

pub fn current_head_sha(repo_path: &str) -> Option<String> {
    let repo = Repository::open(repo_path).ok()?;
    let head = repo.head().ok()?;
    head.peel_to_commit().ok().map(|c| c.id().to_string())
}

pub fn current_head_ref_or_sha(repo_path: &str) -> Option<String> {
    let repo = Repository::open(repo_path).ok()?;
    let detached = repo.head_detached().unwrap_or(false);
    let head = repo.head().ok()?;
    if !detached {
        if let Some(short) = head.shorthand() {
            return Some(short.to_string());
        }
    }
    head.peel_to_commit().ok().map(|c| c.id().to_string())
}

pub async fn execute_undo(repo_path: &str, manager: &UndoManager) -> Result<String, String> {
    let record = manager
        .pop_undo(repo_path)
        .ok_or_else(|| "Aucune action à annuler.".to_string())?;

    let res = match &record.kind {
        UndoActionKind::SoftReset { before_sha, .. } => {
            run_git(repo_path, &["reset", "--soft", before_sha]).await
        }
        UndoActionKind::HeadMove { before_ref, .. } => {
            run_git(repo_path, &["checkout", before_ref]).await
        }
        UndoActionKind::HardOrKeepMove { before_sha, .. } => {
            run_git(repo_path, &["reset", "--keep", before_sha]).await
        }
        UndoActionKind::StashPush => run_git(repo_path, &["stash", "pop"]).await,
        UndoActionKind::BranchCreated {
            branch_name,
            prev_ref,
        } => {
            let _ = run_git(repo_path, &["checkout", prev_ref]).await;
            run_git(repo_path, &["branch", "-D", branch_name]).await
        }
    };

    match res {
        Ok(_) => {
            let msg = format!("Annulé : {}", record.label);
            manager.push_redo(repo_path, record);
            Ok(msg)
        }
        Err(e) => {
            manager.push_undo_without_clearing_redo(repo_path, record);
            Err(e)
        }
    }
}

pub async fn execute_redo(repo_path: &str, manager: &UndoManager) -> Result<String, String> {
    let record = manager
        .pop_redo(repo_path)
        .ok_or_else(|| "Aucune action à rétablir.".to_string())?;

    let res = match &record.kind {
        UndoActionKind::SoftReset { after_sha, .. } => {
            run_git(repo_path, &["reset", "--soft", after_sha]).await
        }
        UndoActionKind::HeadMove { after_ref, .. } => {
            run_git(repo_path, &["checkout", after_ref]).await
        }
        UndoActionKind::HardOrKeepMove { after_sha, .. } => {
            run_git(repo_path, &["reset", "--keep", after_sha]).await
        }
        UndoActionKind::StashPush => run_git(repo_path, &["stash", "push", "-u"]).await,
        UndoActionKind::BranchCreated { branch_name, .. } => {
            run_git(repo_path, &["checkout", "-b", branch_name]).await
        }
    };

    match res {
        Ok(_) => {
            let msg = format!("Rétabli : {}", record.label);
            manager.push_undo_without_clearing_redo(repo_path, record);
            Ok(msg)
        }
        Err(e) => {
            manager.push_redo(repo_path, record);
            Err(e)
        }
    }
}

pub async fn discard_working_files(repo_path: &str, paths: &[String]) -> Result<(), String> {
    let repo = Repository::open(repo_path).map_err(|e| e.to_string())?;
    let mut tracked: Vec<&str> = Vec::new();
    let mut untracked: Vec<String> = Vec::new();

    for p in paths {
        match repo.status_file(Path::new(p)) {
            Ok(st)
                if st.contains(git2::Status::WT_NEW)
                    && !st.intersects(git2::Status::INDEX_NEW) =>
            {
                untracked.push(p.clone());
            }
            _ => tracked.push(p.as_str()),
        }
    }

    if !tracked.is_empty() {
        let mut args = vec!["checkout", "--"];
        args.extend(tracked);
        run_git(repo_path, &args).await?;
    }

    for rel in untracked {
        let full = Path::new(repo_path).join(&rel);
        if full.is_dir() {
            let _ = tokio::fs::remove_dir_all(&full).await;
        } else if full.exists() {
            let _ = tokio::fs::remove_file(&full).await;
        }
    }

    Ok(())
}

pub async fn discard_all_working_changes(repo_path: &str) -> Result<(), String> {
    if current_head_sha(repo_path).is_some() {
        run_git(repo_path, &["reset", "--hard", "HEAD"]).await?;
        run_git(repo_path, &["clean", "-fd"]).await?;
    } else {
        let _ = run_git(repo_path, &["rm", "--cached", "-r", "."]).await;
        run_git(repo_path, &["clean", "-fd"]).await?;
    }
    Ok(())
}

pub async fn append_to_gitignore(repo_path: &str, file_path: &str) -> Result<(), String> {
    let gi_path = Path::new(repo_path).join(".gitignore");
    let existing = tokio::fs::read_to_string(&gi_path)
        .await
        .unwrap_or_default();
    let entry = file_path.replace('\\', "/");
    if existing.lines().any(|l| l.trim() == entry) {
        return Ok(());
    }
    let mut updated = existing;
    if !updated.is_empty() && !updated.ends_with('\n') {
        updated.push('\n');
    }
    updated.push_str(&entry);
    updated.push('\n');
    tokio::fs::write(&gi_path, updated)
        .await
        .map_err(|e| format!("Impossible de mettre à jour .gitignore : {e}"))
}

pub async fn open_file_in_os_default(repo_path: &str, file_path: &str) -> Result<(), String> {
    let full = Path::new(repo_path).join(file_path);
    let full_str = full.to_string_lossy().to_string();

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(&full_str)
            .spawn()
            .map_err(|e| format!("Impossible d'ouvrir le fichier : {e}"))?;
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    {
        let mut cmd = Command::new("cmd");
        cmd.args(["/C", "start", "", &full_str])
            .creation_flags(CREATE_NO_WINDOW);
        cmd.spawn()
            .map_err(|e| format!("Impossible d'ouvrir le fichier : {e}"))?;
        return Ok(());
    }

    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    {
        Command::new("xdg-open")
            .arg(&full_str)
            .spawn()
            .map_err(|e| format!("Impossible d'ouvrir le fichier : {e}"))?;
        return Ok(());
    }
}

pub async fn reveal_file_in_file_manager(repo_path: &str, file_path: &str) -> Result<(), String> {
    let full = Path::new(repo_path).join(file_path);
    let full_str = full.to_string_lossy().to_string();

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .args(["-R", &full_str])
            .spawn()
            .map_err(|e| format!("Impossible d'ouvrir dans le Finder : {e}"))?;
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .arg(format!("/select,{full_str}"))
            .spawn()
            .map_err(|e| format!("Impossible d'ouvrir dans l'Explorateur : {e}"))?;
        return Ok(());
    }

    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    {
        let parent = full
            .parent()
            .unwrap_or_else(|| Path::new(repo_path))
            .to_string_lossy()
            .to_string();
        Command::new("xdg-open")
            .arg(&parent)
            .spawn()
            .map_err(|e| format!("Impossible d'ouvrir le dossier : {e}"))?;
        return Ok(());
    }
}

/// Cross-platform terminal launcher (macOS: iTerm / Terminal.app, Windows: Windows Terminal / PowerShell, Linux: x-terminal-emulator)
pub async fn open_in_terminal(repo_path: &str) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let iterm = Path::new("/Applications/iTerm.app");
        let app = if iterm.exists() { "iTerm" } else { "Terminal" };
        Command::new("open")
            .args(["-a", app, repo_path])
            .spawn()
            .map_err(|e| format!("Impossible d'ouvrir {app} : {e}"))?;
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    {
        // Try Windows Terminal (`wt.exe`) first, then fallback to PowerShell via `cmd /C start`
        if Command::new("wt")
            .args(["-d", repo_path])
            .spawn()
            .is_ok()
        {
            return Ok(());
        }

        let mut fallback = Command::new("cmd");
        fallback
            .args(["/C", "start", "powershell", "-NoExit"])
            .current_dir(repo_path)
            .creation_flags(CREATE_NO_WINDOW);
        fallback
            .spawn()
            .map_err(|e| format!("Impossible d'ouvrir PowerShell : {e}"))?;
        return Ok(());
    }

    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    {
        Command::new("x-terminal-emulator")
            .current_dir(repo_path)
            .spawn()
            .map_err(|e| format!("Impossible d'ouvrir le terminal : {e}"))?;
        return Ok(());
    }
}
