pub mod conflicts;
pub mod git_engine;
pub mod git_ops;
pub mod github;
pub mod graph_layout;
pub mod models;
pub mod updater;
pub mod watcher;
pub mod workspaces;

use std::sync::{Arc, Mutex};

use tauri::{AppHandle, State};
use uuid::Uuid;

use crate::conflicts::{
    abort_in_progress_operation, continue_in_progress_operation, load_conflict_file,
    resolve_conflict_block_in_file, resolve_conflict_whole_file, save_conflict_file,
};
use crate::git_engine::{
    load_commit_detail, load_file_diff, load_repo_snapshot, parse_github_slug,
};
use crate::git_ops::{
    append_to_gitignore, configure_cli_command, current_head_ref_or_sha, current_head_sha,
    delete_remote_branch_op, delete_remote_tag as delete_remote_tag_op,
    discard_all_working_changes, discard_working_files, execute_redo, execute_undo,
    open_file_in_os_default, open_in_terminal, push_all_tags_to_remote, push_tag_to_remote,
    resolve_default_remote, reveal_file_in_file_manager, run_git, run_git_with_github_token,
    run_git_with_stdin, split_remote_ref, UndoActionKind, UndoManager, UndoRecord,
};
use crate::github::{
    check_github_auth, clone_repository, create_github_pull_request, fetch_github_profile,
    fetch_repo_pull_requests, fetch_user_repos, resolve_github_token_for_context,
    start_browser_login, BrowserAuthManager,
};
use crate::models::{
    AppUpdateInfo, CommitDetail, ConflictFileContent, FileDiff, GitHubAuthStatus,
    GitHubBrowserAuthPoll, GitHubBrowserAuthStart, GitHubPullRequest, GitHubRepoItem,
    RepoSnapshot, RepoTab, SavedGitHubAccount, TabGroup, WorkspaceState,
};
use crate::updater::{check_for_app_update, download_and_install_update};
use crate::watcher::RepoWatcherManager;
use crate::workspaces::{
    default_clone_directory, discover_git_root, load_workspace_state, repo_display_name,
    save_workspace_state,
};

pub struct AppState {
    pub workspace: Arc<Mutex<WorkspaceState>>,
    pub undo: UndoManager,
    pub watcher: RepoWatcherManager,
    pub browser_auth: BrowserAuthManager,
}

// ---------------------------------------------------------------------------
// Workspace & Tab Groups IPC Commands
// ---------------------------------------------------------------------------

#[tauri::command]
fn get_default_clone_dir() -> String {
    default_clone_directory()
}

#[tauri::command]
fn get_workspace_state(state: State<'_, AppState>) -> Result<WorkspaceState, String> {
    let guard = state.workspace.lock().map_err(|e| e.to_string())?;
    Ok(guard.clone())
}

#[tauri::command]
fn create_tab_group(
    name: String,
    color: String,
    state: State<'_, AppState>,
) -> Result<WorkspaceState, String> {
    let mut guard = state.workspace.lock().map_err(|e| e.to_string())?;
    let id = format!("group-{}", Uuid::new_v4());
    guard.groups.push(TabGroup {
        id: id.clone(),
        name: name.trim().to_string(),
        color,
        icon: None,
        github_account: None,
    });
    guard.active_group_id = id.clone();
    guard.active_tab_id = guard
        .tabs
        .iter()
        .find(|t| t.group_id == id)
        .map(|t| t.id.clone());
    save_workspace_state(&guard)?;
    Ok(guard.clone())
}

#[tauri::command]
fn update_tab_group(
    group_id: String,
    name: String,
    color: String,
    state: State<'_, AppState>,
) -> Result<WorkspaceState, String> {
    let mut guard = state.workspace.lock().map_err(|e| e.to_string())?;
    if let Some(g) = guard.groups.iter_mut().find(|g| g.id == group_id) {
        g.name = name.trim().to_string();
        g.color = color;
    }
    save_workspace_state(&guard)?;
    Ok(guard.clone())
}

#[tauri::command]
fn delete_tab_group(
    group_id: String,
    state: State<'_, AppState>,
) -> Result<WorkspaceState, String> {
    let mut guard = state.workspace.lock().map_err(|e| e.to_string())?;
    if guard.groups.len() <= 1 {
        return Err("Cannot delete the last remaining tab group.".to_string());
    }
    guard.groups.retain(|g| g.id != group_id);
    guard.tabs.retain(|t| t.group_id != group_id);
    if guard.active_group_id == group_id {
        guard.active_group_id = guard.groups[0].id.clone();
    }
    let active_group = guard.active_group_id.clone();
    guard.active_tab_id = guard
        .tabs
        .iter()
        .find(|t| t.group_id == active_group)
        .map(|t| t.id.clone());
    save_workspace_state(&guard)?;
    Ok(guard.clone())
}

