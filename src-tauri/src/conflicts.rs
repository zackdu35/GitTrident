use std::fs;
use std::path::{Component, Path, PathBuf};

use git2::{Repository, RepositoryState};
use tokio::process::Command;

use crate::git_ops::{configure_cli_command, run_git};
use crate::models::{ConflictFileContent, ConflictSegment};

/// Safely resolves a repo-relative path and rejects path traversal outside the repo.
fn resolve_safe_repo_file(repo_path: &str, rel_path: &str) -> Result<PathBuf, String> {
    let rel = Path::new(rel_path);
    for comp in rel.components() {
        if matches!(comp, Component::ParentDir | Component::RootDir | Component::Prefix(_)) {
            return Err("Invalid file path outside repository.".to_string());
        }
    }
    Ok(Path::new(repo_path).join(rel))
}

/// Parses standard Git 2-way (`<<<<<<<` / `=======` / `>>>>>>>`) and 3-way diff3
/// (`<<<<<<<` / `|||||||` / `=======` / `>>>>>>>`) conflict markers into structured segments.
pub fn parse_conflict_content(path: &str, raw: &str) -> ConflictFileContent {
    let lines: Vec<String> = raw
        .split('\n')
        .map(|l| l.strip_suffix('\r').unwrap_or(l).to_string())
        .collect();

    // Handle trailing empty string after final newline cleanly during reconstruction,
    // while keeping line-by-line parsing exact.
    let mut segments: Vec<ConflictSegment> = Vec::new();
    let mut context_buf: Vec<String> = Vec::new();
    let mut conflict_idx: usize = 0;

    let mut i = 0;
    while i < lines.len() {
        let line = &lines[i];
        if line.starts_with("<<<<<<<") {
            let ours_label = line
                .trim_start_matches('<')
                .trim()
                .to_string();
            let mut ours_lines: Vec<String> = Vec::new();
            let mut base_lines: Vec<String> = Vec::new();
            let mut theirs_lines: Vec<String> = Vec::new();
            let mut theirs_label = String::new();

            #[derive(PartialEq)]
            enum Section {
                Ours,
                Base,
                Theirs,
            }
            let mut section = Section::Ours;
            let mut j = i + 1;
            let mut closed = false;

            while j < lines.len() {
                let cur = &lines[j];
                if cur.starts_with("|||||||") && section == Section::Ours {
                    section = Section::Base;
                } else if cur.starts_with("=======") && section != Section::Theirs {
                    section = Section::Theirs;
                } else if cur.starts_with(">>>>>>>") && section == Section::Theirs {
                    theirs_label = cur.trim_start_matches('>').trim().to_string();
                    closed = true;
                    break;
                } else {
                    match section {
                        Section::Ours => ours_lines.push(cur.clone()),
                        Section::Base => base_lines.push(cur.clone()),
                        Section::Theirs => theirs_lines.push(cur.clone()),
                    }
                }
                j += 1;
            }

            if closed {
                if !context_buf.is_empty() {
                    segments.push(ConflictSegment {
                        kind: "context".to_string(),
                        index: None,
                        ours_label: None,
                        theirs_label: None,
                        lines: std::mem::take(&mut context_buf),
                        ours_lines: Vec::new(),
                        base_lines: Vec::new(),
                        theirs_lines: Vec::new(),
                    });
                }

                segments.push(ConflictSegment {
                    kind: "conflict".to_string(),
                    index: Some(conflict_idx),
                    ours_label: Some(if ours_label.is_empty() {
                        "HEAD".to_string()
                    } else {
                        ours_label
                    }),
                    theirs_label: Some(if theirs_label.is_empty() {
                        "Incoming".to_string()
                    } else {
                        theirs_label
                    }),
                    lines: Vec::new(),
                    ours_lines,
                    base_lines,
                    theirs_lines,
                });
                conflict_idx += 1;
                i = j + 1;
                continue;
            }
        }

        context_buf.push(line.clone());
        i += 1;
    }

    if !context_buf.is_empty() {
        segments.push(ConflictSegment {
            kind: "context".to_string(),
            index: None,
            ours_label: None,
            theirs_label: None,
            lines: context_buf,
            ours_lines: Vec::new(),
            base_lines: Vec::new(),
            theirs_lines: Vec::new(),
        });
    }

    ConflictFileContent {
        path: path.to_string(),
        conflict_count: conflict_idx,
        is_binary: false,
        raw_content: raw.to_string(),
        segments,
    }
}

