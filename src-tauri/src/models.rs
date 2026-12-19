use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabGroup {
    pub id: String,
    pub name: String,
    pub color: String,
    pub icon: Option<String>,
    #[serde(default)]
    pub github_account: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedGitHubAccount {
    pub username: String,
    pub token: String,
    pub name: Option<String>,
    pub avatar_url: Option<String>,
    pub source: String, // "oauth" | "pat"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoTab {
    pub id: String,
    pub group_id: String,
    pub name: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceState {
    pub groups: Vec<TabGroup>,
    pub tabs: Vec<RepoTab>,
    pub active_group_id: String,
    pub active_tab_id: Option<String>,
    pub recent_repos: Vec<String>,
    pub github_pat: Option<String>,
    #[serde(default)]
    pub github_accounts: Vec<SavedGitHubAccount>,
    #[serde(default)]
    pub active_github_username: Option<String>,
    #[serde(default)]
    pub github_oauth_client_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphRefBadge {
    pub name: String,
    pub full_name: String,
    pub kind: String, // "head" | "local" | "remote" | "tag"
    pub is_head: bool,
    pub color: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RowSegment {
    pub from_lane: usize,
    pub to_lane: usize,
    pub color: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RawCommitInput {
    pub sha: String,
    pub short_sha: String,
    pub summary: String,
    pub body: String,
    pub author_name: String,
    pub author_email: String,
    pub avatar_hash: String,
    pub timestamp: i64,
    pub parents: Vec<String>,
    pub refs: Vec<GraphRefBadge>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitNode {
    pub sha: String,
    pub short_sha: String,
    pub summary: String,
    pub body: String,
    pub author_name: String,
    pub author_email: String,
    pub avatar_hash: String,
    pub timestamp: i64,
    pub parents: Vec<String>,
    pub lane: usize,
    pub color: String,
    pub is_merge: bool,
    pub is_head: bool,
    pub top_segments: Vec<RowSegment>,
    pub bottom_segments: Vec<RowSegment>,
    pub refs: Vec<GraphRefBadge>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BranchInfo {
    pub name: String,
    pub is_head: bool,
    pub upstream: Option<String>,
    pub ahead: usize,
    pub behind: usize,
    pub target_sha: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteBranchInfo {
    pub name: String,
    pub remote: String,
    pub short_name: String,
    pub target_sha: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TagInfo {
    pub name: String,
    pub target_sha: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StashInfo {
    pub index: usize,
    pub message: String,
    pub sha: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkingFile {
    pub path: String,
    pub old_path: Option<String>,
    pub status: String, // "M" | "A" | "D" | "R" | "C" | "U" | "?"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoSnapshot {
    pub path: String,
    pub name: String,
    pub head_branch: Option<String>,
    pub head_sha: Option<String>,
    pub is_detached: bool,
    pub ahead: usize,
    pub behind: usize,
    pub state_label: Option<String>,
    pub local_branches: Vec<BranchInfo>,
    pub remote_branches: Vec<RemoteBranchInfo>,
    pub tags: Vec<TagInfo>,
    pub stashes: Vec<StashInfo>,
    pub unstaged_files: Vec<WorkingFile>,
    pub staged_files: Vec<WorkingFile>,
    pub commits: Vec<CommitNode>,
    pub max_lanes: usize,
    pub can_undo: bool,
    pub can_redo: bool,
    pub undo_label: Option<String>,
    pub redo_label: Option<String>,
    pub github_slug: Option<String>,
    pub remotes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitDetail {
    pub sha: String,
    pub short_sha: String,
    pub summary: String,
    pub body: String,
    pub author_name: String,
    pub author_email: String,
    pub avatar_hash: String,
    pub timestamp: i64,
    pub parents: Vec<String>,
    pub files: Vec<WorkingFile>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffLine {
    pub origin: String, // "+" | "-" | " " | "H"
    pub old_lineno: Option<u32>,
    pub new_lineno: Option<u32>,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffHunk {
    pub index: usize,
    pub header: String,
    pub old_start: u32,
    pub old_lines: u32,
    pub new_start: u32,
    pub new_lines: u32,
    pub lines: Vec<DiffLine>,
    pub patch: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileDiff {
    pub path: String,
    pub old_path: Option<String>,
    pub status: String,
    pub is_binary: bool,
    pub additions: usize,
    pub deletions: usize,
    pub hunks: Vec<DiffHunk>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictSegment {
    pub kind: String, // "context" | "conflict"
    pub index: Option<usize>,
    pub ours_label: Option<String>,
    pub theirs_label: Option<String>,
    pub lines: Vec<String>,
    pub ours_lines: Vec<String>,
    pub base_lines: Vec<String>,
    pub theirs_lines: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictFileContent {
    pub path: String,
    pub conflict_count: usize,
    pub is_binary: bool,
    pub raw_content: String,
    pub segments: Vec<ConflictSegment>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub release_name: String,
    pub release_notes: String,
    pub release_url: String,
    pub download_url: Option<String>,
    pub asset_name: Option<String>,
    pub asset_size: Option<u64>,
    pub platform_label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubAccountInfo {
    pub username: String,
    pub name: Option<String>,
    pub avatar_url: Option<String>,
    pub source: String, // "gh_cli" | "oauth" | "pat"
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubAuthStatus {
    pub connected: bool,
    pub source: String, // "gh_cli" | "oauth" | "pat" | "none"
    pub username: Option<String>,
    pub avatar_url: Option<String>,
    pub name: Option<String>,
    pub accounts: Vec<GitHubAccountInfo>,
    pub gh_cli_available: bool,
    pub oauth_client_id_configured: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubBrowserAuthStart {
    pub flow_id: String,
    pub mode: String, // "gh_cli" | "device_flow"
    pub user_code: String,
    pub verification_uri: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubBrowserAuthPoll {
    pub status: String, // "pending" | "completed" | "error"
    pub username: Option<String>,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubRepoItem {
    pub full_name: String,
    pub name: String,
    pub description: Option<String>,
    pub private: bool,
    pub clone_url: String,
    pub ssh_url: String,
    pub html_url: String,
    pub updated_at: String,
    pub default_branch: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitHubPullRequest {
    pub number: u64,
    pub title: String,
    pub state: String,
    pub author: String,
    pub author_avatar: Option<String>,
    pub head_ref: String,
    pub base_ref: String,
    pub html_url: String,
    pub draft: bool,
    pub created_at: String,
}