#[tauri::command]
fn select_tab_group(
    group_id: String,
    state: State<'_, AppState>,
) -> Result<WorkspaceState, String> {
    let mut guard = state.workspace.lock().map_err(|e| e.to_string())?;
    guard.active_group_id = group_id.clone();
    let current_tab_in_group = guard
        .active_tab_id
        .as_ref()
        .is_some_and(|tid| guard.tabs.iter().any(|t| &t.id == tid && t.group_id == group_id));
    if !current_tab_in_group {
        guard.active_tab_id = guard
            .tabs
            .iter()
            .find(|t| t.group_id == group_id)
            .map(|t| t.id.clone());
    }
    save_workspace_state(&guard)?;
    Ok(guard.clone())
}

#[tauri::command]
fn open_repo_in_tab(
    path: String,
    group_id: Option<String>,
    state: State<'_, AppState>,
) -> Result<WorkspaceState, String> {
    let root = discover_git_root(&path)?;
    let mut guard = state.workspace.lock().map_err(|e| e.to_string())?;
    let target_group = group_id.unwrap_or_else(|| guard.active_group_id.clone());

    if let Some(existing) = guard
        .tabs
        .iter()
        .find(|t| t.group_id == target_group && t.path == root)
    {
        let existing_id = existing.id.clone();
        guard.active_group_id = target_group;
        guard.active_tab_id = Some(existing_id);
    } else {
        let tab_id = Uuid::new_v4().to_string();
        guard.tabs.push(RepoTab {
            id: tab_id.clone(),
            group_id: target_group.clone(),
            name: repo_display_name(&root),
            path: root.clone(),
        });
        guard.active_group_id = target_group;
        guard.active_tab_id = Some(tab_id);
    }

    guard.recent_repos.retain(|r| r != &root);
    guard.recent_repos.insert(0, root);
    guard.recent_repos.truncate(15);

    save_workspace_state(&guard)?;
    Ok(guard.clone())
}

#[tauri::command]
fn init_new_repo(
    path: String,
    group_id: Option<String>,
    state: State<'_, AppState>,
) -> Result<WorkspaceState, String> {
    let repo = git2::Repository::init(&path)
        .map_err(|e| format!("Failed to initialize Git repository: {e}"))?;
    drop(repo);
    open_repo_in_tab(path, group_id, state)
}

#[tauri::command]
fn select_repo_tab(tab_id: String, state: State<'_, AppState>) -> Result<WorkspaceState, String> {
    let mut guard = state.workspace.lock().map_err(|e| e.to_string())?;
    let found = guard
        .tabs
        .iter()
        .find(|t| t.id == tab_id)
        .map(|t| (t.group_id.clone(), t.id.clone()));
    if let Some((gid, tid)) = found {
        guard.active_group_id = gid;
        guard.active_tab_id = Some(tid);
    }
    save_workspace_state(&guard)?;
    Ok(guard.clone())
}

#[tauri::command]
fn move_tab_to_group(
    tab_id: String,
    target_group_id: String,
    state: State<'_, AppState>,
) -> Result<WorkspaceState, String> {
    let mut guard = state.workspace.lock().map_err(|e| e.to_string())?;
    if let Some(tab) = guard.tabs.iter_mut().find(|t| t.id == tab_id) {
        tab.group_id = target_group_id.clone();
    }
    guard.active_group_id = target_group_id;
    guard.active_tab_id = Some(tab_id);
    save_workspace_state(&guard)?;
    Ok(guard.clone())
}

#[tauri::command]
fn close_repo_tab(tab_id: String, state: State<'_, AppState>) -> Result<WorkspaceState, String> {
    let mut guard = state.workspace.lock().map_err(|e| e.to_string())?;
    let active_group = guard.active_group_id.clone();
    guard.tabs.retain(|t| t.id != tab_id);
    if guard.active_tab_id.as_deref() == Some(tab_id.as_str()) {
        guard.active_tab_id = guard
            .tabs
            .iter()
            .find(|t| t.group_id == active_group)
            .map(|t| t.id.clone());
    }
    save_workspace_state(&guard)?;
    Ok(guard.clone())
}

#[tauri::command]
fn set_group_github_account(
    group_id: String,
    username: Option<String>,
    state: State<'_, AppState>,
) -> Result<WorkspaceState, String> {
    let mut guard = state.workspace.lock().map_err(|e| e.to_string())?;
    if let Some(g) = guard.groups.iter_mut().find(|g| g.id == group_id) {
        g.github_account = username.and_then(|s| {
            let t = s.trim().to_string();
            if t.is_empty() {
                None
            } else {
                Some(t)
            }
        });
    }
    save_workspace_state(&guard)?;
    Ok(guard.clone())
}