/// Applies a resolution choice (`ours`, `theirs`, `both_ours_first`, `both_theirs_first`)
/// to a single conflict block index and returns the reconstructed file text preserving EOL style.
pub fn apply_conflict_choice(
    raw: &str,
    conflict_index: usize,
    choice: &str,
) -> Result<String, String> {
    let eol = if raw.contains("\r\n") { "\r\n" } else { "\n" };
    let parsed = parse_conflict_content("", raw);
    if conflict_index >= parsed.conflict_count {
        return Err(format!(
            "Conflict block #{conflict_index} not found (only {} blocks present).",
            parsed.conflict_count
        ));
    }

    let mut out_lines: Vec<String> = Vec::new();
    for seg in parsed.segments {
        if seg.kind == "context" {
            out_lines.extend(seg.lines);
        } else if seg.index == Some(conflict_index) {
            match choice {
                "ours" => out_lines.extend(seg.ours_lines),
                "theirs" => out_lines.extend(seg.theirs_lines),
                "both_ours_first" | "both" => {
                    out_lines.extend(seg.ours_lines);
                    out_lines.extend(seg.theirs_lines);
                }
                "both_theirs_first" => {
                    out_lines.extend(seg.theirs_lines);
                    out_lines.extend(seg.ours_lines);
                }
                other => return Err(format!("Unknown conflict resolution choice: {other}")),
            }
        } else {
            // Re-emit unresolved conflict block untouched
            let ours_lbl = seg.ours_label.as_deref().unwrap_or("HEAD");
            let theirs_lbl = seg.theirs_label.as_deref().unwrap_or("Incoming");
            out_lines.push(format!("<<<<<<< {ours_lbl}"));
            out_lines.extend(seg.ours_lines);
            if !seg.base_lines.is_empty() {
                out_lines.push("||||||| base".to_string());
                out_lines.extend(seg.base_lines);
            }
            out_lines.push("=======".to_string());
            out_lines.extend(seg.theirs_lines);
            out_lines.push(format!(">>>>>>> {theirs_lbl}"));
        }
    }

    Ok(out_lines.join(eol))
}

pub fn load_conflict_file(repo_path: &str, file_path: &str) -> Result<ConflictFileContent, String> {
    let full = resolve_safe_repo_file(repo_path, file_path)?;
    let bytes = fs::read(&full).map_err(|e| format!("Failed to read '{file_path}': {e}"))?;
    let is_binary = bytes.iter().take(8192).any(|&b| b == 0);
    if is_binary {
        return Ok(ConflictFileContent {
            path: file_path.to_string(),
            conflict_count: 1,
            is_binary: true,
            raw_content: String::new(),
            segments: Vec::new(),
        });
    }
    let raw = String::from_utf8_lossy(&bytes).to_string();
    Ok(parse_conflict_content(file_path, &raw))
}

pub fn resolve_conflict_block_in_file(
    repo_path: &str,
    file_path: &str,
    conflict_index: usize,
    choice: &str,
) -> Result<ConflictFileContent, String> {
    let full = resolve_safe_repo_file(repo_path, file_path)?;
    let raw = fs::read_to_string(&full)
        .map_err(|e| format!("Failed to read '{file_path}': {e}"))?;
    let updated = apply_conflict_choice(&raw, conflict_index, choice)?;
    fs::write(&full, &updated).map_err(|e| format!("Failed to write '{file_path}': {e}"))?;
    Ok(parse_conflict_content(file_path, &updated))
}

pub async fn save_conflict_file(
    repo_path: &str,
    file_path: &str,
    content: &str,
    mark_resolved: bool,
) -> Result<ConflictFileContent, String> {
    let full = resolve_safe_repo_file(repo_path, file_path)?;
    fs::write(&full, content).map_err(|e| format!("Failed to write '{file_path}': {e}"))?;
    let parsed = parse_conflict_content(file_path, content);
    if mark_resolved {
        if parsed.conflict_count > 0 {
            return Err(format!(
                "File still contains {} unresolved conflict marker(s).",
                parsed.conflict_count
            ));
        }
        run_git(repo_path, &["add", "--", file_path]).await?;
    }
    Ok(parsed)
}

pub async fn resolve_conflict_whole_file(
    repo_path: &str,
    file_path: &str,
    strategy: &str,
) -> Result<(), String> {
    match strategy {
        "ours" => {
            run_git(repo_path, &["checkout", "--ours", "--", file_path]).await?;
            run_git(repo_path, &["add", "--", file_path]).await?;
            Ok(())
        }
        "theirs" => {
            run_git(repo_path, &["checkout", "--theirs", "--", file_path]).await?;
            run_git(repo_path, &["add", "--", file_path]).await?;
            Ok(())
        }
        "mark_resolved" => {
            let loaded = load_conflict_file(repo_path, file_path)?;
            if !loaded.is_binary && loaded.conflict_count > 0 {
                return Err(format!(
                    "'{file_path}' still has {} unresolved conflict block(s). Resolve all blocks first.",
                    loaded.conflict_count
                ));
            }
            run_git(repo_path, &["add", "--", file_path]).await?;
            Ok(())
        }
        other => Err(format!("Unknown conflict strategy: {other}")),
    }
}

