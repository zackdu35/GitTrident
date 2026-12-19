use std::collections::HashMap;
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Mutex;

use base64::Engine;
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
    run_git_with_github_token(repo_path, args, None).await
}

/// Runs a git CLI command, optionally injecting a GitHub HTTPS Bearer/Basic auth header
/// scoped strictly to `https://github.com/` via transient `GIT_CONFIG_*` env vars.
/// Never writes tokens to `.git/config`, never exposes tokens in CLI argv, and leaves SSH untouched.
pub async fn run_git_with_github_token(
    repo_path: &str,
    args: &[&str],
    github_token: Option<&str>,
) -> Result<String, String> {
    let mut cmd = Command::new("git");
    cmd.args(args).current_dir(repo_path);
    configure_cli_command(&mut cmd);

    if let Some(tok) = github_token.map(str::trim).filter(|s| !s.is_empty()) {
        let basic =
            base64::engine::general_purpose::STANDARD.encode(format!("x-access-token:{tok}"));
        cmd.env("GIT_CONFIG_COUNT", "2")
            .env("GIT_CONFIG_KEY_0", "credential.https://github.com.helper")
            .env("GIT_CONFIG_VALUE_0", "")
            .env("GIT_CONFIG_KEY_1", "http.https://github.com/.extraHeader")
            .env("GIT_CONFIG_VALUE_1", format!("Authorization: Basic {basic}"));
    }

    let output = cmd
        .output()
        .await
        .map_err(|e| format!("Failed to execute git: {e}"))?;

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
        .map_err(|e| format!("Failed to spawn git: {e}"))?;

    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(input.as_bytes())
            .await
            .map_err(|e| format!("Failed to write patch to git stdin: {e}"))?;
    }

    let output = child
        .wait_with_output()
        .await
        .map_err(|e| format!("Failed waiting for git process: {e}"))?;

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

pub fn resolve_default_remote(repo_path: &str, preferred: Option<&str>) -> Result<String, String> {
    if let Some(rem) = preferred.map(str::trim).filter(|s| !s.is_empty()) {
        return Ok(rem.to_string());
    }
    let repo = Repository::open(repo_path)
        .map_err(|e| format!("Failed to open repository: {e}"))?;
    let remotes = repo
        .remotes()
        .map_err(|e| format!("Failed to list remotes: {e}"))?;
    let names: Vec<String> = remotes.iter().flatten().map(|s| s.to_string()).collect();
    if names.iter().any(|n| n == "origin") {
        Ok("origin".to_string())
    } else if let Some(first) = names.into_iter().next() {
        Ok(first)
    } else {
        Err("No remote configured for this repository.".to_string())
    }
}

pub async fn push_tag_to_remote(
    repo_path: &str,
    tag_name: &str,
    remote: Option<&str>,
    github_token: Option<&str>,
) -> Result<String, String> {
    let clean = tag_name.trim();
    if clean.is_empty() {
        return Err("Tag name cannot be empty.".to_string());
    }
    let target_remote = resolve_default_remote(repo_path, remote)?;
    let refspec = format!("refs/tags/{clean}");
    run_git_with_github_token(
        repo_path,
        &["push", &target_remote, &refspec],
        github_token,
    )
    .await
}

pub async fn push_all_tags_to_remote(
    repo_path: &str,
    remote: Option<&str>,
    github_token: Option<&str>,
) -> Result<String, String> {
    let target_remote = resolve_default_remote(repo_path, remote)?;
    run_git_with_github_token(
        repo_path,
        &["push", &target_remote, "--tags"],
        github_token,
    )
    .await
}

pub async fn delete_remote_tag(
    repo_path: &str,
    tag_name: &str,
    remote: Option<&str>,
    github_token: Option<&str>,
) -> Result<String, String> {
    let clean = tag_name.trim();
    if clean.is_empty() {
        return Err("Tag name cannot be empty.".to_string());
    }
    let target_remote = resolve_default_remote(repo_path, remote)?;
    let refspec = format!(":refs/tags/{clean}");
    run_git_with_github_token(
        repo_path,
        &["push", &target_remote, &refspec],
        github_token,
    )
    .await
}

pub fn split_remote_ref(remote_ref: &str) -> Result<(String, String), String> {
    let clean = remote_ref.trim();
    let (remote, branch) = clean
        .split_once('/')
        .ok_or_else(|| format!("Invalid remote branch reference: '{remote_ref}'"))?;
    if remote.trim().is_empty() || branch.trim().is_empty() {
        return Err(format!("Invalid remote branch reference: '{remote_ref}'"));
    }
    Ok((remote.trim().to_string(), branch.trim().to_string()))
}