#[tauri::command]
fn save_github_pat(
    pat: Option<String>,
    state: State<'_, AppState>,
) -> Result<WorkspaceState, String> {
    let mut guard = state.workspace.lock().map_err(|e| e.to_string())?;
    guard.github_pat = pat.and_then(|s| {
        let t = s.trim().to_string();
        if t.is_empty() {
            None
        } else {
            Some(t)
        }
    });
    save_workspace_state(&guard)?;
    Ok(guard.clone())
}

#[tauri::command]
async fn add_github_pat_account(
    pat: String,
    state: State<'_, AppState>,
) -> Result<WorkspaceState, String> {
    let trimmed = pat.trim().to_string();
    if trimmed.is_empty() {
        return Err("Personal Access Token cannot be empty.".to_string());
    }
    let profile = fetch_github_profile(&trimmed).await?;
    let mut guard = state.workspace.lock().map_err(|e| e.to_string())?;
    guard
        .github_accounts
        .retain(|a| !a.username.eq_ignore_ascii_case(&profile.login));
    guard.github_accounts.push(SavedGitHubAccount {
        username: profile.login.clone(),
        token: trimmed,
        name: profile.name,
        avatar_url: profile.avatar_url,
        source: "pat".to_string(),
    });
    guard.active_github_username = Some(profile.login);
    save_workspace_state(&guard)?;
    Ok(guard.clone())
}

#[tauri::command]
async fn set_active_github_account(
    username: String,
    state: State<'_, AppState>,
) -> Result<WorkspaceState, String> {
    let clean = username.trim().to_string();
    // Best-effort sync with `gh` CLI active user if this user exists in `gh`
    let mut cmd = tokio::process::Command::new("gh");
    cmd.args(["auth", "switch", "--hostname", "github.com", "--user", &clean]);
    configure_cli_command(&mut cmd);
    let _ = cmd.output().await;

    let mut guard = state.workspace.lock().map_err(|e| e.to_string())?;
    guard.active_github_username = Some(clean);
    save_workspace_state(&guard)?;
    Ok(guard.clone())
}

#[tauri::command]
fn remove_github_account(
    username: String,
    state: State<'_, AppState>,
) -> Result<WorkspaceState, String> {
    let mut guard = state.workspace.lock().map_err(|e| e.to_string())?;
    guard
        .github_accounts
        .retain(|a| !a.username.eq_ignore_ascii_case(&username));
    if guard
        .active_github_username
        .as_deref()
        .is_some_and(|u| u.eq_ignore_ascii_case(&username))
    {
        guard.active_github_username = guard.github_accounts.first().map(|a| a.username.clone());
    }
    save_workspace_state(&guard)?;
    Ok(guard.clone())
}

#[tauri::command]
fn save_github_oauth_client_id(
    client_id: Option<String>,
    state: State<'_, AppState>,
) -> Result<WorkspaceState, String> {
    let mut guard = state.workspace.lock().map_err(|e| e.to_string())?;
    guard.github_oauth_client_id = client_id.and_then(|s| {
        let t = s.trim().to_string();
        if t.is_empty() {
            None
        } else {
            Some(t)
        }
    });
    save_workspace_state(&guard)?;
    Ok(guard.clone())
}

// ---------------------------------------------------------------------------
// Git Read Engine Commands
// ---------------------------------------------------------------------------