/// Runs a git command with `GIT_EDITOR=true` so `--continue` never hangs waiting for an interactive editor.
async fn run_git_non_interactive(repo_path: &str, args: &[&str]) -> Result<String, String> {
    let mut cmd = Command::new("git");
    cmd.args(args)
        .current_dir(repo_path)
        .env("GIT_EDITOR", "true")
        .env("EDITOR", "true");
    configure_cli_command(&mut cmd);

    let output = cmd
        .output()
        .await
        .map_err(|e| format!("Failed to execute git: {e}"))?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        Err(if !stderr.is_empty() { stderr } else { stdout })
    }
}

pub async fn continue_in_progress_operation(repo_path: &str) -> Result<String, String> {
    let state = Repository::open(repo_path)
        .map_err(|e| format!("Failed to open repository: {e}"))?
        .state();

    match state {
        RepositoryState::Merge => {
            run_git_non_interactive(repo_path, &["merge", "--continue"]).await?;
            Ok("Merge completed".to_string())
        }
        RepositoryState::Rebase
        | RepositoryState::RebaseInteractive
        | RepositoryState::RebaseMerge => {
            run_git_non_interactive(repo_path, &["rebase", "--continue"]).await?;
            Ok("Rebase continued".to_string())
        }
        RepositoryState::CherryPick | RepositoryState::CherryPickSequence => {
            run_git_non_interactive(repo_path, &["cherry-pick", "--continue"]).await?;
            Ok("Cherry-pick completed".to_string())
        }
        RepositoryState::Revert | RepositoryState::RevertSequence => {
            run_git_non_interactive(repo_path, &["revert", "--continue"]).await?;
            Ok("Revert completed".to_string())
        }
        RepositoryState::Clean => Err("No merge, rebase, cherry-pick, or revert in progress.".to_string()),
        other => Err(format!("Unsupported repository state for continue: {other:?}")),
    }
}