pub async fn delete_remote_branch_op(
    repo_path: &str,
    remote: &str,
    branch_name: &str,
    github_token: Option<&str>,
) -> Result<String, String> {
    let clean_remote = remote.trim();
    let clean_branch = branch_name.trim();
    if clean_remote.is_empty() || clean_branch.is_empty() {
        return Err("Remote and branch name are required.".to_string());
    }
    run_git_with_github_token(
        repo_path,
        &["push", clean_remote, "--delete", clean_branch],
        github_token,
    )
    .await
}

pub async fn execute_undo(repo_path: &str, manager: &UndoManager) -> Result<String, String> {
    let record = manager
        .pop_undo(repo_path)
        .ok_or_else(|| "Nothing to undo.".to_string())?;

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
            let msg = format!("Undone: {}", record.label);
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
        .ok_or_else(|| "Nothing to redo.".to_string())?;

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
            let msg = format!("Redone: {}", record.label);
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
        .map_err(|e| format!("Failed to update .gitignore: {e}"))
}

pub async fn open_file_in_os_default(repo_path: &str, file_path: &str) -> Result<(), String> {
    let full = Path::new(repo_path).join(file_path);
    let full_str = full.to_string_lossy().to_string();

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(&full_str)
            .spawn()
            .map_err(|e| format!("Failed to open file: {e}"))?;
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    {
        let mut cmd = Command::new("cmd");
        cmd.args(["/C", "start", "", &full_str])
            .creation_flags(CREATE_NO_WINDOW);
        cmd.spawn()
            .map_err(|e| format!("Failed to open file: {e}"))?;
        return Ok(());
    }

    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    {
        Command::new("xdg-open")
            .arg(&full_str)
            .spawn()
            .map_err(|e| format!("Failed to open file: {e}"))?;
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
            .map_err(|e| format!("Failed to reveal file in Finder: {e}"))?;
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .arg(format!("/select,{full_str}"))
            .spawn()
            .map_err(|e| format!("Failed to reveal file in Explorer: {e}"))?;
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
            .map_err(|e| format!("Failed to open folder: {e}"))?;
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
            .map_err(|e| format!("Failed to open {app}: {e}"))?;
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
            .map_err(|e| format!("Failed to open PowerShell: {e}"))?;
        return Ok(());
    }

    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    {
        Command::new("x-terminal-emulator")
            .current_dir(repo_path)
            .spawn()
            .map_err(|e| format!("Failed to open terminal: {e}"))?;
        return Ok(());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git_engine::{load_file_diff, load_repo_snapshot};
    use std::fs;
    use uuid::Uuid;

    struct TempOpsRepo {
        path: PathBuf,
    }

    impl TempOpsRepo {
        async fn new() -> Self {
            let dir = std::env::temp_dir().join(format!("git_trident_ops_test_{}", Uuid::new_v4()));
            fs::create_dir_all(&dir).unwrap();
            let repo = Self { path: dir };
            run_git(&repo.path_str(), &["init", "-b", "main"]).await.unwrap();
            run_git(&repo.path_str(), &["config", "user.name", "Test User"]).await.unwrap();
            run_git(&repo.path_str(), &["config", "user.email", "test@example.com"]).await.unwrap();
            run_git(&repo.path_str(), &["config", "commit.gpgsign", "false"]).await.unwrap();
            run_git(&repo.path_str(), &["config", "core.autocrlf", "false"]).await.unwrap();
            repo
        }

        fn path_str(&self) -> String {
            self.path.to_string_lossy().to_string()
        }

        fn write(&self, rel: &str, content: &str) {
            let full = self.path.join(rel);
            if let Some(p) = full.parent() {
                fs::create_dir_all(p).unwrap();
            }
            fs::write(full, content).unwrap();
        }
    }

    impl Drop for TempOpsRepo {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    #[test]
    fn test_enriched_path_env_is_parseable() {
        let env_path = enriched_path_env();
        let entries: Vec<PathBuf> = std::env::split_paths(&env_path).collect();
        assert!(!entries.is_empty());
    }

    #[tokio::test]
    async fn test_commit_undo_and_redo_lifecycle() {
        let repo = TempOpsRepo::new().await;
        let p = repo.path_str();
        let undo = UndoManager::default();

        // Base commit
        repo.write("README.md", "v1\n");
        run_git(&p, &["add", "README.md"]).await.unwrap();
        run_git(&p, &["commit", "-m", "Base"]).await.unwrap();
        let before_sha = current_head_sha(&p).unwrap();

        // Second commit tracked by UndoManager
        repo.write("feature.txt", "hello\n");
        run_git(&p, &["add", "feature.txt"]).await.unwrap();
        run_git(&p, &["commit", "-m", "Add feature"]).await.unwrap();
        let after_sha = current_head_sha(&p).unwrap();
        assert_ne!(before_sha, after_sha);

        undo.record(
            &p,
            UndoRecord {
                label: "Commit 'Add feature'".to_string(),
                kind: UndoActionKind::SoftReset {
                    before_sha: before_sha.clone(),
                    after_sha: after_sha.clone(),
                },
            },
        );

        let (can_u, can_r, _, _) = undo.status(&p);
        assert!(can_u);
        assert!(!can_r);

        // Undo -> HEAD reverts to before_sha, feature.txt returns to Staged!
        execute_undo(&p, &undo).await.unwrap();
        assert_eq!(current_head_sha(&p).as_deref(), Some(before_sha.as_str()));
        let snap = load_repo_snapshot(&p, 20, false, true, None, None).unwrap();
        assert_eq!(snap.staged_files.len(), 1);
        assert_eq!(snap.staged_files[0].path, "feature.txt");

        // Redo -> restores exact after_sha and clean working tree!
        execute_redo(&p, &undo).await.unwrap();
        assert_eq!(current_head_sha(&p).as_deref(), Some(after_sha.as_str()));
        let snap2 = load_repo_snapshot(&p, 20, true, false, None, None).unwrap();
        assert!(snap2.staged_files.is_empty());
    }

    #[tokio::test]
    async fn test_branch_create_undo_and_redo() {
        let repo = TempOpsRepo::new().await;
        let p = repo.path_str();
        let undo = UndoManager::default();

        repo.write("a.txt", "init\n");
        run_git(&p, &["add", "a.txt"]).await.unwrap();
        run_git(&p, &["commit", "-m", "init"]).await.unwrap();

        let prev_ref = current_head_ref_or_sha(&p).unwrap();
        run_git(&p, &["checkout", "-b", "feat/undo-test"]).await.unwrap();
        undo.record(
            &p,
            UndoRecord {
                label: "Create branch feat/undo-test".to_string(),
                kind: UndoActionKind::BranchCreated {
                    branch_name: "feat/undo-test".to_string(),
                    prev_ref,
                },
            },
        );
        assert_eq!(current_head_ref_or_sha(&p).as_deref(), Some("feat/undo-test"));

        execute_undo(&p, &undo).await.unwrap();
        assert_eq!(current_head_ref_or_sha(&p).as_deref(), Some("main"));

        execute_redo(&p, &undo).await.unwrap();
        assert_eq!(current_head_ref_or_sha(&p).as_deref(), Some("feat/undo-test"));
    }

    #[tokio::test]
    async fn test_hunk_stage_unstage_and_discard_end_to_end() {
        let repo = TempOpsRepo::new().await;
        let p = repo.path_str();
        let base: String = (1..=24).map(|i| format!("row {i}\n")).collect();
        repo.write("code.rs", &base);
        run_git(&p, &["add", "code.rs"]).await.unwrap();
        run_git(&p, &["commit", "-m", "Initial code"]).await.unwrap();

        // Create 2 distinct hunks
        let modified = base
            .replace("row 2\n", "row 2 modified\n")
            .replace("row 22\n", "row 22 modified\n");
        repo.write("code.rs", &modified);

        let diff = load_file_diff(&p, "code.rs", false, None).unwrap();
        assert_eq!(diff.hunks.len(), 2);

        // Stage ONLY hunk 0
        run_git_with_stdin(
            &p,
            &["apply", "--cached", "--unidiff-zero", "--whitespace=nowarn"],
            &diff.hunks[0].patch,
        )
        .await
        .expect("stage hunk 0 should succeed");

        let staged_diff = load_file_diff(&p, "code.rs", true, None).unwrap();
        let unstaged_diff = load_file_diff(&p, "code.rs", false, None).unwrap();
        assert_eq!(staged_diff.hunks.len(), 1);
        assert_eq!(unstaged_diff.hunks.len(), 1);

        // Unstage hunk 0
        run_git_with_stdin(
            &p,
            &[
                "apply",
                "--cached",
                "--reverse",
                "--unidiff-zero",
                "--whitespace=nowarn",
            ],
            &staged_diff.hunks[0].patch,
        )
        .await
        .expect("unstage hunk 0 should succeed");

        let after_unstage = load_repo_snapshot(&p, 10, false, false, None, None).unwrap();
        assert!(after_unstage.staged_files.is_empty());
        assert_eq!(after_unstage.unstaged_files.len(), 1);

        // Discard hunk 1 from workdir
        run_git_with_stdin(
            &p,
            &["apply", "--reverse", "--unidiff-zero", "--whitespace=nowarn"],
            &diff.hunks[1].patch,
        )
        .await
        .expect("discard hunk 1 should succeed");

        let remaining = load_file_diff(&p, "code.rs", false, None).unwrap();
        assert_eq!(remaining.hunks.len(), 1);
        assert!(remaining.hunks[0].patch.contains("row 2 modified"));
    }

    #[tokio::test]
    async fn test_discard_files_and_discard_all_working_changes() {
        let repo = TempOpsRepo::new().await;
        let p = repo.path_str();
        repo.write("tracked.txt", "original\n");
        run_git(&p, &["add", "tracked.txt"]).await.unwrap();
        run_git(&p, &["commit", "-m", "Base"]).await.unwrap();

        // Modify tracked + create untracked
        repo.write("tracked.txt", "dirty\n");
        repo.write("temp_untracked.txt", "delete me\n");

        discard_working_files(
            &p,
            &["tracked.txt".to_string(), "temp_untracked.txt".to_string()],
        )
        .await
        .unwrap();
        assert_eq!(
            fs::read_to_string(repo.path.join("tracked.txt"))
                .unwrap()
                .replace("\r\n", "\n"),
            "original\n"
        );
        assert!(!repo.path.join("temp_untracked.txt").exists());

        // Test discard_all_working_changes across staged + unstaged + untracked
        repo.write("tracked.txt", "staged change\n");
        run_git(&p, &["add", "tracked.txt"]).await.unwrap();
        repo.write("new_staged.txt", "staged new\n");
        run_git(&p, &["add", "new_staged.txt"]).await.unwrap();
        repo.write("untracked2.txt", "junk\n");

        discard_all_working_changes(&p).await.unwrap();
        let snap = load_repo_snapshot(&p, 10, false, false, None, None).unwrap();
        assert!(snap.staged_files.is_empty());
        assert!(snap.unstaged_files.is_empty());
        assert!(!repo.path.join("untracked2.txt").exists());
    }

    #[tokio::test]
    async fn test_stash_push_and_undo_pop() {
        let repo = TempOpsRepo::new().await;
        let p = repo.path_str();
        let undo = UndoManager::default();

        repo.write("app.txt", "v1\n");
        run_git(&p, &["add", "app.txt"]).await.unwrap();
        run_git(&p, &["commit", "-m", "Base"]).await.unwrap();

        repo.write("app.txt", "wip change\n");
        run_git(&p, &["stash", "push", "-u"]).await.unwrap();
        undo.record(
            &p,
            UndoRecord {
                label: "Stash".to_string(),
                kind: UndoActionKind::StashPush,
            },
        );

        let snap_stashed = load_repo_snapshot(&p, 10, true, false, None, None).unwrap();
        assert!(snap_stashed.unstaged_files.is_empty());
        assert_eq!(snap_stashed.stashes.len(), 1);

        execute_undo(&p, &undo).await.unwrap();
        let snap_restored = load_repo_snapshot(&p, 10, false, true, None, None).unwrap();
        assert_eq!(snap_restored.unstaged_files.len(), 1);
        assert!(snap_restored.stashes.is_empty());
    }

    #[tokio::test]
    async fn test_append_to_gitignore_deduplicates_and_normalizes() {
        let repo = TempOpsRepo::new().await;
        let p = repo.path_str();

        append_to_gitignore(&p, r"docs\secret.docx").await.unwrap();
        append_to_gitignore(&p, "docs/secret.docx").await.unwrap();
        append_to_gitignore(&p, "build/output.log").await.unwrap();

        let content = fs::read_to_string(repo.path.join(".gitignore")).unwrap();
        assert_eq!(content, "docs/secret.docx\nbuild/output.log\n");
    }

    #[tokio::test]
    async fn test_push_single_tag_push_all_tags_and_delete_remote_tag() {
        let repo = TempOpsRepo::new().await;
        let p = repo.path_str();

        // Create a local bare repository to act as `origin`
        let bare_dir =
            std::env::temp_dir().join(format!("git_trident_bare_remote_{}", Uuid::new_v4()));
        fs::create_dir_all(&bare_dir).unwrap();
        let bare_str = bare_dir.to_string_lossy().to_string();
        run_git(&bare_str, &["init", "--bare"]).await.unwrap();

        repo.write("README.md", "# Release Test\n");
        run_git(&p, &["add", "README.md"]).await.unwrap();
        run_git(&p, &["commit", "-m", "Initial commit"]).await.unwrap();
        run_git(&p, &["remote", "add", "origin", &bare_str])
            .await
            .unwrap();

        // Create two local tags AND a branch matching the first tag name to test refs/tags/ disambiguation
        run_git(&p, &["tag", "Release-1.0.0"]).await.unwrap();
        run_git(&p, &["branch", "Release-1.0.0"]).await.unwrap();
        run_git(&p, &["tag", "-a", "Release-1.1.0", "-m", "Annotated release"])
            .await
            .unwrap();

        // 1. Push only Release-1.0.0
        push_tag_to_remote(&p, "Release-1.0.0", Some("origin"), None)
            .await
            .expect("push single tag should succeed");

        let bare_tags_after_single = run_git(&bare_str, &["tag", "--list"]).await.unwrap();
        assert_eq!(bare_tags_after_single.trim(), "Release-1.0.0");

        // 2. Push all tags using default remote resolution
        push_all_tags_to_remote(&p, None, None)
            .await
            .expect("push all tags should succeed");

        let bare_tags_after_all = run_git(&bare_str, &["tag", "--list"]).await.unwrap();
        let mut list: Vec<&str> = bare_tags_after_all.lines().collect();
        list.sort();
        assert_eq!(list, vec!["Release-1.0.0", "Release-1.1.0"]);

        // 3. Delete Release-1.0.0 from remote
        delete_remote_tag(&p, "Release-1.0.0", Some("origin"), None)
            .await
            .expect("delete remote tag should succeed");

        let bare_tags_after_delete = run_git(&bare_str, &["tag", "--list"]).await.unwrap();
        assert_eq!(bare_tags_after_delete.trim(), "Release-1.1.0");

        let _ = fs::remove_dir_all(&bare_dir);
    }

    #[tokio::test]
    async fn test_push_tag_validation_and_missing_remote_errors() {
        let repo = TempOpsRepo::new().await;
        let p = repo.path_str();

        let empty_err = push_tag_to_remote(&p, "   ", None, None).await.unwrap_err();
        assert!(empty_err.contains("cannot be empty"));

        let no_remote_err = push_tag_to_remote(&p, "v1.0.0", None, None)
            .await
            .unwrap_err();
        assert!(no_remote_err.contains("No remote configured"));
    }

    #[tokio::test]
    async fn test_delete_remote_branch_with_slash_name() {
        let repo = TempOpsRepo::new().await;
        let p = repo.path_str();

        let bare_dir =
            std::env::temp_dir().join(format!("git_trident_bare_branch_{}", Uuid::new_v4()));
        fs::create_dir_all(&bare_dir).unwrap();
        let bare_str = bare_dir.to_string_lossy().to_string();
        run_git(&bare_str, &["init", "--bare"]).await.unwrap();

        repo.write("app.rs", "fn main() {}\n");
        run_git(&p, &["add", "app.rs"]).await.unwrap();
        run_git(&p, &["commit", "-m", "Init"]).await.unwrap();
        run_git(&p, &["remote", "add", "origin", &bare_str])
            .await
            .unwrap();
        run_git(&p, &["push", "-u", "origin", "main"])
            .await
            .unwrap();

        run_git(&p, &["checkout", "-b", "feature/login-v2"])
            .await
            .unwrap();
        run_git(&p, &["push", "-u", "origin", "feature/login-v2"])
            .await
            .unwrap();

        let (rem, br) = split_remote_ref("origin/feature/login-v2").unwrap();
        assert_eq!(rem, "origin");
        assert_eq!(br, "feature/login-v2");

        delete_remote_branch_op(&p, &rem, &br, None)
            .await
            .expect("delete remote branch should succeed");

        let bare_heads = run_git(&bare_str, &["for-each-ref", "--format=%(refname:short)", "refs/heads"])
            .await
            .unwrap();
        assert!(!bare_heads.contains("feature/login-v2"));
        assert!(bare_heads.contains("main"));

        let _ = fs::remove_dir_all(&bare_dir);
    }
}
