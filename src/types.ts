export interface TabGroup {
  id: string;
  name: string;
  color: string;
  icon?: string | null;
  githubAccount?: string | null;
}

export interface SavedGitHubAccount {
  username: string;
  token: string;
  name?: string | null;
  avatarUrl?: string | null;
  source: string;
}

export interface RepoTab {
  id: string;
  groupId: string;
  name: string;
  path: string;
}

export interface WorkspaceState {
  groups: TabGroup[];
  tabs: RepoTab[];
  activeGroupId: string;
  activeTabId: string | null;
  recentRepos: string[];
  githubPat: string | null;
  githubAccounts: SavedGitHubAccount[];
  activeGithubUsername: string | null;
  githubOauthClientId: string | null;
}

export interface GraphRefBadge {
  name: string;
  fullName: string;
  kind: "head" | "local" | "remote" | "tag";
  isHead: boolean;
  color: string;
}

export interface RowSegment {
  fromLane: number;
  toLane: number;
  color: string;
}

export interface CommitNode {
  sha: string;
  shortSha: string;
  summary: string;
  body: string;
  authorName: string;
  authorEmail: string;
  avatarHash: string;
  timestamp: number;
  parents: string[];
  lane: number;
  color: string;
  isMerge: boolean;
  isHead: boolean;
  topSegments: RowSegment[];
  bottomSegments: RowSegment[];
  refs: GraphRefBadge[];
}

export interface BranchInfo {
  name: string;
  isHead: boolean;
  upstream: string | null;
  ahead: number;
  behind: number;
  targetSha: string;
}

export interface RemoteBranchInfo {
  name: string;
  remote: string;
  shortName: string;
  targetSha: string;
}

export interface TagInfo {
  name: string;
  targetSha: string;
}

export interface StashInfo {
  index: number;
  message: string;
  sha: string;
}

export interface WorkingFile {
  path: string;
  oldPath?: string | null;
  status: string; // "M" | "A" | "D" | "R" | "C" | "U" | "?"
}

export interface RepoSnapshot {
  path: string;
  name: string;
  headBranch: string | null;
  headSha: string | null;
  isDetached: boolean;
  ahead: number;
  behind: number;
  stateLabel: string | null;
  localBranches: BranchInfo[];
  remoteBranches: RemoteBranchInfo[];
  tags: TagInfo[];
  stashes: StashInfo[];
  unstagedFiles: WorkingFile[];
  stagedFiles: WorkingFile[];
  commits: CommitNode[];
  maxLanes: number;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  githubSlug: string | null;
  remotes: string[];
}

export interface CommitDetail {
  sha: string;
  shortSha: string;
  summary: string;
  body: string;
  authorName: string;
  authorEmail: string;
  avatarHash: string;
  timestamp: number;
  parents: string[];
  files: WorkingFile[];
}

export interface DiffLine {
  origin: string; // "+" | "-" | " " | "\\"
  oldLineno: number | null;
  newLineno: number | null;
  content: string;
}

export interface DiffHunk {
  index: number;
  header: string;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: DiffLine[];
  patch: string;
}

export interface FileDiff {
  path: string;
  oldPath: string | null;
  status: string;
  isBinary: boolean;
  additions: number;
  deletions: number;
  hunks: DiffHunk[];
}

export interface GitHubAccountInfo {
  username: string;
  name: string | null;
  avatarUrl: string | null;
  source: "gh_cli" | "oauth" | "pat" | string;
  isActive: boolean;
}

export interface GitHubAuthStatus {
  connected: boolean;
  source: "gh_cli" | "oauth" | "pat" | "none" | string;
  username: string | null;
  avatarUrl: string | null;
  name: string | null;
  accounts: GitHubAccountInfo[];
  ghCliAvailable: boolean;
  oauthClientIdConfigured: boolean;
}

export interface GitHubBrowserAuthStart {
  flowId: string;
  mode: "gh_cli" | "device_flow" | string;
  userCode: string;
  verificationUri: string;
}

export interface GitHubBrowserAuthPoll {
  status: "pending" | "completed" | "error" | string;
  username: string | null;
  message: string | null;
}

export interface GitHubRepoItem {
  fullName: string;
  name: string;
  description: string | null;
  private: boolean;
  cloneUrl: string;
  sshUrl: string;
  htmlUrl: string;
  updatedAt: string;
  defaultBranch: string;
}

export interface GitHubPullRequest {
  number: number;
  title: string;
  state: string;
  author: string;
  authorAvatar: string | null;
  headRef: string;
  baseRef: string;
  htmlUrl: string;
  draft: boolean;
  createdAt: string;
}

export interface ConflictSegment {
  kind: "context" | "conflict";
  index: number | null;
  oursLabel: string | null;
  theirsLabel: string | null;
  lines: string[];
  oursLines: string[];
  baseLines: string[];
  theirsLines: string[];
}

export interface ConflictFileContent {
  path: string;
  conflictCount: number;
  isBinary: boolean;
  rawContent: string;
  segments: ConflictSegment[];
}

export interface AppUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseName: string;
  releaseNotes: string;
  releaseUrl: string;
  downloadUrl: string | null;
  assetName: string | null;
  assetSize: number | null;
  platformLabel: string;
}

export type SelectedFileTarget = {
  path: string;
  staged: boolean;
  commitSha?: string;
  isConflict?: boolean;
};