pub async fn abort_in_progress_operation(repo_path: &str) -> Result<String, String> {
    let state = Repository::open(repo_path)
        .map_err(|e| format!("Failed to open repository: {e}"))?
        .state();

    match state {
        RepositoryState::Merge => {
            run_git(repo_path, &["merge", "--abort"]).await?;
            Ok("Merge aborted".to_string())
        }
        RepositoryState::Rebase
        | RepositoryState::RebaseInteractive
        | RepositoryState::RebaseMerge => {
            run_git(repo_path, &["rebase", "--abort"]).await?;
            Ok("Rebase aborted".to_string())
        }
        RepositoryState::CherryPick | RepositoryState::CherryPickSequence => {
            run_git(repo_path, &["cherry-pick", "--abort"]).await?;
            Ok("Cherry-pick aborted".to_string())
        }
        RepositoryState::Revert | RepositoryState::RevertSequence => {
            run_git(repo_path, &["revert", "--abort"]).await?;
            Ok("Revert aborted".to_string())
        }
        RepositoryState::Clean => Err("No merge, rebase, cherry-pick, or revert in progress.".to_string()),
        other => Err(format!("Unsupported repository state for abort: {other:?}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git_engine::load_repo_snapshot;
    use uuid::Uuid;

    struct TempConflictRepo {
        path: PathBuf,
    }

    impl TempConflictRepo {
        async fn new() -> Self {
            let dir =
                std::env::temp_dir().join(format!("git_trident_conflict_test_{}", Uuid::new_v4()));
            fs::create_dir_all(&dir).unwrap();
            let repo = Self { path: dir };
            let p = repo.path_str();
            run_git(&p, &["init", "-b", "main"]).await.unwrap();
            run_git(&p, &["config", "user.name", "Test User"]).await.unwrap();
            run_git(&p, &["config", "user.email", "test@example.com"])
                .await
                .unwrap();
            run_git(&p, &["config", "commit.gpgsign", "false"])
                .await
                .unwrap();
            run_git(&p, &["config", "core.autocrlf", "false"])
                .await
                .unwrap();
            repo
        }

        fn path_str(&self) -> String {
            self.path.to_string_lossy().to_string()
        }

        fn write(&self, rel: &str, content: &str) {
            fs::write(self.path.join(rel), content).unwrap();
        }
    }

    impl Drop for TempConflictRepo {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    #[test]
    fn test_parse_and_resolve_two_way_and_diff3_conflicts() {
        let sample = "\
header
<<<<<<< HEAD
let version = 1;
=======
let version = 2;
>>>>>>> feature/v2
middle
<<<<<<< HEAD
fn foo() { a() }
||||||| base
fn foo() { orig() }
=======
fn foo() { b() }
>>>>>>> feature/v2
footer
";
        let parsed = parse_conflict_content("src/main.rs", sample);
        assert_eq!(parsed.conflict_count, 2);
        assert_eq!(parsed.segments.len(), 5);
        assert_eq!(parsed.segments[1].ours_label.as_deref(), Some("HEAD"));
        assert_eq!(
            parsed.segments[1].theirs_label.as_deref(),
            Some("feature/v2")
        );
        assert_eq!(parsed.segments[3].base_lines, vec!["fn foo() { orig() }"]);

        // Resolve block 0 with "theirs"
        let after_first = apply_conflict_choice(sample, 0, "theirs").unwrap();
        let p2 = parse_conflict_content("src/main.rs", &after_first);
        assert_eq!(p2.conflict_count, 1);
        assert!(after_first.contains("let version = 2;"));
        assert!(!after_first.contains("let version = 1;"));

        // Resolve remaining block 0 with "both_ours_first"
        let after_second = apply_conflict_choice(&after_first, 0, "both_ours_first").unwrap();
        let p3 = parse_conflict_content("src/main.rs", &after_second);
        assert_eq!(p3.conflict_count, 0);
        assert!(after_second.contains("fn foo() { a() }\nfn foo() { b() }"));
    }

    #[tokio::test]
    async fn test_end_to_end_merge_conflict_resolve_continue_and_abort() {
        let repo = TempConflictRepo::new().await;
        let p = repo.path_str();

        // Base commit
        repo.write("config.txt", "line1\nport=8080\nline3\n");
        run_git(&p, &["add", "config.txt"]).await.unwrap();
        run_git(&p, &["commit", "-m", "Base config"]).await.unwrap();

        // Feature branch edits port
        run_git(&p, &["checkout", "-b", "feature/port"]).await.unwrap();
        repo.write("config.txt", "line1\nport=9090\nline3\n");
        run_git(&p, &["add", "config.txt"]).await.unwrap();
        run_git(&p, &["commit", "-m", "Use port 9090"]).await.unwrap();

        // Main edits same line differently
        run_git(&p, &["checkout", "main"]).await.unwrap();
        repo.write("config.txt", "line1\nport=3000\nline3\n");
        run_git(&p, &["add", "config.txt"]).await.unwrap();
        run_git(&p, &["commit", "-m", "Use port 3000"]).await.unwrap();

        // Trigger conflict
        let merge_res = run_git(&p, &["merge", "feature/port"]).await;
        assert!(merge_res.is_err(), "merge should report conflict");

        let snap = load_repo_snapshot(&p, 20, false, false, None, None).unwrap();
        assert_eq!(snap.state_label.as_deref(), Some("MERGING"));
        assert!(snap
            .unstaged_files
            .iter()
            .any(|f| f.path == "config.txt" && f.status == "U"));

        // 1. Test abort_in_progress_operation first
        abort_in_progress_operation(&p).await.unwrap();
        let clean_snap = load_repo_snapshot(&p, 20, false, false, None, None).unwrap();
        assert!(clean_snap.state_label.is_none());

        // 2. Re-trigger merge conflict, resolve block using "theirs", mark resolved, and continue
        let _ = run_git(&p, &["merge", "feature/port"]).await;
        let loaded = load_conflict_file(&p, "config.txt").unwrap();
        assert_eq!(loaded.conflict_count, 1);

        let resolved = resolve_conflict_block_in_file(&p, "config.txt", 0, "theirs").unwrap();
        assert_eq!(resolved.conflict_count, 0);

        resolve_conflict_whole_file(&p, "config.txt", "mark_resolved")
            .await
            .unwrap();
        continue_in_progress_operation(&p).await.unwrap();

        let final_snap = load_repo_snapshot(&p, 20, false, false, None, None).unwrap();
        assert!(final_snap.state_label.is_none());
        let final_text = fs::read_to_string(repo.path.join("config.txt"))
            .unwrap()
            .replace("\r\n", "\n");
        assert_eq!(final_text, "line1\nport=9090\nline3\n");
    }
}