#[tauri::command]
async fn get_repo_snapshot(
    repo_path: String,
    max_commits: Option<usize>,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<RepoSnapshot, String> {
    state.watcher.watch_repo(app, &repo_path);
    let (can_undo, can_redo, undo_label, redo_label) = state.undo.status(&repo_path);
    let limit = max_commits.unwrap_or(500);

    tokio::task::spawn_blocking(move || {
        load_repo_snapshot(&repo_path, limit, can_undo, can_redo, undo_label, redo_label)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_commit_detail(repo_path: String, sha: String) -> Result<CommitDetail, String> {
    tokio::task::spawn_blocking(move || load_commit_detail(&repo_path, &sha))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_file_diff(
    repo_path: String,
    file_path: String,
    staged: bool,
    commit_sha: Option<String>,
) -> Result<FileDiff, String> {
    tokio::task::spawn_blocking(move || {
        load_file_diff(&repo_path, &file_path, staged, commit_sha.as_deref())
    })
    .await
    .map_err(|e| e.to_string())?
}

// ---------------------------------------------------------------------------
// Git Staging, Commit & Mutating Operations
// ---------------------------------------------------------------------------

#[tauri::command]
async fn stage_files(repo_path: String, paths: Vec<String>) -> Result<(), String> {
    if paths.is_empty() {
        return Ok(());
    }
    let mut args = vec!["add", "--"];
    let refs: Vec<&str> = paths.iter().map(|s| s.as_str()).collect();
    args.extend(refs);
    run_git(&repo_path, &args).await?;
    Ok(())
}

#[tauri::command]
async fn stage_all(repo_path: String) -> Result<(), String> {
    run_git(&repo_path, &["add", "-A"]).await?;
    Ok(())
}

#[tauri::command]
async fn unstage_files(repo_path: String, paths: Vec<String>) -> Result<(), String> {
    if paths.is_empty() {
        return Ok(());
    }
    if current_head_sha(&repo_path).is_some() {
        let mut args = vec!["restore", "--staged", "--"];
        let refs: Vec<&str> = paths.iter().map(|s| s.as_str()).collect();
        args.extend(refs);
        run_git(&repo_path, &args).await?;
    } else {
        let mut args = vec!["rm", "--cached", "-r", "--"];
        let refs: Vec<&str> = paths.iter().map(|s| s.as_str()).collect();
        args.extend(refs);
        run_git(&repo_path, &args).await?;
    }
    Ok(())
}

#[tauri::command]
async fn unstage_all(repo_path: String) -> Result<(), String> {
    if current_head_sha(&repo_path).is_some() {
        run_git(&repo_path, &["reset"]).await?;
    } else {
        run_git(&repo_path, &["rm", "--cached", "-r", "."]).await?;
    }
    Ok(())
}

#[tauri::command]
async fn discard_files(repo_path: String, paths: Vec<String>) -> Result<(), String> {
    discard_working_files(&repo_path, &paths).await
}

#[tauri::command]
async fn discard_all_changes(repo_path: String) -> Result<(), String> {
    discard_all_working_changes(&repo_path).await
}

#[tauri::command]
async fn stash_file(repo_path: String, file_path: String) -> Result<String, String> {
    run_git(&repo_path, &["stash", "push", "-u", "--", &file_path]).await
}

#[tauri::command]
async fn ignore_file(repo_path: String, file_path: String) -> Result<(), String> {
    append_to_gitignore(&repo_path, &file_path).await
}

#[tauri::command]
async fn open_file_default(repo_path: String, file_path: String) -> Result<(), String> {
    open_file_in_os_default(&repo_path, &file_path).await
}

#[tauri::command]
async fn reveal_file_in_os(repo_path: String, file_path: String) -> Result<(), String> {
    reveal_file_in_file_manager(&repo_path, &file_path).await
}

#[tauri::command]
async fn apply_hunk_action(
    repo_path: String,
    patch: String,
    action: String, // "stage" | "unstage" | "discard"
) -> Result<(), String> {
    match action.as_str() {
        "stage" => {
            run_git_with_stdin(
                &repo_path,
                &["apply", "--cached", "--unidiff-zero", "--whitespace=nowarn"],
                &patch,
            )
            .await?;
        }
        "unstage" => {
            run_git_with_stdin(
                &repo_path,
                &[
                    "apply",
                    "--cached",
                    "--reverse",
                    "--unidiff-zero",
                    "--whitespace=nowarn",
                ],
                &patch,
            )
            .await?;
        }
        "discard" => {
            run_git_with_stdin(
                &repo_path,
                &[
                    "apply",
                    "--reverse",
                    "--unidiff-zero",
                    "--whitespace=nowarn",
                ],
                &patch,
            )
            .await?;
        }
        _ => return Err(format!("Unknown hunk action: {action}")),
    }
    Ok(())
}

#[tauri::command]
async fn commit_changes(
    repo_path: String,
    summary: String,
    description: String,
    amend: bool,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let trimmed_summary = summary.trim();
    if trimmed_summary.is_empty() {
        return Err("Commit summary cannot be empty.".to_string());
    }

    let before_sha = current_head_sha(&repo_path);
    let mut args = vec!["commit", "-m", trimmed_summary];
    let trimmed_desc = description.trim();
    if !trimmed_desc.is_empty() {
        args.push("-m");
        args.push(trimmed_desc);
    }
    if amend {
        args.push("--amend");
    }

    let out = run_git(&repo_path, &args).await?;

    if !amend {
        if let (Some(b_sha), Some(a_sha)) = (before_sha, current_head_sha(&repo_path)) {
            state.undo.record(
                &repo_path,
                UndoRecord {
                    label: format!("Commit '{trimmed_summary}'"),
                    kind: UndoActionKind::SoftReset {
                        before_sha: b_sha,
                        after_sha: a_sha,
                    },
                },
            );
        }
    }

    Ok(out)
}

#[tauri::command]
async fn checkout_ref(
    repo_path: String,
    target: String,
    is_remote: bool,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let before = current_head_ref_or_sha(&repo_path);
    let out = if is_remote {
        // e.g. "origin/feature-x" -> checkout local "feature-x" tracking remote if not existing
        let local_name = target
            .split_once('/')
            .map(|(_, rest)| rest)
            .unwrap_or(&target);
        match run_git(&repo_path, &["checkout", local_name]).await {
            Ok(res) => res,
            Err(_) => run_git(&repo_path, &["checkout", "--track", &target]).await?,
        }
    } else {
        run_git(&repo_path, &["checkout", &target]).await?
    };

    if let (Some(b_ref), Some(a_ref)) = (before, current_head_ref_or_sha(&repo_path)) {
        if b_ref != a_ref {
            state.undo.record(
                &repo_path,
                UndoRecord {
                    label: format!("Checkout {a_ref}"),
                    kind: UndoActionKind::HeadMove {
                        before_ref: b_ref,
                        after_ref: a_ref,
                    },
                },
            );
        }
    }
    Ok(out)
}

#[tauri::command]
async fn create_branch(
    repo_path: String,
    branch_name: String,
    from_ref: Option<String>,
    checkout: bool,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let clean = branch_name.trim();
    if clean.is_empty() {
        return Err("Branch name is required.".to_string());
    }
    let prev = current_head_ref_or_sha(&repo_path);
    let out = if checkout {
        match from_ref.as_deref() {
            Some(base) if !base.is_empty() => {
                run_git(&repo_path, &["checkout", "-b", clean, base]).await?
            }
            _ => run_git(&repo_path, &["checkout", "-b", clean]).await?,
        }
    } else {
        match from_ref.as_deref() {
            Some(base) if !base.is_empty() => run_git(&repo_path, &["branch", clean, base]).await?,
            _ => run_git(&repo_path, &["branch", clean]).await?,
        }
    };

    if checkout {
        if let Some(prev_ref) = prev {
            state.undo.record(
                &repo_path,
                UndoRecord {
                    label: format!("Create branch {clean}"),
                    kind: UndoActionKind::BranchCreated {
                        branch_name: clean.to_string(),
                        prev_ref,
                    },
                },
            );
        }
    }
    Ok(out)
}

#[tauri::command]
async fn delete_branch(repo_path: String, branch_name: String, force: bool) -> Result<String, String> {
    let flag = if force { "-D" } else { "-d" };
    run_git(&repo_path, &["branch", flag, &branch_name]).await
}

#[tauri::command]
async fn delete_remote_branch(
    repo_path: String,
    remote_ref: String,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let (remote, branch) = split_remote_ref(&remote_ref)?;
    let tok = resolve_repo_github_token_for_remote(&repo_path, &remote, &state).await;
    delete_remote_branch_op(&repo_path, &remote, &branch, tok.as_deref()).await
}

#[tauri::command]
async fn rename_branch(
    repo_path: String,
    old_name: String,
    new_name: String,
) -> Result<String, String> {
    run_git(&repo_path, &["branch", "-m", &old_name, new_name.trim()]).await
}

#[tauri::command]
async fn merge_branch(
    repo_path: String,
    source_branch: String,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let before = current_head_sha(&repo_path);
    let out = run_git(&repo_path, &["merge", &source_branch]).await?;
    if let (Some(b), Some(a)) = (before, current_head_sha(&repo_path)) {
        if b != a {
            state.undo.record(
                &repo_path,
                UndoRecord {
                    label: format!("Merge {source_branch}"),
                    kind: UndoActionKind::HardOrKeepMove {
                        before_sha: b,
                        after_sha: a,
                    },
                },
            );
        }
    }
    Ok(out)
}

#[tauri::command]
async fn rebase_branch(repo_path: String, onto_branch: String) -> Result<String, String> {
    run_git(&repo_path, &["rebase", &onto_branch]).await
}

#[tauri::command]
async fn cherry_pick_commit(
    repo_path: String,
    sha: String,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let before = current_head_sha(&repo_path);
    let out = run_git(&repo_path, &["cherry-pick", &sha]).await?;
    if let (Some(b), Some(a)) = (before, current_head_sha(&repo_path)) {
        if b != a {
            state.undo.record(
                &repo_path,
                UndoRecord {
                    label: format!("Cherry-pick {}", &sha[..7.min(sha.len())]),
                    kind: UndoActionKind::HardOrKeepMove {
                        before_sha: b,
                        after_sha: a,
                    },
                },
            );
        }
    }
    Ok(out)
}

#[tauri::command]
async fn revert_commit(
    repo_path: String,
    sha: String,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let before = current_head_sha(&repo_path);
    let out = run_git(&repo_path, &["revert", "--no-edit", &sha]).await?;
    if let (Some(b), Some(a)) = (before, current_head_sha(&repo_path)) {
        if b != a {
            state.undo.record(
                &repo_path,
                UndoRecord {
                    label: format!("Revert {}", &sha[..7.min(sha.len())]),
                    kind: UndoActionKind::HardOrKeepMove {
                        before_sha: b,
                        after_sha: a,
                    },
                },
            );
        }
    }
    Ok(out)
}

#[tauri::command]
async fn reset_to_commit(
    repo_path: String,
    sha: String,
    mode: String, // "soft" | "mixed" | "hard"
    state: State<'_, AppState>,
) -> Result<String, String> {
    let flag = match mode.as_str() {
        "soft" => "--soft",
        "hard" => "--hard",
        _ => "--mixed",
    };
    let before = current_head_sha(&repo_path);
    let out = run_git(&repo_path, &["reset", flag, &sha]).await?;
    if mode != "hard" {
        if let (Some(b), Some(a)) = (before, current_head_sha(&repo_path)) {
            if b != a {
                state.undo.record(
                    &repo_path,
                    UndoRecord {
                        label: format!("Reset ({mode})"),
                        kind: UndoActionKind::SoftReset {
                            before_sha: b,
                            after_sha: a,
                        },
                    },
                );
            }
        }
    }
    Ok(out)
}

#[tauri::command]
async fn create_tag(repo_path: String, tag_name: String, target_sha: String) -> Result<String, String> {
    run_git(&repo_path, &["tag", tag_name.trim(), &target_sha]).await
}

#[tauri::command]
async fn delete_tag(repo_path: String, tag_name: String) -> Result<String, String> {
    run_git(&repo_path, &["tag", "-d", &tag_name]).await
}

#[tauri::command]
async fn push_tag(
    repo_path: String,
    tag_name: String,
    remote: Option<String>,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let target_remote = resolve_default_remote(&repo_path, remote.as_deref())?;
    let tok = resolve_repo_github_token_for_remote(&repo_path, &target_remote, &state).await;
    push_tag_to_remote(&repo_path, &tag_name, Some(&target_remote), tok.as_deref()).await
}

#[tauri::command]
async fn push_all_tags(
    repo_path: String,
    remote: Option<String>,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let target_remote = resolve_default_remote(&repo_path, remote.as_deref())?;
    let tok = resolve_repo_github_token_for_remote(&repo_path, &target_remote, &state).await;
    push_all_tags_to_remote(&repo_path, Some(&target_remote), tok.as_deref()).await
}

#[tauri::command]
async fn delete_remote_tag(
    repo_path: String,
    tag_name: String,
    remote: Option<String>,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let target_remote = resolve_default_remote(&repo_path, remote.as_deref())?;
    let tok = resolve_repo_github_token_for_remote(&repo_path, &target_remote, &state).await;
    delete_remote_tag_op(&repo_path, &tag_name, Some(&target_remote), tok.as_deref()).await
}

// ---------------------------------------------------------------------------
// Top Action Bar Operations (Fetch / Pull / Push / Stash / Pop / Undo / Redo / Terminal)
// ---------------------------------------------------------------------------

fn read_workspace_snapshot(state: &State<'_, AppState>) -> WorkspaceState {
    state
        .workspace
        .lock()
        .map(|w| w.clone())
        .unwrap_or_else(|_| load_workspace_state())
}

fn repo_github_owner_for_remote(repo_path: &str, remote_name: &str) -> Option<String> {
    let repo = git2::Repository::open(repo_path).ok()?;
    let remote = repo.find_remote(remote_name).ok()?;
    let url = remote.url()?;
    let slug = parse_github_slug(url)?;
    slug.split('/').next().map(|s| s.to_string())
}

async fn resolve_repo_github_token_for_remote(
    repo_path: &str,
    remote_name: &str,
    state: &State<'_, AppState>,
) -> Option<String> {
    let ws = read_workspace_snapshot(state);
    let owner = repo_github_owner_for_remote(repo_path, remote_name);
    resolve_github_token_for_context(&ws, owner.as_deref())
        .await
        .map(|(tok, _, _)| tok)
}

async fn resolve_repo_github_token(
    repo_path: &str,
    state: &State<'_, AppState>,
) -> Option<String> {
    resolve_repo_github_token_for_remote(repo_path, "origin", state).await
}

#[tauri::command]
async fn fetch_all(repo_path: String, state: State<'_, AppState>) -> Result<String, String> {
    let tok = resolve_repo_github_token(&repo_path, &state).await;
    run_git_with_github_token(&repo_path, &["fetch", "--all", "--prune"], tok.as_deref()).await
}

#[tauri::command]
async fn pull_repo(
    repo_path: String,
    rebase: bool,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let tok = resolve_repo_github_token(&repo_path, &state).await;
    if rebase {
        run_git_with_github_token(&repo_path, &["pull", "--rebase"], tok.as_deref()).await
    } else {
        run_git_with_github_token(&repo_path, &["pull"], tok.as_deref()).await
    }
}

#[tauri::command]
async fn push_repo(
    repo_path: String,
    force_with_lease: bool,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let tok = resolve_repo_github_token(&repo_path, &state).await;
    let mut args = vec!["push"];
    if force_with_lease {
        args.push("--force-with-lease");
    }
    match run_git_with_github_token(&repo_path, &args, tok.as_deref()).await {
        Ok(out) => Ok(out),
        Err(err)
            if err.contains("has no upstream branch")
                || err.contains("set-upstream")
                || err.contains("no configured push destination") =>
        {
            let branch = current_head_ref_or_sha(&repo_path)
                .ok_or_else(|| "Unable to determine current branch.".to_string())?;
            let mut up_args = vec!["push", "--set-upstream", "origin", &branch];
            if force_with_lease {
                up_args.push("--force-with-lease");
            }
            run_git_with_github_token(&repo_path, &up_args, tok.as_deref()).await
        }
        Err(e) => Err(e),
    }
}

#[tauri::command]
async fn stash_push(
    repo_path: String,
    message: Option<String>,
    state: State<'_, AppState>,
) -> Result<String, String> {
    let out = match message
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(msg) => run_git(&repo_path, &["stash", "push", "-u", "-m", msg]).await?,
        None => run_git(&repo_path, &["stash", "push", "-u"]).await?,
    };
    if !out.contains("No local changes to save") {
        state.undo.record(
            &repo_path,
            UndoRecord {
                label: "Stash".to_string(),
                kind: UndoActionKind::StashPush,
            },
        );
    }
    Ok(out)
}

#[tauri::command]
async fn stash_pop(repo_path: String, index: Option<usize>) -> Result<String, String> {
    let stash_ref = format!("stash@{{{}}}", index.unwrap_or(0));
    run_git(&repo_path, &["stash", "pop", &stash_ref]).await
}

#[tauri::command]
async fn stash_apply(repo_path: String, index: usize) -> Result<String, String> {
    let stash_ref = format!("stash@{{{index}}}");
    run_git(&repo_path, &["stash", "apply", &stash_ref]).await
}

#[tauri::command]
async fn stash_drop(repo_path: String, index: usize) -> Result<String, String> {
    let stash_ref = format!("stash@{{{index}}}");
    run_git(&repo_path, &["stash", "drop", &stash_ref]).await
}

#[tauri::command]
async fn undo_action(repo_path: String, state: State<'_, AppState>) -> Result<String, String> {
    execute_undo(&repo_path, &state.undo).await
}

#[tauri::command]
async fn redo_action(repo_path: String, state: State<'_, AppState>) -> Result<String, String> {
    execute_redo(&repo_path, &state.undo).await
}

#[tauri::command]
async fn launch_terminal(repo_path: String) -> Result<(), String> {
    open_in_terminal(&repo_path).await
}

// ---------------------------------------------------------------------------
// Merge / Rebase Conflict Resolution & Operation Control
// ---------------------------------------------------------------------------

#[tauri::command]
async fn get_conflict_file(
    repo_path: String,
    file_path: String,
) -> Result<ConflictFileContent, String> {
    tokio::task::spawn_blocking(move || load_conflict_file(&repo_path, &file_path))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn resolve_conflict_block(
    repo_path: String,
    file_path: String,
    conflict_index: usize,
    choice: String,
) -> Result<ConflictFileContent, String> {
    tokio::task::spawn_blocking(move || {
        resolve_conflict_block_in_file(&repo_path, &file_path, conflict_index, &choice)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn save_conflict_file_content(
    repo_path: String,
    file_path: String,
    content: String,
    mark_resolved: bool,
) -> Result<ConflictFileContent, String> {
    save_conflict_file(&repo_path, &file_path, &content, mark_resolved).await
}

#[tauri::command]
async fn resolve_conflict_file(
    repo_path: String,
    file_path: String,
    strategy: String,
) -> Result<(), String> {
    resolve_conflict_whole_file(&repo_path, &file_path, &strategy).await
}

#[tauri::command]
async fn continue_git_operation(repo_path: String) -> Result<String, String> {
    continue_in_progress_operation(&repo_path).await
}

#[tauri::command]
async fn abort_git_operation(repo_path: String) -> Result<String, String> {
    abort_in_progress_operation(&repo_path).await
}

// ---------------------------------------------------------------------------
// In-App Auto-Updater Commands (GitHub Releases)
// ---------------------------------------------------------------------------

#[tauri::command]
async fn check_app_update() -> Result<AppUpdateInfo, String> {
    check_for_app_update().await
}

#[tauri::command]
async fn install_app_update(
    download_url: String,
    asset_name: String,
    app: AppHandle,
) -> Result<String, String> {
    download_and_install_update(&download_url, &asset_name, app).await
}

// ---------------------------------------------------------------------------
// GitHub Integration Commands
// ---------------------------------------------------------------------------

#[tauri::command]
async fn get_github_status(state: State<'_, AppState>) -> Result<GitHubAuthStatus, String> {
    let ws = read_workspace_snapshot(&state);
    check_github_auth(&ws).await
}

#[tauri::command]
async fn start_github_browser_login(
    state: State<'_, AppState>,
) -> Result<GitHubBrowserAuthStart, String> {
    start_browser_login(Arc::clone(&state.workspace), &state.browser_auth).await
}

#[tauri::command]
fn poll_github_browser_login(
    flow_id: String,
    state: State<'_, AppState>,
) -> GitHubBrowserAuthPoll {
    state.browser_auth.poll(&flow_id)
}

#[tauri::command]
async fn list_github_repos(state: State<'_, AppState>) -> Result<Vec<GitHubRepoItem>, String> {
    let ws = read_workspace_snapshot(&state);
    fetch_user_repos(&ws).await
}

#[tauri::command]
async fn list_github_prs(
    slug: String,
    state: State<'_, AppState>,
) -> Result<Vec<GitHubPullRequest>, String> {
    let ws = read_workspace_snapshot(&state);
    fetch_repo_pull_requests(&slug, &ws).await
}

#[tauri::command]
async fn create_github_pr(
    slug: String,
    title: String,
    body: String,
    head: String,
    base: String,
    draft: bool,
    state: State<'_, AppState>,
) -> Result<GitHubPullRequest, String> {
    let ws = read_workspace_snapshot(&state);
    create_github_pull_request(&slug, &title, &body, &head, &base, draft, &ws).await
}

#[tauri::command]
async fn clone_github_repo(
    clone_url: String,
    destination_parent: String,
    folder_name: String,
    group_id: Option<String>,
    state: State<'_, AppState>,
) -> Result<WorkspaceState, String> {
    let ws = read_workspace_snapshot(&state);
    let owner = parse_github_slug(&clone_url)
        .and_then(|slug| slug.split('/').next().map(|s| s.to_string()));
    let tok = resolve_github_token_for_context(&ws, owner.as_deref())
        .await
        .map(|(t, _, _)| t);
    let cloned_path =
        clone_repository(&clone_url, &destination_parent, &folder_name, tok.as_deref()).await?;
    open_repo_in_tab(cloned_path, group_id, state)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let initial_workspace = load_workspace_state();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|_app| {
            #[cfg(target_os = "windows")]
            {
                use tauri::Manager;
                if let Some(win) = _app.get_webview_window("main") {
                    let _ = win.set_decorations(false);
                }
            }
            Ok(())
        })
        .manage(AppState {
            workspace: Arc::new(Mutex::new(initial_workspace)),
            undo: UndoManager::default(),
            watcher: RepoWatcherManager::default(),
            browser_auth: BrowserAuthManager::default(),
        })
        .invoke_handler(tauri::generate_handler![
            get_default_clone_dir,
            get_workspace_state,
            create_tab_group,
            update_tab_group,
            delete_tab_group,
            select_tab_group,
            set_group_github_account,
            open_repo_in_tab,
            init_new_repo,
            select_repo_tab,
            move_tab_to_group,
            close_repo_tab,
            save_github_pat,
            add_github_pat_account,
            set_active_github_account,
            remove_github_account,
            save_github_oauth_client_id,
            get_repo_snapshot,
            get_commit_detail,
            get_file_diff,
            stage_files,
            stage_all,
            unstage_files,
            unstage_all,
            discard_files,
            discard_all_changes,
            stash_file,
            ignore_file,
            open_file_default,
            reveal_file_in_os,
            apply_hunk_action,
            commit_changes,
            checkout_ref,
            create_branch,
            delete_branch,
            delete_remote_branch,
            rename_branch,
            merge_branch,
            rebase_branch,
            cherry_pick_commit,
            revert_commit,
            reset_to_commit,
            create_tag,
            delete_tag,
            push_tag,
            push_all_tags,
            delete_remote_tag,
            fetch_all,
            pull_repo,
            push_repo,
            stash_push,
            stash_pop,
            stash_apply,
            stash_drop,
            undo_action,
            redo_action,
            launch_terminal,
            get_conflict_file,
            resolve_conflict_block,
            save_conflict_file_content,
            resolve_conflict_file,
            continue_git_operation,
            abort_git_operation,
            check_app_update,
            install_app_update,
            get_github_status,
            start_github_browser_login,
            poll_github_browser_login,
            list_github_repos,
            list_github_prs,
            create_github_pr,
            clone_github_repo,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Git Trident");
}
