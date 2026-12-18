import React, { useEffect, useRef, useState } from "react";
import {
  X,
  Lock,
  Globe,
  Download,
  GitPullRequest,
  KeyRound,
  CheckCircle2,
  FolderOpen,
  RefreshCw,
  ExternalLink,
  Copy,
  Check,
  Trash2,
  ChevronDown,
  ChevronRight,
  Link2,
} from "lucide-react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { GitHubIcon } from "./GitHubIcon";
import { api } from "../api";
import type {
  GitHubAuthStatus,
  GitHubBrowserAuthStart,
  GitHubRepoItem,
  RepoSnapshot,
  WorkspaceState,
} from "../types";

interface Props {
  initialTab: "account" | "clone" | "pr";
  workspace: WorkspaceState;
  activeRepo: RepoSnapshot | null;
  githubStatus: GitHubAuthStatus;
  onClose: () => void;
  onWorkspaceUpdated: (ws: WorkspaceState) => void;
  onRefreshGithubStatus: () => Promise<void>;
  onPrCreated: () => void;
  onToast: (msg: string) => void;
}

export const GitHubModal: React.FC<Props> = ({
  initialTab,
  workspace,
  activeRepo,
  githubStatus,
  onClose,
  onWorkspaceUpdated,
  onRefreshGithubStatus,
  onPrCreated,
  onToast,
}) => {
  const [tab, setTab] = useState<"account" | "clone" | "pr">(initialTab);

  // Guided Browser OAuth flow state
  const [startingBrowserAuth, setStartingBrowserAuth] = useState(false);
  const [browserFlow, setBrowserFlow] = useState<GitHubBrowserAuthStart | null>(
    null
  );
  const [codeCopied, setCodeCopied] = useState(false);
  const [flowSuccessUser, setFlowSuccessUser] = useState<string | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  // Advanced PAT & custom OAuth Client ID state
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [patInput, setPatInput] = useState("");
  const [savingPat, setSavingPat] = useState(false);
  const [clientIdInput, setClientIdInput] = useState(
    workspace.githubOauthClientId || ""
  );
  const [savingClientId, setSavingClientId] = useState(false);

  // Clone state
  const [repos, setRepos] = useState<GitHubRepoItem[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [repoSearch, setRepoSearch] = useState("");
  const [destDir, setDestDir] = useState("");
  const [useSsh, setUseSsh] = useState(false);
  const [cloningName, setCloningName] = useState<string | null>(null);

  // PR creation state
  const [prTitle, setPrTitle] = useState(activeRepo?.headBranch || "");
  const [prBody, setPrBody] = useState("");
  const [prHead, setPrHead] = useState(activeRepo?.headBranch || "");
  const [prBase, setPrBase] = useState("main");
  const [prDraft, setPrDraft] = useState(false);
  const [creatingPr, setCreatingPr] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    api
      .getDefaultCloneDir()
      .then((dir) => setDestDir((prev) => prev || dir))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (tab === "clone" && githubStatus.connected) {
      loadRepos();
    }
  }, [tab, githubStatus.connected, githubStatus.username]);

  // Clean up polling interval on unmount
  useEffect(() => {
    return () => {
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
    };
  }, []);

  const stopPolling = () => {
    if (pollTimerRef.current) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const handleStartBrowserSignIn = async () => {
    stopPolling();
    setStartingBrowserAuth(true);
    setErrorMsg(null);
    setFlowSuccessUser(null);
    setBrowserFlow(null);

    try {
      const started = await api.startGithubBrowserLogin();
      setBrowserFlow(started);

      // Copy code automatically so the user can simply Cmd+V / Ctrl+V in the browser
      try {
        await navigator.clipboard.writeText(started.userCode);
        setCodeCopied(true);
      } catch {
        setCodeCopied(false);
      }

      // For native Device Flow, open browser directly (gh_cli already opens the browser tab)
      if (started.mode === "device_flow") {
        openUrl(started.verificationUri).catch(() => {});
      }

      // Poll completion every 1.5s
      pollTimerRef.current = window.setInterval(async () => {
        try {
          const poll = await api.pollGithubBrowserLogin(started.flowId);
          if (poll.status === "completed") {
            stopPolling();
            setBrowserFlow(null);
            setFlowSuccessUser(poll.username || "GitHub");
            const ws = await api.getWorkspaceState();
            onWorkspaceUpdated(ws);
            await onRefreshGithubStatus();
            onToast(
              poll.username
                ? `Connected to GitHub as @${poll.username}!`
                : "Connected to GitHub!"
            );
          } else if (poll.status === "error") {
            stopPolling();
            setBrowserFlow(null);
            setErrorMsg(poll.message || "GitHub sign-in failed.");
          }
        } catch (e: unknown) {
          stopPolling();
          setErrorMsg(String(e));
        }
      }, 1500);
    } catch (e: unknown) {
      setErrorMsg(String(e));
    } finally {
      setStartingBrowserAuth(false);
    }
  };

  const loadRepos = async () => {
    setLoadingRepos(true);
    setErrorMsg(null);
    try {
      const list = await api.listGithubRepos();
      setRepos(list);
    } catch (e: unknown) {
      setErrorMsg(String(e));
    } finally {
      setLoadingRepos(false);
    }
  };

  const handleAddPatAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patInput.trim()) return;
    setSavingPat(true);
    setErrorMsg(null);
    try {
      const ws = await api.addGithubPatAccount(patInput.trim());
      onWorkspaceUpdated(ws);
      setPatInput("");
      await onRefreshGithubStatus();
      onToast("GitHub account added!");
    } catch (e: unknown) {
      setErrorMsg(String(e));
    } finally {
      setSavingPat(false);
    }
  };

  const handleSaveClientId = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingClientId(true);
    setErrorMsg(null);
    try {
      const ws = await api.saveGithubOauthClientId(clientIdInput.trim() || null);
      onWorkspaceUpdated(ws);
      await onRefreshGithubStatus();
      onToast("GitHub OAuth App Client ID saved!");
    } catch (e: unknown) {
      setErrorMsg(String(e));
    } finally {
      setSavingClientId(false);
    }
  };

  const handleSwitchAccount = async (username: string) => {
    setErrorMsg(null);
    try {
      const ws = await api.setActiveGithubAccount(username);
      onWorkspaceUpdated(ws);
      await onRefreshGithubStatus();
      onToast(`Switched active GitHub account to @${username}`);
    } catch (e: unknown) {
      setErrorMsg(String(e));
    }
  };

  const handleRemoveAccount = async (username: string) => {
    setErrorMsg(null);
    try {
      const ws = await api.removeGithubAccount(username);
      onWorkspaceUpdated(ws);
      await onRefreshGithubStatus();
      onToast(`Removed @${username}`);
    } catch (e: unknown) {
      setErrorMsg(String(e));
    }
  };

  const handlePickDest = async () => {
    const picked = await openDialog({
      directory: true,
      multiple: false,
      title: "Select destination folder for cloning",
    });
    if (typeof picked === "string") {
      setDestDir(picked);
    }
  };

  const handleClone = async (item: GitHubRepoItem) => {
    setCloningName(item.fullName);
    setErrorMsg(null);
    try {
      const url = useSsh ? item.sshUrl : item.cloneUrl;
      const ws = await api.cloneGithubRepo(
        url,
        destDir,
        item.name,
        workspace.activeGroupId
      );
      onWorkspaceUpdated(ws);
      onToast(`Cloned and opened ${item.name}!`);
      onClose();
    } catch (e: unknown) {
      setErrorMsg(String(e));
    } finally {
      setCloningName(null);
    }
  };

  const handleCreatePr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRepo?.githubSlug) return;
    setCreatingPr(true);
    setErrorMsg(null);
    try {
      const pr = await api.createGithubPr(
        activeRepo.githubSlug,
        prTitle,
        prBody,
        prHead,
        prBase,
        prDraft
      );
      onToast(`Pull Request #${pr.number} created!`);
      onPrCreated();
      openUrl(pr.htmlUrl);
      onClose();
    } catch (e: unknown) {
      setErrorMsg(String(e));
    } finally {
      setCreatingPr(false);
    }
  };

  const activeGroup = workspace.groups.find(
    (g) => g.id === workspace.activeGroupId
  );

  return (
    <div
      className="fixed inset-0 bg-black/65 backdrop-blur-xs flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-[#1f2128] border border-[#363947] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        {/* Top Header */}
        <div className="px-4 py-3 bg-[#191a20] border-b border-[#2e303b] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <GitHubIcon className="w-5 h-5 text-white" />
            <span className="text-sm font-bold text-white">
              GitHub Integration
            </span>
            {githubStatus.connected && (
              <span className="px-2 py-0.5 rounded-full bg-[#243d2d] border border-[#428458] text-[#b9f2c8] text-[10.5px] font-semibold">
                Active: @{githubStatus.username}
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-[#2f323d] text-[#9fa3b2] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 bg-[#1c1d24] border-b border-[#2e303b] flex items-center gap-5 text-xs">
          <button
            onClick={() => setTab("account")}
            className={`py-2.5 border-b-2 font-semibold cursor-pointer ${
              tab === "account"
                ? "border-[#15a0bf] text-[#6cd7ee]"
                : "border-transparent text-[#8f93a2] hover:text-white"
            }`}
          >
            Accounts &amp; Browser Sign-In
          </button>
          <button
            onClick={() => setTab("clone")}
            className={`py-2.5 border-b-2 font-semibold cursor-pointer ${
              tab === "clone"
                ? "border-[#15a0bf] text-[#6cd7ee]"
                : "border-transparent text-[#8f93a2] hover:text-white"
            }`}
          >
            Clone Repository
          </button>
          <button
            onClick={() => setTab("pr")}
            className={`py-2.5 border-b-2 font-semibold cursor-pointer ${
              tab === "pr"
                ? "border-[#15a0bf] text-[#6cd7ee]"
                : "border-transparent text-[#8f93a2] hover:text-white"
            }`}
          >
            Create Pull Request
          </button>
        </div>

        {errorMsg && (
          <div className="mx-4 mt-3 px-3 py-2 rounded bg-[#462126] border border-[#963d47] text-[#f5cdd2] text-xs">
            {errorMsg}
          </div>
        )}

        {/* Tab 1: Guided Browser Sign-In & Multi-Account Manager */}
        {tab === "account" && (
          <div className="p-4 flex-1 overflow-y-auto space-y-4 text-xs">
            {/* Hero 1-Click Browser Sign-In Card */}
            <div className="p-4 rounded-lg bg-[#17181e] border border-[#313441] space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-sm font-bold text-white mb-0.5">
                    Connect a GitHub Account via Browser
                  </div>
                  <p className="text-[11.5px] text-[#969aa8] leading-relaxed">
                    Sign in directly through GitHub.com in your browser. You can
                    connect multiple accounts (e.g. Personal &amp; Work) and Git
                    Trident will automatically pick the right account when pushing
                    or pulling.
                  </p>
                </div>

                {!browserFlow && (
                  <button
                    disabled={startingBrowserAuth}
                    onClick={handleStartBrowserSignIn}
                    className="px-4 py-2 rounded-md bg-[#285a3b] hover:bg-[#316e48] border border-[#489b67] text-white font-semibold flex items-center gap-2 shrink-0 cursor-pointer disabled:opacity-45 shadow-sm"
                  >
                    <GitHubIcon className="w-4 h-4" />
                    <span>
                      {startingBrowserAuth
                        ? "Starting..."
                        : githubStatus.accounts.length > 0
                        ? "Add GitHub Account"
                        : "Sign in with GitHub"}
                    </span>
                  </button>
                )}
              </div>

              {/* Guided Step-by-Step Browser Authorization Card */}
              {browserFlow && (
                <div className="mt-2 p-3.5 rounded-lg bg-[#1e2533] border border-[#3f5d8f] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#9ec5ff]">
                      Complete sign-in in your browser
                    </span>
                    <button
                      onClick={() => {
                        stopPolling();
                        setBrowserFlow(null);
                      }}
                      className="text-[11px] text-[#969aa8] hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 p-3 rounded bg-[#14171f] border border-[#2f394f]">
                    <div>
                      <div className="text-[10.5px] text-[#8d96ab] mb-1">
                        1. Paste this one-time verification code on GitHub:
                      </div>
                      <div className="text-2xl font-mono-code font-bold tracking-[0.2em] text-white select-all">
                        {browserFlow.userCode}
                      </div>
                    </div>
                    <button
                      onClick={async () => {
                        await navigator.clipboard.writeText(
                          browserFlow.userCode
                        );
                        setCodeCopied(true);
                      }}
                      className="px-3 py-1.5 rounded bg-[#273247] hover:bg-[#33415c] border border-[#4a6494] text-white flex items-center gap-1.5 cursor-pointer"
                    >
                      {codeCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#52b870]" />
                          <span>Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Code</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-[#b8c8e6] text-[11.5px]">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#66a3ff]" />
                      <span>
                        2. Waiting for you to click <strong>Authorize</strong> on{" "}
                        <span className="font-mono-code text-white">
                          github.com/login/device
                        </span>
                        ...
                      </span>
                    </div>
                    <button
                      onClick={() => openUrl(browserFlow.verificationUri)}
                      className="px-3 py-1.5 rounded bg-[#2d4c86] hover:bg-[#385da3] text-white font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Browser</span>
                    </button>
                  </div>
                </div>
              )}

              {flowSuccessUser && (
                <div className="p-2.5 rounded bg-[#1e3828] border border-[#3e8055] text-[#c7f5d5] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#52b870] shrink-0" />
                  <span>
                    Successfully connected <strong>@{flowSuccessUser}</strong>!
                    You can now push, pull, and clone repositories for this
                    account.
                  </span>
                </div>
              )}
            </div>

            {/* Connected Accounts List */}
            <div className="space-y-2">
              <div className="text-[11px] uppercase tracking-wider font-bold text-[#8a8e9e]">
                Connected Accounts ({githubStatus.accounts.length})
              </div>

              {githubStatus.accounts.length === 0 ? (
                <div className="p-4 rounded-lg bg-[#17181e] border border-[#2d303c] text-center text-[#858999]">
                  No accounts connected yet. Click{" "}
                  <strong className="text-white">Sign in with GitHub</strong>{" "}
                  above to connect in seconds.
                </div>
              ) : (
                <div className="rounded-lg border border-[#2f323f] divide-y divide-[#292b36] bg-[#17181e] overflow-hidden">
                  {githubStatus.accounts.map((acc) => (
                    <div
                      key={acc.username}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {acc.avatarUrl ? (
                          <img
                            src={acc.avatarUrl}
                            alt={acc.username}
                            className="w-8 h-8 rounded-full object-cover border border-[#3a3e4d]"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-[#2a2d3a] flex items-center justify-center font-bold text-white">
                            {acc.username.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-white truncate">
                              @{acc.username}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#252834] text-[#9aa0b2]">
                              {acc.source === "gh_cli"
                                ? "GitHub CLI"
                                : acc.source === "oauth"
                                ? "Browser OAuth"
                                : "PAT"}
                            </span>
                          </div>
                          {acc.name && (
                            <div className="text-[11px] text-[#858999] truncate">
                              {acc.name}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {acc.isActive ? (
                          <span className="px-2.5 py-1 rounded bg-[#243d2d] border border-[#428458] text-[#b9f2c8] text-[11px] font-semibold flex items-center gap-1">
                            <Check className="w-3 h-3" />
                            Active
                          </span>
                        ) : (
                          <button
                            onClick={() => handleSwitchAccount(acc.username)}
                            className="px-2.5 py-1 rounded bg-[#272a36] hover:bg-[#333747] border border-[#3e4252] text-[#e1e3eb] text-[11px] font-medium cursor-pointer"
                          >
                            Set Active
                          </button>
                        )}
                        {acc.source !== "gh_cli" && (
                          <button
                            onClick={() => handleRemoveAccount(acc.username)}
                            className="p-1.5 rounded hover:bg-[#492429] text-[#8d91a0] hover:text-[#f27e86] cursor-pointer"
                            title="Remove saved account"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Bind Active Workspace Group to a Specific GitHub Account */}
            {activeGroup && githubStatus.accounts.length > 0 && (
              <div className="p-3 rounded-lg bg-[#17181e] border border-[#2e313d] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Link2 className="w-4 h-4 text-[#15a0bf] shrink-0" />
                  <div className="min-w-0">
                    <div className="font-semibold text-white">
                      Workspace &ldquo;{activeGroup.name}&rdquo; Default Account
                    </div>
                    <div className="text-[11px] text-[#858999]">
                      Git Trident auto-matches repo owners; optionally pin a
                      default account for this group.
                    </div>
                  </div>
                </div>
                <select
                  value={activeGroup.githubAccount || ""}
                  onChange={async (e) => {
                    const val = e.target.value || null;
                    const ws = await api.setGroupGithubAccount(
                      activeGroup.id,
                      val
                    );
                    onWorkspaceUpdated(ws);
                    await onRefreshGithubStatus();
                    onToast(
                      val
                        ? `Linked "${activeGroup.name}" to @${val}`
                        : `Cleared pinned account for "${activeGroup.name}"`
                    );
                  }}
                  className="px-2.5 py-1.5 rounded bg-[#22242e] border border-[#383c4c] text-white text-xs shrink-0"
                >
                  <option value="">Auto (Active Account)</option>
                  {githubStatus.accounts.map((a) => (
                    <option key={a.username} value={a.username}>
                      @{a.username}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Collapsible Advanced: PAT / Custom GitHub OAuth Client ID */}
            <div className="border-t border-[#2c2f3b] pt-2">
              <button
                onClick={() => setShowAdvanced((v) => !v)}
                className="flex items-center gap-1.5 text-[#8f93a2] hover:text-white font-medium cursor-pointer"
              >
                {showAdvanced ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
                <span>Advanced: Personal Access Token or Custom OAuth App</span>
              </button>

              {showAdvanced && (
                <div className="mt-3 space-y-4 pl-2">
                  <form onSubmit={handleAddPatAccount} className="space-y-2">
                    <label className="flex items-center gap-1.5 font-semibold text-[#cbd2df]">
                      <KeyRound className="w-3.5 h-3.5 text-[#15a0bf]" />
                      <span>Add Account via Personal Access Token</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="password"
                        value={patInput}
                        onChange={(e) => setPatInput(e.target.value)}
                        placeholder="ghp_... or github_pat_..."
                        className="flex-1 px-3 py-1.5 rounded bg-[#14151a] border border-[#323542] text-white font-mono-code focus:outline-none focus:border-[#4b83d6]"
                      />
                      <button
                        type="submit"
                        disabled={savingPat || !patInput.trim()}
                        className="px-3.5 py-1.5 rounded bg-[#2b4c85] hover:bg-[#365ea3] text-white font-semibold cursor-pointer disabled:opacity-40"
                      >
                        {savingPat ? "Verifying..." : "Add Token"}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        openUrl(
                          "https://github.com/settings/tokens/new?scopes=repo,read:user,workflow&description=GitTrident"
                        )
                      }
                      className="text-[#69b7ff] hover:underline cursor-pointer text-[11px]"
                    >
                      Generate a token on GitHub.com →
                    </button>
                  </form>

                  <form onSubmit={handleSaveClientId} className="space-y-2">
                    <label className="block font-semibold text-[#cbd2df]">
                      Custom GitHub OAuth App Client ID (Device Flow without `gh` CLI)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        value={clientIdInput}
                        onChange={(e) => setClientIdInput(e.target.value)}
                        placeholder="Ov23li..."
                        className="flex-1 px-3 py-1.5 rounded bg-[#14151a] border border-[#323542] text-white font-mono-code focus:outline-none focus:border-[#4b83d6]"
                      />
                      <button
                        type="submit"
                        disabled={savingClientId}
                        className="px-3.5 py-1.5 rounded bg-[#272a36] hover:bg-[#333747] border border-[#3e4252] text-white font-semibold cursor-pointer"
                      >
                        {savingClientId ? "Saving..." : "Save"}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        openUrl("https://github.com/settings/applications/new")
                      }
                      className="text-[#69b7ff] hover:underline cursor-pointer text-[11px]"
                    >
                      Register a free GitHub OAuth App (enable Device Flow) →
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 2: Clone from GitHub */}
        {tab === "clone" && (
          <div className="p-4 flex-1 flex flex-col min-h-0 space-y-3 text-xs">
            {!githubStatus.connected ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-[#aeb2c0]">
                  Sign in with GitHub via your browser to browse and clone your
                  repositories in one click.
                </p>
                <button
                  onClick={() => {
                    setTab("account");
                    handleStartBrowserSignIn();
                  }}
                  className="px-4 py-2 rounded-md bg-[#285a3b] hover:bg-[#316e48] border border-[#489b67] text-white font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <GitHubIcon className="w-4 h-4" />
                  <span>Sign in with GitHub</span>
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <div className="flex-1 flex items-center gap-2 bg-[#14151a] border border-[#303340] rounded px-2.5 py-1.5">
                    <span className="text-[#858999] shrink-0">Destination:</span>
                    <input
                      value={destDir}
                      onChange={(e) => setDestDir(e.target.value)}
                      className="flex-1 bg-transparent text-white font-mono-code focus:outline-none text-[11px]"
                    />
                    <button
                      onClick={handlePickDest}
                      className="px-2 py-0.5 rounded bg-[#272a36] hover:bg-[#323645] text-[#d4d6df] flex items-center gap-1 cursor-pointer"
                    >
                      <FolderOpen className="w-3 h-3" />
                      Browse
                    </button>
                  </div>

                  <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#14151a] border border-[#303340] text-[#d4d6df] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useSsh}
                      onChange={(e) => setUseSsh(e.target.checked)}
                      className="accent-[#15a0bf]"
                    />
                    <span>SSH</span>
                  </label>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    autoFocus
                    value={repoSearch}
                    onChange={(e) => setRepoSearch(e.target.value)}
                    placeholder={`Filter @${githubStatus.username}'s repositories...`}
                    className="flex-1 px-3 py-1.5 rounded bg-[#14151a] border border-[#303340] text-white focus:outline-none focus:border-[#4b83d6]"
                  />
                  <button
                    onClick={loadRepos}
                    disabled={loadingRepos}
                    className="p-1.5 rounded bg-[#272a36] hover:bg-[#323645] text-[#d4d6df] cursor-pointer"
                    title="Refresh repository list"
                  >
                    <RefreshCw
                      className={`w-4 h-4 ${loadingRepos ? "animate-spin" : ""}`}
                    />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto border border-[#2d303c] rounded-lg divide-y divide-[#252833] bg-[#16171d]">
                  {loadingRepos ? (
                    <div className="p-8 text-center text-[#8d91a0]">
                      Fetching repositories for @{githubStatus.username}...
                    </div>
                  ) : (
                    repos
                      .filter((r) =>
                        r.fullName
                          .toLowerCase()
                          .includes(repoSearch.toLowerCase())
                      )
                      .map((r) => (
                        <div
                          key={r.fullName}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-[#1f212b]"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-semibold text-white">
                              {r.private ? (
                                <Lock className="w-3.5 h-3.5 text-[#d8b342] shrink-0" />
                              ) : (
                                <Globe className="w-3.5 h-3.5 text-[#15a0bf] shrink-0" />
                              )}
                              <span className="truncate">{r.fullName}</span>
                            </div>
                            {r.description && (
                              <div className="text-[11px] text-[#858999] truncate mt-0.5">
                                {r.description}
                              </div>
                            )}
                          </div>
                          <button
                            disabled={!!cloningName}
                            onClick={() => handleClone(r)}
                            className="px-3 py-1.5 rounded bg-[#1e4049] hover:bg-[#265460] border border-[#2d7e8d] text-[#b4f2fc] font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-40"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {cloningName === r.fullName
                              ? "Cloning..."
                              : `Clone into "${activeGroup?.name || "Tab"}"`}
                          </button>
                        </div>
                      ))
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* Tab 3: Create Pull Request */}
        {tab === "pr" && (
          <form onSubmit={handleCreatePr} className="p-4 space-y-3 text-xs">
            {!activeRepo?.githubSlug ? (
              <div className="p-6 text-center text-[#969aa8]">
                The active repository does not have a <code>github.com</code>{" "}
                remote configured.
              </div>
            ) : (
              <>
                <div className="text-[#969aa8]">
                  Target repository:{" "}
                  <span className="text-white font-semibold">
                    {activeRepo.githubSlug}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-[#8d91a0] mb-1">
                      Source branch (head)
                    </label>
                    <select
                      value={prHead}
                      onChange={(e) => setPrHead(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded bg-[#14151a] border border-[#303340] text-white"
                    >
                      {activeRepo.localBranches.map((b) => (
                        <option key={b.name} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#8d91a0] mb-1">
                      Target branch (base)
                    </label>
                    <input
                      value={prBase}
                      onChange={(e) => setPrBase(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded bg-[#14151a] border border-[#303340] text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-[#8d91a0] mb-1">
                    Pull Request Title
                  </label>
                  <input
                    required
                    value={prTitle}
                    onChange={(e) => setPrTitle(e.target.value)}
                    placeholder="e.g. feat: add workspace tab groups"
                    className="w-full px-3 py-1.5 rounded bg-[#14151a] border border-[#303340] text-white focus:outline-none focus:border-[#4b83d6]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-[#8d91a0] mb-1">
                    Description
                  </label>
                  <textarea
                    rows={5}
                    value={prBody}
                    onChange={(e) => setPrBody(e.target.value)}
                    placeholder="Summary of changes..."
                    className="w-full px-3 py-1.5 rounded bg-[#14151a] border border-[#303340] text-white focus:outline-none focus:border-[#4b83d6]"
                  />
                </div>

                <div className="flex items-center justify-between pt-2">
                  <label className="flex items-center gap-1.5 text-[#aeb2c0] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={prDraft}
                      onChange={(e) => setPrDraft(e.target.checked)}
                      className="accent-[#15a0bf]"
                    />
                    <span>Create as Draft</span>
                  </label>

                  <button
                    type="submit"
                    disabled={creatingPr || !prTitle.trim()}
                    className="px-4 py-2 rounded bg-[#285a3b] hover:bg-[#316e48] border border-[#489b67] text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <GitPullRequest className="w-4 h-4" />
                    {creatingPr ? "Creating..." : "Create Pull Request"}
                  </button>
                </div>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
