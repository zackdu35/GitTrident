import { invoke } from "@tauri-apps/api/core";
import type {
  AppUpdateInfo,
  CommitDetail,
  ConflictFileContent,
  FileDiff,
  GitHubAuthStatus,
  GitHubBrowserAuthPoll,
  GitHubBrowserAuthStart,
  GitHubPullRequest,
  GitHubRepoItem,
  RepoSnapshot,
  WorkspaceState,
} from "./types";

export const isWindowsPlatform =
  typeof navigator !== "undefined" &&
  navigator.userAgent.toLowerCase().includes("win");

export const isMacPlatform =
  typeof navigator !== "undefined" &&
  navigator.userAgent.toLowerCase().includes("mac");

export function modKey(key: string): string {
  return isWindowsPlatform ? `Ctrl+${key}` : `⌘${key}`;
}

export function pathBasename(filePath: string): string {
  return filePath.split(/[\\/]/).filter(Boolean).pop() || filePath;
}

export const api = {
  // Workspaces & Tab Groups
  getDefaultCloneDir: () => invoke<string>("get_default_clone_dir"),
  getWorkspaceState: () => invoke<WorkspaceState>("get_workspace_state"),
  createTabGroup: (name: string, color: string) =>
    invoke<WorkspaceState>("create_tab_group", { name, color }),
  updateTabGroup: (groupId: string, name: string, color: string) =>
    invoke<WorkspaceState>("update_tab_group", { groupId, name, color }),
  deleteTabGroup: (groupId: string) =>
    invoke<WorkspaceState>("delete_tab_group", { groupId }),
  selectTabGroup: (groupId: string) =>
    invoke<WorkspaceState>("select_tab_group", { groupId }),
  setGroupGithubAccount: (groupId: string, username: string | null) =>
    invoke<WorkspaceState>("set_group_github_account", { groupId, username }),
  openRepoInTab: (path: string, groupId?: string) =>
    invoke<WorkspaceState>("open_repo_in_tab", { path, groupId: groupId ?? null }),
  initNewRepo: (path: string, groupId?: string) =>
    invoke<WorkspaceState>("init_new_repo", { path, groupId: groupId ?? null }),
  selectRepoTab: (tabId: string) =>
    invoke<WorkspaceState>("select_repo_tab", { tabId }),
  moveTabToGroup: (tabId: string, targetGroupId: string) =>
    invoke<WorkspaceState>("move_tab_to_group", { tabId, targetGroupId }),
  closeRepoTab: (tabId: string) =>
    invoke<WorkspaceState>("close_repo_tab", { tabId }),
  saveGithubPat: (pat: string | null) =>
    invoke<WorkspaceState>("save_github_pat", { pat }),
  addGithubPatAccount: (pat: string) =>
    invoke<WorkspaceState>("add_github_pat_account", { pat }),
  setActiveGithubAccount: (username: string) =>
    invoke<WorkspaceState>("set_active_github_account", { username }),
  removeGithubAccount: (username: string) =>
    invoke<WorkspaceState>("remove_github_account", { username }),
  saveGithubOauthClientId: (clientId: string | null) =>
    invoke<WorkspaceState>("save_github_oauth_client_id", { clientId }),

  // Git Read Engine
  getRepoSnapshot: (repoPath: string, maxCommits = 500) =>
    invoke<RepoSnapshot>("get_repo_snapshot", { repoPath, maxCommits }),
  getCommitDetail: (repoPath: string, sha: string) =>
    invoke<CommitDetail>("get_commit_detail", { repoPath, sha }),
  getFileDiff: (
    repoPath: string,
    filePath: string,
    staged: boolean,
    commitSha?: string
  ) =>
    invoke<FileDiff>("get_file_diff", {
      repoPath,
      filePath,
      staged,
      commitSha: commitSha ?? null,
    }),

  // Staging & Commit
  stageFiles: (repoPath: string, paths: string[]) =>
    invoke<void>("stage_files", { repoPath, paths }),
  stageAll: (repoPath: string) => invoke<void>("stage_all", { repoPath }),
  unstageFiles: (repoPath: string, paths: string[]) =>
    invoke<void>("unstage_files", { repoPath, paths }),
  unstageAll: (repoPath: string) => invoke<void>("unstage_all", { repoPath }),
  discardFiles: (repoPath: string, paths: string[]) =>
    invoke<void>("discard_files", { repoPath, paths }),
  discardAllChanges: (repoPath: string) =>
    invoke<void>("discard_all_changes", { repoPath }),
  stashFile: (repoPath: string, filePath: string) =>
    invoke<string>("stash_file", { repoPath, filePath }),
  ignoreFile: (repoPath: string, filePath: string) =>
    invoke<void>("ignore_file", { repoPath, filePath }),
  openFileDefault: (repoPath: string, filePath: string) =>
    invoke<void>("open_file_default", { repoPath, filePath }),
  revealFileInOs: (repoPath: string, filePath: string) =>
    invoke<void>("reveal_file_in_os", { repoPath, filePath }),
  applyHunkAction: (
    repoPath: string,
    patch: string,
    action: "stage" | "unstage" | "discard"
  ) => invoke<void>("apply_hunk_action", { repoPath, patch, action }),
  commitChanges: (
    repoPath: string,
    summary: string,
    description: string,
    amend: boolean
  ) =>
    invoke<string>("commit_changes", { repoPath, summary, description, amend }),

  // Branches, Tags & Commit Ops
  checkoutRef: (repoPath: string, target: string, isRemote = false) =>
    invoke<string>("checkout_ref", { repoPath, target, isRemote }),
  createBranch: (
    repoPath: string,
    branchName: string,
    fromRef?: string,
    checkout = true
  ) =>
    invoke<string>("create_branch", {
      repoPath,
      branchName,
      fromRef: fromRef ?? null,
      checkout,
    }),
  deleteBranch: (repoPath: string, branchName: string, force = false) =>
    invoke<string>("delete_branch", { repoPath, branchName, force }),
  deleteRemoteBranch: (repoPath: string, remoteRef: string) =>
    invoke<string>("delete_remote_branch", { repoPath, remoteRef }),
  renameBranch: (repoPath: string, oldName: string, newName: string) =>
    invoke<string>("rename_branch", { repoPath, oldName, newName }),
  mergeBranch: (repoPath: string, sourceBranch: string) =>
    invoke<string>("merge_branch", { repoPath, sourceBranch }),
  rebaseBranch: (repoPath: string, ontoBranch: string) =>
    invoke<string>("rebase_branch", { repoPath, ontoBranch }),
  cherryPickCommit: (repoPath: string, sha: string) =>
    invoke<string>("cherry_pick_commit", { repoPath, sha }),
  revertCommit: (repoPath: string, sha: string) =>
    invoke<string>("revert_commit", { repoPath, sha }),
  resetToCommit: (
    repoPath: string,
    sha: string,
    mode: "soft" | "mixed" | "hard"
  ) => invoke<string>("reset_to_commit", { repoPath, sha, mode }),
  createTag: (repoPath: string, tagName: string, targetSha: string) =>
    invoke<string>("create_tag", { repoPath, tagName, targetSha }),
  deleteTag: (repoPath: string, tagName: string) =>
    invoke<string>("delete_tag", { repoPath, tagName }),
  pushTag: (repoPath: string, tagName: string, remote?: string) =>
    invoke<string>("push_tag", {
      repoPath,
      tagName,
      remote: remote ?? null,
    }),
  pushAllTags: (repoPath: string, remote?: string) =>
    invoke<string>("push_all_tags", {
      repoPath,
      remote: remote ?? null,
    }),
  deleteRemoteTag: (repoPath: string, tagName: string, remote?: string) =>
    invoke<string>("delete_remote_tag", {
      repoPath,
      tagName,
      remote: remote ?? null,
    }),

  // Top Action Bar
  fetchAll: (repoPath: string) => invoke<string>("fetch_all", { repoPath }),
  pullRepo: (repoPath: string, rebase = false) =>
    invoke<string>("pull_repo", { repoPath, rebase }),
  pushRepo: (repoPath: string, forceWithLease = false) =>
    invoke<string>("push_repo", { repoPath, forceWithLease }),
  stashPush: (repoPath: string, message?: string) =>
    invoke<string>("stash_push", { repoPath, message: message ?? null }),
  stashPop: (repoPath: string, index?: number) =>
    invoke<string>("stash_pop", { repoPath, index: index ?? null }),
  stashApply: (repoPath: string, index: number) =>
    invoke<string>("stash_apply", { repoPath, index }),
  stashDrop: (repoPath: string, index: number) =>
    invoke<string>("stash_drop", { repoPath, index }),
  undoAction: (repoPath: string) => invoke<string>("undo_action", { repoPath }),
  redoAction: (repoPath: string) => invoke<string>("redo_action", { repoPath }),
  launchTerminal: (repoPath: string) =>
    invoke<void>("launch_terminal", { repoPath }),

  // Conflict Resolution & Operation Control
  getConflictFile: (repoPath: string, filePath: string) =>
    invoke<ConflictFileContent>("get_conflict_file", { repoPath, filePath }),
  resolveConflictBlock: (
    repoPath: string,
    filePath: string,
    conflictIndex: number,
    choice: "ours" | "theirs" | "both_ours_first" | "both_theirs_first"
  ) =>
    invoke<ConflictFileContent>("resolve_conflict_block", {
      repoPath,
      filePath,
      conflictIndex,
      choice,
    }),
  saveConflictFileContent: (
    repoPath: string,
    filePath: string,
    content: string,
    markResolved: boolean
  ) =>
    invoke<ConflictFileContent>("save_conflict_file_content", {
      repoPath,
      filePath,
      content,
      markResolved,
    }),
  resolveConflictFile: (
    repoPath: string,
    filePath: string,
    strategy: "ours" | "theirs" | "mark_resolved"
  ) =>
    invoke<void>("resolve_conflict_file", {
      repoPath,
      filePath,
      strategy,
    }),
  continueGitOperation: (repoPath: string) =>
    invoke<string>("continue_git_operation", { repoPath }),
  abortGitOperation: (repoPath: string) =>
    invoke<string>("abort_git_operation", { repoPath }),

  // In-App Auto-Updater
  checkAppUpdate: () => invoke<AppUpdateInfo>("check_app_update"),
  installAppUpdate: (downloadUrl: string, assetName: string) =>
    invoke<string>("install_app_update", { downloadUrl, assetName }),

  // GitHub Integration
  getGithubStatus: () => invoke<GitHubAuthStatus>("get_github_status"),
  startGithubBrowserLogin: () =>
    invoke<GitHubBrowserAuthStart>("start_github_browser_login"),
  pollGithubBrowserLogin: (flowId: string) =>
    invoke<GitHubBrowserAuthPoll>("poll_github_browser_login", { flowId }),
  listGithubRepos: () => invoke<GitHubRepoItem[]>("list_github_repos"),
  listGithubPrs: (slug: string) =>
    invoke<GitHubPullRequest[]>("list_github_prs", { slug }),
  createGithubPr: (
    slug: string,
    title: string,
    body: string,
    head: string,
    base: string,
    draft = false
  ) =>
    invoke<GitHubPullRequest>("create_github_pr", {
      slug,
      title,
      body,
      head,
      base,
      draft,
    }),
  cloneGithubRepo: (
    cloneUrl: string,
    destinationParent: string,
    folderName: string,
    groupId?: string
  ) =>
    invoke<WorkspaceState>("clone_github_repo", {
      cloneUrl,
      destinationParent,
      folderName,
      groupId: groupId ?? null,
    }),
};
