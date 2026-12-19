import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  FolderOpen,
  FolderPlus,
  Layers,
  Clock,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  GitPullRequest,
  Download,
  ExternalLink,
  RefreshCw,
  X,
} from "lucide-react";
import { GitHubIcon } from "./components/GitHubIcon";
import { api, modKey, pathBasename } from "./api";
import type {
  AppUpdateInfo,
  CommitDetail,
  ConflictFileContent,
  FileDiff,
  GitHubAuthStatus,
  GitHubPullRequest,
  RepoSnapshot,
  SelectedFileTarget,
  WorkspaceState,
} from "./types";
import { TabGroupsBar } from "./components/TabGroupsBar";
import { ActionToolbar } from "./components/ActionToolbar";
import { LeftSidebar } from "./components/LeftSidebar";
import { CommitGraph } from "./components/CommitGraph";
import { RightPanel } from "./components/RightPanel";
import { DiffViewer } from "./components/DiffViewer";
import { ConflictResolver } from "./components/ConflictResolver";
import { GitHubModal } from "./components/GitHubModal";
import { CommandPalette, type PaletteCommand } from "./components/CommandPalette";

interface PromptDialogState {
  title: string;
  placeholder: string;
  defaultValue?: string;
  submitLabel: string;
  onConfirm: (value: string) => void;
}

interface ConfirmDialogState {
  title: string;
  message: string;
  danger?: boolean;
  confirmLabel: string;
  onConfirm: () => void;
}

export const App: React.FC = () => {
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null);
  const [repo, setRepo] = useState<RepoSnapshot | null>(null);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);

  // Selection & Views
  const [selectedNodeId, setSelectedNodeId] = useState<string>("WIP");
  const [commitDetail, setCommitDetail] = useState<CommitDetail | null>(null);
  const [selectedFile, setSelectedFile] = useState<SelectedFileTarget | null>(null);
  const [fileDiff, setFileDiff] = useState<FileDiff | null>(null);
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [conflictFile, setConflictFile] = useState<ConflictFileContent | null>(null);
  const [loadingConflict, setLoadingConflict] = useState(false);

  // In-App Auto-Updater state
  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);

  // Search & Modals
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [githubModalTab, setGithubModalTab] = useState<
    "account" | "clone" | "pr" | null
  >(null);
  const [promptDialog, setPromptDialog] = useState<PromptDialogState | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(
    null
  );

  // GitHub state
  const [githubStatus, setGithubStatus] = useState<GitHubAuthStatus>({
    connected: false,
    source: "none",
    username: null,
    avatarUrl: null,
    name: null,
    accounts: [],
    ghCliAvailable: false,
    oauthClientIdConfigured: false,
  });
  const [pullRequests, setPullRequests] = useState<GitHubPullRequest[]>([]);
  const [loadingPrs, setLoadingPrs] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<{
    message: string;
    isError?: boolean;
  } | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((message: string, isError = false) => {
    setToast({ message, isError });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3800);
  }, []);

  const activeTab = useMemo(() => {
    if (!workspace?.activeTabId) return null;
    return (
      workspace.tabs.find((t) => t.id === workspace.activeTabId) || null
    );
  }, [workspace]);

  const activeRepoPath = activeTab?.path || null;

  const refreshGithubAuth = useCallback(async () => {
    try {
      const st = await api.getGithubStatus();
      setGithubStatus(st);
    } catch {
      // silent
    }
  }, []);

  const refreshPullRequests = useCallback(async (slug: string | null) => {
    if (!slug) {
      setPullRequests([]);
      return;
    }
    setLoadingPrs(true);
    try {
      const prs = await api.listGithubPrs(slug);
      setPullRequests(prs);
    } catch {
      setPullRequests([]);
    } finally {
      setLoadingPrs(false);
    }
  }, []);

  const refreshRepo = useCallback(
    async (pathOverride?: string, preserveSelection = true) => {
      const targetPath = pathOverride ?? activeRepoPath;
      if (!targetPath) {
        setRepo(null);
        setCommitDetail(null);
        setSelectedFile(null);
        setPullRequests([]);
        return;
      }

      try {
        const snap = await api.getRepoSnapshot(targetPath, 500);
        setRepo(snap);

        const hasDirty =
          snap.unstagedFiles.length > 0 || snap.stagedFiles.length > 0;
        if (!preserveSelection) {
          setSelectedFile(null);
          setFileDiff(null);
          if (hasDirty) {
            setSelectedNodeId("WIP");
            setCommitDetail(null);
          } else if (snap.commits.length > 0) {
            setSelectedNodeId(snap.commits[0].sha);
          }
        } else if (
          selectedNodeId === "WIP" &&
          !hasDirty &&
          snap.commits.length > 0
        ) {
          setSelectedNodeId(snap.commits[0].sha);
        }
      } catch (e: unknown) {
        showToast(String(e), true);
      }
    },
    [activeRepoPath, selectedNodeId, showToast]
  );

  // Auto-collapse left sidebar into a 38px icon rail when opening a file diff
  useEffect(() => {
    setLeftCollapsed(!!selectedFile);
  }, [selectedFile]);

  // Initial boot
  useEffect(() => {
    (async () => {
      const ws = await api.getWorkspaceState();
      setWorkspace(ws);
      refreshGithubAuth();
    })();
  }, [refreshGithubAuth]);

  // Reload snapshot whenever active tab path changes
  useEffect(() => {
    if (activeRepoPath) {
      refreshRepo(activeRepoPath, false);
    } else {
      setRepo(null);
      setPullRequests([]);
    }
  }, [activeRepoPath]);

  // Load PRs when githubSlug changes
  useEffect(() => {
    refreshPullRequests(repo?.githubSlug ?? null);
  }, [repo?.githubSlug, githubStatus.connected, refreshPullRequests]);

  // Load commit detail when a commit row is selected
  useEffect(() => {
    if (!repo || selectedNodeId === "WIP") {
      setCommitDetail(null);
      return;
    }
    let cancelled = false;
    api
      .getCommitDetail(repo.path, selectedNodeId)
      .then((detail) => {
        if (!cancelled) setCommitDetail(detail);
      })
      .catch(() => {
        if (!cancelled) setCommitDetail(null);
      });
    return () => {
      cancelled = true;
    };
  }, [repo?.path, selectedNodeId]);

  // Load file diff OR conflict markers when selectedFile changes
  useEffect(() => {
    if (!repo || !selectedFile) {
      setFileDiff(null);
      setConflictFile(null);
      return;
    }
    let cancelled = false;

    if (selectedFile.isConflict) {
      setFileDiff(null);
      setLoadingConflict(true);
      api
        .getConflictFile(repo.path, selectedFile.path)
        .then((cf) => {
          if (!cancelled) setConflictFile(cf);
        })
        .catch((e) => {
          if (!cancelled) showToast(String(e), true);
        })
        .finally(() => {
          if (!cancelled) setLoadingConflict(false);
        });
      return () => {
        cancelled = true;
      };
    }

    setConflictFile(null);
    setLoadingDiff(true);
    api
      .getFileDiff(
        repo.path,
        selectedFile.path,
        selectedFile.staged,
        selectedFile.commitSha
      )
      .then((d) => {
        if (!cancelled) setFileDiff(d);
      })
      .catch((e) => {
        if (!cancelled) showToast(String(e), true);
      })
      .finally(() => {
        if (!cancelled) setLoadingDiff(false);
      });
    return () => {
      cancelled = true;
    };
  }, [repo?.path, selectedFile, repo?.unstagedFiles.length, repo?.stagedFiles.length]);

  // Background check for GitHub Releases app updates on startup
  const handleCheckForUpdates = useCallback(
    async (manual = false) => {
      try {
        const info = await api.checkAppUpdate();
        setUpdateInfo(info);
        if (info.hasUpdate) {
          setUpdateDismissed(false);
          if (manual) {
            showToast(`Update v${info.latestVersion} is available!`);
          }
        } else if (manual) {
          showToast(`You're up to date (v${info.currentVersion})`);
        }
      } catch (e: unknown) {
        if (manual) {
          showToast(`Update check failed: ${String(e)}`, true);
        }
      }
    },
    [showToast]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      handleCheckForUpdates(false);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [handleCheckForUpdates]);

  const handleInstallUpdate = useCallback(async () => {
    if (!updateInfo) return;
    if (!updateInfo.downloadUrl || !updateInfo.assetName) {
      openUrl(updateInfo.releaseUrl);
      return;
    }
    setInstallingUpdate(true);
    try {
      const msg = await api.installAppUpdate(
        updateInfo.downloadUrl,
        updateInfo.assetName
      );
      showToast(msg);
    } catch (e: unknown) {
      showToast(String(e), true);
      setInstallingUpdate(false);
    }
  }, [updateInfo, showToast]);

  // Live filesystem watcher subscription from Rust `notify` + refresh when window regains focus
  useEffect(() => {
    const unlistenPromise = listen<string>("repo-fs-changed", (event) => {
      if (activeRepoPath && event.payload === activeRepoPath) {
        refreshRepo(activeRepoPath, true);
      }
    });
    const onFocus = () => {
      if (activeRepoPath) {
        refreshRepo(activeRepoPath, true);
      }
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      unlistenPromise.then((unlisten) => unlisten());
    };
  }, [activeRepoPath, refreshRepo]);

  // Helper to run mutating Git actions with busy indicator + refresh (also refreshes on conflict errors)
  const runAction = useCallback(
    async (label: string, fn: () => Promise<unknown>, successToast?: string) => {
      setBusyLabel(label);
      try {
        await fn();
        await refreshRepo(undefined, true);
        if (successToast) showToast(successToast);
        return true;
      } catch (e: unknown) {
        await refreshRepo(undefined, true);
        showToast(String(e), true);
        return false;
      } finally {
        setBusyLabel(null);
      }
    },
    [refreshRepo, showToast]
  );

  const handlePushWithGuard = useCallback(
    (forceWithLease = false) => {
      if (!repo) return;
      if (forceWithLease) {
        setConfirmDialog({
          title: `Force Push '${repo.headBranch || "HEAD"}'?`,
          message:
            "This will run 'git push --force-with-lease', overwriting remote history if no one else pushed newer commits.",
          danger: true,
          confirmLabel: "Force Push",
          onConfirm: () =>
            runAction(
              "Force Push...",
              () => api.pushRepo(repo.path, true),
              "Force push succeeded"
            ),
        });
      } else {
        runAction(
          "Push...",
          () => api.pushRepo(repo.path, false),
          "Push succeeded"
        );
      }
    },
    [repo, runAction]
  );

  // Dialog helpers for opening/initializing local repositories
  const handleOpenFolderDialog = useCallback(async () => {
    const selected = await openDialog({
      directory: true,
      multiple: false,
      title: "Open Local Git Repository",
    });
    if (typeof selected === "string") {
      try {
        const ws = await api.openRepoInTab(selected, workspace?.activeGroupId);
        setWorkspace(ws);
      } catch (e: unknown) {
        showToast(String(e), true);
      }
    }
  }, [workspace?.activeGroupId, showToast]);

  const handleInitRepoDialog = useCallback(async () => {
    const selected = await openDialog({
      directory: true,
      multiple: false,
      title: "Choose a folder to initialize a Git repository (git init)",
    });
    if (typeof selected === "string") {
      try {
        const ws = await api.initNewRepo(selected, workspace?.activeGroupId);
        setWorkspace(ws);
        showToast("New Git repository initialized!");
      } catch (e: unknown) {
        showToast(String(e), true);
      }
    }
  }, [workspace?.activeGroupId, showToast]);

  const promptCreateBranch = useCallback(
    (fromRef?: string) => {
      if (!repo) return;
      setPromptDialog({
        title: fromRef
          ? `Create branch from '${fromRef.slice(0, 18)}'`
          : `Create branch from '${repo.headBranch || "HEAD"}'`,
        placeholder: "e.g. feature/tab-groups",
        submitLabel: "Create & Checkout",
        onConfirm: (branchName) => {
          runAction(
            "Branch...",
            () => api.createBranch(repo.path, branchName, fromRef, true),
            `Created branch '${branchName}'`
          );
        },
      });
    },
    [repo, runAction]
  );

  // Global keyboard shortcuts (⌘K, ⌘F, ⌘Z, Escape)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f" && repo) {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (
        !inInput &&
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "z" &&
        repo
      ) {
        e.preventDefault();
        if (e.shiftKey) {
          if (repo.canRedo) {
            runAction("Redo...", () => api.redoAction(repo.path), "Action redone");
          }
        } else if (repo.canUndo) {
          runAction("Undo...", () => api.undoAction(repo.path), "Action undone");
        }
        return;
      }
      if (e.key === "Escape") {
        if (promptDialog) setPromptDialog(null);
        else if (confirmDialog) setConfirmDialog(null);
        else if (paletteOpen) setPaletteOpen(false);
        else if (githubModalTab) setGithubModalTab(null);
        else if (selectedFile) setSelectedFile(null);
        else if (searchOpen) {
          setSearchOpen(false);
          setSearchQuery("");
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [
    repo,
    promptDialog,
    confirmDialog,
    paletteOpen,
    githubModalTab,
    selectedFile,
    searchOpen,
    runAction,
  ]);

  // Command Palette actions list
  const paletteCommands: PaletteCommand[] = useMemo(() => {
    const cmds: PaletteCommand[] = [
      {
        id: "open-repo",
        category: "Workspace",
        label: "Open Local Git Repository...",
        action: handleOpenFolderDialog,
      },
      {
        id: "clone-gh",
        category: "GitHub",
        label: "Clone Repository from GitHub...",
        action: () => setGithubModalTab("clone"),
      },
      {
        id: "gh-account",
        category: "GitHub",
        label: "Configure GitHub Account",
        action: () => setGithubModalTab("account"),
      },
      {
        id: "check-updates",
        category: "App",
        label: "Check for Git Trident Updates...",
        action: () => handleCheckForUpdates(true),
      },
    ];

    if (workspace) {
      for (const g of workspace.groups) {
        cmds.push({
          id: `grp-${g.id}`,
          category: "Group",
          label: `Switch to Workspace "${g.name}"`,
          action: async () => setWorkspace(await api.selectTabGroup(g.id)),
        });
      }
    }

    if (repo) {
      cmds.push(
        {
          id: "fetch",
          category: "Git",
          label: "Fetch All (--prune)",
          action: () =>
            runAction("Fetch...", () => api.fetchAll(repo.path), "Fetch completed"),
        },
        {
          id: "pull",
          category: "Git",
          label: "Pull (fast-forward)",
          action: () =>
            runAction("Pull...", () => api.pullRepo(repo.path, false), "Pull completed"),
        },
        {
          id: "pull-rebase",
          category: "Git",
          label: "Pull (rebase)",
          action: () =>
            runAction(
              "Pull rebase...",
              () => api.pullRepo(repo.path, true),
              "Pull --rebase completed"
            ),
        },
        {
          id: "push",
          category: "Git",
          label: "Push to origin",
          action: () => handlePushWithGuard(false),
        },
        {
          id: "force-push",
          category: "Git",
          label: "Force Push (--force-with-lease)",
          action: () => handlePushWithGuard(true),
        },
        ...(repo.remotes.length > 0 && repo.tags.length > 0
          ? [
              {
                id: "push-all-tags",
                category: "Git",
                label: `Push All Tags to ${
                  repo.remotes.includes("origin") ? "origin" : repo.remotes[0]
                }`,
                action: () => {
                  const targetRemote = repo.remotes.includes("origin")
                    ? "origin"
                    : repo.remotes[0];
                  runAction(
                    `Pushing all tags to ${targetRemote}...`,
                    () => api.pushAllTags(repo.path, targetRemote),
                    `Pushed all tags to '${targetRemote}'`
                  );
                },
              },
            ]
          : []),
        {
          id: "new-branch",
          category: "Git",
          label: "Create New Branch...",
          action: () => promptCreateBranch(),
        },
        {
          id: "stash",
          category: "Git",
          label: "Stash Local Changes",
          action: () =>
            runAction("Stash...", () => api.stashPush(repo.path), "Changes stashed"),
        },
        {
          id: "terminal",
          category: "Tools",
          label: "Open Terminal in Repository",
          action: () => api.launchTerminal(repo.path),
        },
        {
          id: "search",
          category: "Tools",
          label: "Search Commit Graph",
          shortcut: modKey("F"),
          action: () => setSearchOpen(true),
        }
      );

      if (repo.githubSlug) {
        cmds.push({
          id: "create-pr",
          category: "GitHub",
          label: `Create Pull Request on ${repo.githubSlug}`,
          action: () => setGithubModalTab("pr"),
        });
      }
    }

    return cmds;
  }, [
    workspace,
    repo,
    handleOpenFolderDialog,
    runAction,
    promptCreateBranch,
    handleCheckForUpdates,
    handlePushWithGuard,
  ]);

  if (!workspace) {
    return (
      <div className="h-screen w-screen bg-[#16181d] flex items-center justify-center text-xs text-[#8d96a7]">
        Loading Git Trident...
      </div>
    );
  }

  const activeGroup = workspace.groups.find(
    (g) => g.id === workspace.activeGroupId
  );

  return (
    <div className="h-screen w-screen flex flex-col bg-[#1b1c22] text-[#d8dae2] overflow-hidden">
      {/* 1. Top Workspace Groups & Tabs Bar */}
      <TabGroupsBar
        workspace={workspace}
        githubStatus={githubStatus}
        onSelectGroup={async (gid) =>
          setWorkspace(await api.selectTabGroup(gid))
        }
        onCreateGroup={async (name, color) =>
          setWorkspace(await api.createTabGroup(name, color))
        }
        onUpdateGroup={async (gid, name, color) =>
          setWorkspace(await api.updateTabGroup(gid, name, color))
        }
        onDeleteGroup={async (gid) =>
          setWorkspace(await api.deleteTabGroup(gid))
        }
        onSelectTab={async (tid) => setWorkspace(await api.selectRepoTab(tid))}
        onCloseTab={async (tid) => setWorkspace(await api.closeRepoTab(tid))}
        onMoveTabToGroup={async (tid, gid) =>
          setWorkspace(await api.moveTabToGroup(tid, gid))
        }
        onOpenLocalRepoDialog={handleOpenFolderDialog}
        onOpenGithubModal={(t) => setGithubModalTab(t)}
        onSwitchGithubAccount={async (username) => {
          try {
            const ws = await api.setActiveGithubAccount(username);
            setWorkspace(ws);
            await refreshGithubAuth();
            showToast(`Switched active GitHub account to @${username}`);
          } catch (e: unknown) {
            showToast(String(e), true);
          }
        }}
      />

      {/* 2. Top Action Toolbar */}
      <ActionToolbar
        repo={repo}
        workspace={workspace}
        busyLabel={busyLabel}
        searchOpen={searchOpen}
        onUndo={() =>
          repo &&
          runAction("Undo...", () => api.undoAction(repo.path), "Action undone")
        }
        onRedo={() =>
          repo &&
          runAction("Redo...", () => api.redoAction(repo.path), "Action redone")
        }
        onPull={(rebase) =>
          repo &&
          runAction(
            rebase ? "Pull (rebase)..." : "Pull...",
            () => api.pullRepo(repo.path, rebase),
            "Pull completed"
          )
        }
        onFetchAll={() =>
          repo &&
          runAction("Fetch All...", () => api.fetchAll(repo.path), "Fetch completed")
        }
        onPush={(force) => handlePushWithGuard(!!force)}
        onPushAllTags={() => {
          if (!repo || repo.remotes.length === 0) return;
          const targetRemote = repo.remotes.includes("origin")
            ? "origin"
            : repo.remotes[0];
          runAction(
            `Pushing all tags to ${targetRemote}...`,
            () => api.pushAllTags(repo.path, targetRemote),
            `Pushed all tags to '${targetRemote}'`
          );
        }}
        onPromptCreateBranch={() => promptCreateBranch()}
        onStash={() =>
          repo &&
          runAction(
            "Stash...",
            () => api.stashPush(repo.path),
            "Changes stashed"
          )
        }
        onPopStash={() =>
          repo &&
          runAction(
            "Stash Pop...",
            () => api.stashPop(repo.path, 0),
            "Stash popped"
          )
        }
        onOpenTerminal={() => repo && api.launchTerminal(repo.path)}
        onOpenActionsPalette={() => setPaletteOpen(true)}
        onToggleSearch={() => {
          setSearchOpen((v) => {
            if (v) setSearchQuery("");
            return !v;
          });
        }}
        onCheckoutBranch={(bName) =>
          repo &&
          runAction(
            `Checkout ${bName}...`,
            () => api.checkoutRef(repo.path, bName, false),
            `Switched to branch '${bName}'`
          )
        }
        onOpenRecentRepo={async (p) => {
          try {
            setWorkspace(await api.openRepoInTab(p, workspace.activeGroupId));
          } catch (e: unknown) {
            showToast(String(e), true);
          }
        }}
        onOpenFolderDialog={handleOpenFolderDialog}
      />

      {/* In-App Auto-Update Banner (GitHub Releases) */}
      {updateInfo?.hasUpdate && !updateDismissed && (
        <div className="h-[34px] px-3.5 bg-[#17303b] border-b border-[#25677d] flex items-center justify-between gap-3 text-xs select-none shrink-0">
          <div className="flex items-center gap-2 text-[#d6f5ff] min-w-0">
            <Download className="w-3.5 h-3.5 text-[#3ad3f2] shrink-0" />
            <span className="truncate">
              <strong>Git Trident v{updateInfo.latestVersion}</strong> is available
              <span className="text-[#8fc4d4] ml-1.5">
                (current: v{updateInfo.currentVersion} • {updateInfo.platformLabel}
                {updateInfo.assetSize
                  ? ` • ${(updateInfo.assetSize / (1024 * 1024)).toFixed(1)} MB`
                  : ""}
                )
              </span>
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              disabled={installingUpdate}
              onClick={handleInstallUpdate}
              className="px-2.5 py-0.5 rounded bg-[#285a3b] hover:bg-[#316e48] border border-[#489b67] text-white text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {installingUpdate ? (
                <>
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  <span>Installing...</span>
                </>
              ) : (
                <>
                  <Download className="w-3 h-3" />
                  <span>Install &amp; Restart</span>
                </>
              )}
            </button>
            <button
              onClick={() => openUrl(updateInfo.releaseUrl)}
              className="px-2 py-0.5 rounded bg-[#1d3f4d] hover:bg-[#255061] border border-[#306d82] text-[#c8effc] text-[11px] flex items-center gap-1 cursor-pointer"
            >
              <span>Notes</span>
              <ExternalLink className="w-3 h-3" />
            </button>
            <button
              onClick={() => setUpdateDismissed(true)}
              className="p-0.5 rounded hover:bg-[#244a59] text-[#8fc4d4] hover:text-white cursor-pointer"
              title="Dismiss update notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Active Merge / Rebase / Cherry-pick / Revert Operation Banner */}
      {repo?.stateLabel && (() => {
        const conflictedCount = repo.unstagedFiles.filter(
          (f) => f.status === "U"
        ).length;
        const opWord =
          repo.stateLabel === "MERGING"
            ? "Merge"
            : repo.stateLabel === "REBASING"
            ? "Rebase"
            : repo.stateLabel === "CHERRY-PICKING"
            ? "Cherry-pick"
            : repo.stateLabel === "REVERTING"
            ? "Revert"
            : "Operation";
        return (
          <div className="h-[36px] px-3.5 bg-[#3a2a16] border-b border-[#8a5f26] flex items-center justify-between gap-3 text-xs select-none shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-[#f5b74d] shrink-0" />
              <span className="font-bold text-[#ffe2a8] tracking-wide">
                {repo.stateLabel}
              </span>
              <span className="text-[#e6c896] truncate">
                {conflictedCount > 0
                  ? `${conflictedCount} conflicted file${
                      conflictedCount > 1 ? "s" : ""
                    } remaining — click a conflicted file on the right to resolve`
                  : `All conflicts resolved — ready to continue ${opWord.toLowerCase()}`}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                disabled={!!busyLabel}
                onClick={() =>
                  setConfirmDialog({
                    title: `Abort ${opWord}?`,
                    message: `This will abort the in-progress ${opWord.toLowerCase()} and restore the branch to its previous state.`,
                    danger: true,
                    confirmLabel: `Abort ${opWord}`,
                    onConfirm: () => {
                      setSelectedFile(null);
                      runAction(
                        `Aborting ${opWord}...`,
                        () => api.abortGitOperation(repo.path),
                        `${opWord} aborted`
                      );
                    },
                  })
                }
                className="px-2.5 py-1 rounded bg-[#4e2226] hover:bg-[#662c32] border border-[#a1424b] text-[#ffd9dc] text-[11px] font-semibold cursor-pointer disabled:opacity-40"
              >
                Abort {opWord}
              </button>
              <button
                disabled={!!busyLabel || conflictedCount > 0}
                onClick={() => {
                  setSelectedFile(null);
                  runAction(
                    `Continuing ${opWord}...`,
                    () => api.continueGitOperation(repo.path),
                    `${opWord} completed`
                  );
                }}
                title={
                  conflictedCount > 0
                    ? "Resolve and mark all conflicted files first"
                    : `Continue ${opWord}`
                }
                className={`px-3 py-1 rounded border text-[11px] font-semibold transition-colors ${
                  conflictedCount === 0 && !busyLabel
                    ? "bg-[#285a3b] hover:bg-[#316e48] border-[#489b67] text-white cursor-pointer"
                    : "bg-[#29352c] border-[#3d5444] text-[#7c9484] cursor-not-allowed"
                }`}
              >
                Continue {opWord}
              </button>
            </div>
          </div>
        );
      })()}

      {/* 3. Main 3-Pane Workspace (or Group Empty Welcome State) */}
      {!repo ? (
        <div className="flex-1 flex items-center justify-center p-8 bg-[#15181f]">
          <div className="max-w-xl w-full bg-[#1b1f28] border border-[#2b3242] rounded-2xl p-7 shadow-2xl">
            <div className="flex items-center gap-3 mb-4">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center"
                style={{
                  backgroundColor: `${activeGroup?.color || "#00d8ff"}20`,
                  border: `1px solid ${activeGroup?.color || "#00d8ff"}60`,
                }}
              >
                <Layers
                  className="w-5 h-5"
                  style={{ color: activeGroup?.color || "#00d8ff" }}
                />
              </div>
              <div>
                <h1 className="text-base font-bold text-white">
                  Workspace &ldquo;{activeGroup?.name}&rdquo;
                </h1>
                <p className="text-xs text-[#8d96a7]">
                  Open or clone a Git repository to add it to this tab group.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 mb-6">
              <button
                onClick={handleOpenFolderDialog}
                className="p-3.5 rounded-xl bg-[#222734] hover:bg-[#2a3142] border border-[#323a4e] flex flex-col items-start gap-2 transition-colors cursor-pointer"
              >
                <FolderOpen className="w-5 h-5 text-[#00d8ff]" />
                <div className="text-xs font-bold text-white">
                  Open Repository
                </div>
                <div className="text-[11px] text-[#8d96a7] text-left">
                  Open an existing local repo
                </div>
              </button>

              <button
                onClick={() => setGithubModalTab("clone")}
                className="p-3.5 rounded-xl bg-[#222734] hover:bg-[#2a3142] border border-[#323a4e] flex flex-col items-start gap-2 transition-colors cursor-pointer"
              >
                <GitHubIcon className="w-5 h-5 text-[#d965ff]" />
                <div className="text-xs font-bold text-white">
                  Clone from GitHub
                </div>
                <div className="text-[11px] text-[#8d96a7] text-left">
                  Browse &amp; clone your GitHub repos
                </div>
              </button>

              <button
                onClick={handleInitRepoDialog}
                className="p-3.5 rounded-xl bg-[#222734] hover:bg-[#2a3142] border border-[#323a4e] flex flex-col items-start gap-2 transition-colors cursor-pointer"
              >
                <FolderPlus className="w-5 h-5 text-[#2ecc71]" />
                <div className="text-xs font-bold text-white">
                  Init Repository
                </div>
                <div className="text-[11px] text-[#8d96a7] text-left">
                  Create a new empty Git repo
                </div>
              </button>
            </div>

            {workspace.recentRepos.length > 0 && (
              <div>
                <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider font-bold text-[#7d8697] mb-2">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Recent Repositories</span>
                </div>
                <div className="space-y-1 max-h-44 overflow-y-auto">
                  {workspace.recentRepos.map((p) => (
                    <button
                      key={p}
                      onClick={async () =>
                        setWorkspace(
                          await api.openRepoInTab(p, workspace.activeGroupId)
                        )
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#14171e] hover:bg-[#232937] flex items-center justify-between text-xs cursor-pointer"
                    >
                      <span className="font-semibold text-white">
                        {pathBasename(p)}
                      </span>
                      <span className="text-[11px] text-[#788296] truncate max-w-[320px] font-mono-code">
                        {p}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Left Pane: Local / Remote / PRs / Tags / Stashes (auto-collapses to 38px rail in Diff View) */}
          <LeftSidebar
            repo={repo}
            collapsed={leftCollapsed}
            onToggleCollapse={() => setLeftCollapsed((v) => !v)}
            pullRequests={pullRequests}
            loadingPrs={loadingPrs}
            onCheckoutLocal={(b) =>
              runAction(
                `Checkout ${b}...`,
                () => api.checkoutRef(repo.path, b, false),
                `Switched to branch '${b}'`
              )
            }
            onCheckoutRemote={(rem) =>
              runAction(
                `Checkout ${rem}...`,
                () => api.checkoutRef(repo.path, rem, true),
                `Tracking branch '${rem}'`
              )
            }
            onMergeBranch={(src) =>
              runAction(
                `Merge ${src}...`,
                () => api.mergeBranch(repo.path, src),
                `Merged '${src}' into current branch`
              )
            }
            onRebaseOnto={(onto) =>
              runAction(
                `Rebase onto ${onto}...`,
                () => api.rebaseBranch(repo.path, onto),
                `Rebased onto '${onto}'`
              )
            }
            onRenameBranch={(oldName) =>
              setPromptDialog({
                title: `Rename branch '${oldName}'`,
                placeholder: "New branch name",
                defaultValue: oldName,
                submitLabel: "Rename",
                onConfirm: (newName) =>
                  runAction(
                    "Renaming...",
                    () => api.renameBranch(repo.path, oldName, newName),
                    `Renamed branch to '${newName}'`
                  ),
              })
            }
            onDeleteBranch={(bName) =>
              setConfirmDialog({
                title: `Delete branch '${bName}'?`,
                message: `Local branch '${bName}' will be deleted.`,
                danger: true,
                confirmLabel: "Delete",
                onConfirm: () =>
                  runAction(
                    "Deleting...",
                    () => api.deleteBranch(repo.path, bName, true),
                    `Deleted branch '${bName}'`
                  ),
              })
            }
            onDeleteRemoteBranch={(remoteRef) =>
              setConfirmDialog({
                title: `Delete remote branch '${remoteRef}'?`,
                message: `Branch '${remoteRef}' will be permanently deleted from the remote server. Your local branches will not be removed.`,
                danger: true,
                confirmLabel: "Delete Remote Branch",
                onConfirm: () =>
                  runAction(
                    `Deleting '${remoteRef}'...`,
                    () => api.deleteRemoteBranch(repo.path, remoteRef),
                    `Deleted remote branch '${remoteRef}'`
                  ),
              })
            }
            onCreateBranchFrom={(baseRef) => promptCreateBranch(baseRef)}
            onSelectCommitSha={(sha) => {
              setSelectedFile(null);
              setSelectedNodeId(sha);
            }}
            onPushTag={(tagName, remote) =>
              runAction(
                `Pushing tag '${tagName}' to '${remote}'...`,
                () => api.pushTag(repo.path, tagName, remote),
                `Pushed tag '${tagName}' to '${remote}'`
              )
            }
            onCheckoutTag={(tagName) =>
              runAction(
                `Checkout tag '${tagName}'...`,
                () => api.checkoutRef(repo.path, tagName, false),
                `Detached HEAD at tag '${tagName}'`
              )
            }
            onDeleteTag={(tagName) =>
              runAction(
                "Deleting tag...",
                () => api.deleteTag(repo.path, tagName),
                `Deleted local tag '${tagName}'`
              )
            }
            onDeleteRemoteTag={(tagName, remote) =>
              setConfirmDialog({
                title: `Delete tag '${tagName}' on '${remote}'?`,
                message: `Tag '${tagName}' will be permanently deleted from remote '${remote}'. Your local tag will remain untouched.`,
                danger: true,
                confirmLabel: "Delete Remote Tag",
                onConfirm: () =>
                  runAction(
                    `Deleting tag '${tagName}' on '${remote}'...`,
                    () => api.deleteRemoteTag(repo.path, tagName, remote),
                    `Deleted tag '${tagName}' on '${remote}'`
                  ),
              })
            }
            onPopStash={(idx) =>
              runAction(
                "Stash Pop...",
                () => api.stashPop(repo.path, idx),
                `Popped stash@{${idx}}`
              )
            }
            onApplyStash={(idx) =>
              runAction(
                "Stash Apply...",
                () => api.stashApply(repo.path, idx),
                `Applied stash@{${idx}}`
              )
            }
            onDropStash={(idx) =>
              runAction(
                "Dropping stash...",
                () => api.stashDrop(repo.path, idx),
                `Dropped stash@{${idx}}`
              )
            }
            onOpenCreatePr={() => setGithubModalTab("pr")}
            onRefreshPrs={() => refreshPullRequests(repo.githubSlug)}
          />

          {/* Center Pane: Conflict Resolver OR Diff Viewer OR Multi-Rail Commit Graph */}
          {selectedFile?.isConflict ? (
            <ConflictResolver
              file={conflictFile}
              filePath={selectedFile.path}
              loading={loadingConflict}
              busy={!!busyLabel}
              onClose={() => setSelectedFile(null)}
              onResolveBlock={async (conflictIndex, choice) => {
                setBusyLabel("Resolving conflict...");
                try {
                  const updated = await api.resolveConflictBlock(
                    repo.path,
                    selectedFile.path,
                    conflictIndex,
                    choice
                  );
                  setConflictFile(updated);
                } catch (e: unknown) {
                  showToast(String(e), true);
                } finally {
                  setBusyLabel(null);
                }
              }}
              onUseWholeFile={async (strategy) => {
                const ok = await runAction(
                  strategy === "mark_resolved"
                    ? "Marking resolved..."
                    : `Applying ${strategy}...`,
                  () => api.resolveConflictFile(repo.path, selectedFile.path, strategy),
                  strategy === "mark_resolved"
                    ? `Marked '${pathBasename(selectedFile.path)}' as resolved`
                    : `Resolved '${pathBasename(selectedFile.path)}' using ${strategy}`
                );
                if (ok) setSelectedFile(null);
              }}
              onSaveManualContent={async (content, markResolved) => {
                setBusyLabel("Saving conflict file...");
                try {
                  const updated = await api.saveConflictFileContent(
                    repo.path,
                    selectedFile.path,
                    content,
                    markResolved
                  );
                  setConflictFile(updated);
                  await refreshRepo(undefined, true);
                  if (markResolved) {
                    setSelectedFile(null);
                    showToast(`Saved & marked '${pathBasename(selectedFile.path)}' resolved`);
                  } else {
                    showToast("Draft saved");
                  }
                } catch (e: unknown) {
                  showToast(String(e), true);
                } finally {
                  setBusyLabel(null);
                }
              }}
            />
          ) : selectedFile ? (
            <DiffViewer
              diff={fileDiff}
              target={selectedFile}
              loading={loadingDiff}
              onClose={() => setSelectedFile(null)}
              onApplyHunk={(patch, action) =>
                runAction(
                  `${action} hunk...`,
                  () => api.applyHunkAction(repo.path, patch, action)
                )
              }
              onStageWholeFile={async (p) => {
                const ok = await runAction("Stage...", () =>
                  api.stageFiles(repo.path, [p])
                );
                if (ok) setSelectedFile({ path: p, staged: true });
              }}
              onUnstageWholeFile={async (p) => {
                const ok = await runAction("Unstage...", () =>
                  api.unstageFiles(repo.path, [p])
                );
                if (ok) setSelectedFile({ path: p, staged: false });
              }}
            />
          ) : (
            <CommitGraph
              repo={repo}
              githubStatus={githubStatus}
              selectedId={selectedNodeId}
              searchOpen={searchOpen}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              onCloseSearch={() => {
                setSearchOpen(false);
                setSearchQuery("");
              }}
              onSelectWip={() => setSelectedNodeId("WIP")}
              onSelectCommit={(sha) => setSelectedNodeId(sha)}
              onCreateBranchAt={(sha) => promptCreateBranch(sha)}
              onCheckoutCommit={(sha) =>
                runAction(
                  "Checkout commit...",
                  () => api.checkoutRef(repo.path, sha, false),
                  `Detached HEAD at ${sha.slice(0, 7)}`
                )
              }
              onCherryPick={(sha) =>
                runAction(
                  "Cherry-pick...",
                  () => api.cherryPickCommit(repo.path, sha),
                  `Cherry-picked commit ${sha.slice(0, 7)}`
                )
              }
              onRevertCommit={(sha) =>
                runAction(
                  "Revert...",
                  () => api.revertCommit(repo.path, sha),
                  `Reverted commit ${sha.slice(0, 7)}`
                )
              }
              onResetToCommit={(sha, mode) => {
                if (mode === "hard") {
                  setConfirmDialog({
                    title: "Confirm Hard Reset?",
                    message: `All uncommitted local changes will be permanently discarded and the branch will move to ${sha.slice(
                      0,
                      7
                    )}.`,
                    danger: true,
                    confirmLabel: "Reset Hard",
                    onConfirm: () =>
                      runAction(
                        "Reset Hard...",
                        () => api.resetToCommit(repo.path, sha, "hard"),
                        `Hard reset to ${sha.slice(0, 7)}`
                      ),
                  });
                } else {
                  runAction(
                    `Reset ${mode}...`,
                    () => api.resetToCommit(repo.path, sha, mode),
                    `Reset --${mode} to ${sha.slice(0, 7)}`
                  );
                }
              }}
              onCreateTagAt={(sha) =>
                setPromptDialog({
                  title: `Create tag at ${sha.slice(0, 7)}`,
                  placeholder: "e.g. v0.1.0",
                  submitLabel: "Create Tag",
                  onConfirm: (tagName) =>
                    runAction(
                      "Tag...",
                      () => api.createTag(repo.path, tagName, sha),
                      `Created tag '${tagName}'`
                    ),
                })
              }
              onPushTag={(tagName, remote) =>
                runAction(
                  `Pushing tag '${tagName}' to '${remote}'...`,
                  () => api.pushTag(repo.path, tagName, remote),
                  `Pushed tag '${tagName}' to '${remote}'`
                )
              }
              onToast={(m) => showToast(m)}
            />
          )}

          {/* Right Pane: // WIP Staging & Commit OR Historical Commit Details */}
          <RightPanel
            repo={repo}
            githubStatus={githubStatus}
            mode={selectedNodeId === "WIP" ? "WIP" : "COMMIT"}
            commitDetail={commitDetail}
            selectedFile={selectedFile}
            busy={!!busyLabel}
            onSelectFile={(target) => setSelectedFile(target)}
            onStageFile={(p) =>
              runAction("Stage...", () => api.stageFiles(repo.path, [p]))
            }
            onStageAll={() =>
              runAction("Stage All...", () => api.stageAll(repo.path))
            }
            onUnstageFile={(p) =>
              runAction("Unstage...", () => api.unstageFiles(repo.path, [p]))
            }
            onUnstageAll={() =>
              runAction("Unstage All...", () => api.unstageAll(repo.path))
            }
            onDiscardFile={(file) =>
              setConfirmDialog({
                title:
                  file.status === "?"
                    ? `Permanently delete '${pathBasename(file.path)}'?`
                    : `Discard changes in '${pathBasename(file.path)}'?`,
                message:
                  file.status === "?"
                    ? "This untracked file will be permanently removed from disk."
                    : "Unstaged changes to this file will be lost.",
                danger: true,
                confirmLabel: file.status === "?" ? "Delete File" : "Discard",
                onConfirm: () => {
                  if (selectedFile?.path === file.path && !selectedFile.staged) {
                    setSelectedFile(null);
                  }
                  runAction("Discarding...", () =>
                    api.discardFiles(repo.path, [file.path])
                  );
                },
              })
            }
            onDiscardAll={() =>
              setConfirmDialog({
                title: "Discard all changes?",
                message: `All current working directory changes (${
                  repo.unstagedFiles.length + repo.stagedFiles.length
                } file(s), both staged and unstaged) will be permanently discarded.`,
                danger: true,
                confirmLabel: "Discard All Changes",
                onConfirm: () => {
                  setSelectedFile(null);
                  runAction(
                    "Discarding all...",
                    () => api.discardAllChanges(repo.path),
                    "All changes discarded"
                  );
                },
              })
            }
            onStashFile={(p) =>
              runAction(
                "Stashing file...",
                () => api.stashFile(repo.path, p),
                `Stashed '${pathBasename(p)}'`
              )
            }
            onIgnoreFile={(p) =>
              runAction(
                "Ignoring...",
                () => api.ignoreFile(repo.path, p),
                `Added '${p}' to .gitignore`
              )
            }
            onOpenFileDefault={(p) =>
              api.openFileDefault(repo.path, p).catch((e) => showToast(String(e), true))
            }
            onRevealFileInOs={(p) =>
              api.revealFileInOs(repo.path, p).catch((e) => showToast(String(e), true))
            }
            onResolveConflictFile={async (p, strategy) => {
              const ok = await runAction(
                `Resolving '${pathBasename(p)}'...`,
                () => api.resolveConflictFile(repo.path, p, strategy),
                `Resolved '${pathBasename(p)}' using ${strategy}`
              );
              if (ok && selectedFile?.path === p) {
                setSelectedFile(null);
              }
            }}
            onCommit={async (sum, desc, amend) => {
              setSelectedFile(null);
              const ok = await runAction(
                "Committing...",
                () => api.commitChanges(repo.path, sum, desc, amend),
                amend ? "Commit amended" : "Commit created!"
              );
              return ok;
            }}
            onJumpToCommit={(sha) => {
              setSelectedFile(null);
              setSelectedNodeId(sha);
            }}
            onSwitchToWip={() => {
              setSelectedFile(null);
              setSelectedNodeId("WIP");
            }}
            onToast={(m) => showToast(m)}
          />
        </div>
      )}

      {/* 4. Bottom Status Bar */}
      <footer className="h-[24px] bg-[#1e1f26] border-t border-[#141519] px-3 flex items-center justify-between text-[11px] text-[#8d91a0] select-none shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => repo?.githubSlug && setGithubModalTab("pr")}
            className="flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <GitPullRequest className="w-3.5 h-3.5 text-[#8d91a0]" />
            <span>
              {pullRequests.length === 0
                ? "No Pull Requests"
                : `${pullRequests.length} Pull Request${
                    pullRequests.length > 1 ? "s" : ""
                  }`}
            </span>
          </button>

          {activeGroup && (
            <span className="flex items-center gap-1.5 text-[#b5b9c7] shrink-0">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: activeGroup.color }}
              />
              {activeGroup.name}
            </span>
          )}
          {repo && (
            <span className="font-mono-code truncate text-[#6d7180] text-[10.5px]">
              {repo.path}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {repo && (
            <span className="text-[10.5px] text-[#848897]">
              {repo.commits.length} commits • {repo.localBranches.length} branches
            </span>
          )}
          <span className="text-[10.5px] font-mono-code text-[#848897]">
            0.1.0
          </span>
        </div>
      </footer>

      {/* Modals */}
      {githubModalTab && (
        <GitHubModal
          initialTab={githubModalTab}
          workspace={workspace}
          activeRepo={repo}
          githubStatus={githubStatus}
          onClose={() => setGithubModalTab(null)}
          onWorkspaceUpdated={(ws) => setWorkspace(ws)}
          onRefreshGithubStatus={refreshGithubAuth}
          onPrCreated={() => refreshPullRequests(repo?.githubSlug ?? null)}
          onToast={(m) => showToast(m)}
        />
      )}

      {paletteOpen && (
        <CommandPalette
          commands={paletteCommands}
          onClose={() => setPaletteOpen(false)}
        />
      )}

      {promptDialog && (
        <InlinePromptModal
          dialog={promptDialog}
          onClose={() => setPromptDialog(null)}
        />
      )}

      {confirmDialog && (
        <InlineConfirmModal
          dialog={confirmDialog}
          onClose={() => setConfirmDialog(null)}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-9 right-4 px-3.5 py-2.5 rounded-lg border shadow-2xl flex items-center gap-2 text-xs z-50 max-w-md ${
            toast.isError
              ? "bg-[#2e1620] border-[#ff6b81]/50 text-[#ff9aa9]"
              : "bg-[#182622] border-[#2ecc71]/50 text-[#b8f7d2]"
          }`}
        >
          {toast.isError ? (
            <AlertCircle className="w-4 h-4 text-[#ff6b81] shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-[#2ecc71] shrink-0" />
          )}
          <span className="break-words">{toast.message}</span>
        </div>
      )}
    </div>
  );
};

const InlinePromptModal: React.FC<{
  dialog: PromptDialogState;
  onClose: () => void;
}> = ({ dialog, onClose }) => {
  const [val, setVal] = useState(dialog.defaultValue || "");
  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (!val.trim()) return;
          dialog.onConfirm(val.trim());
          onClose();
        }}
        className="w-full max-w-md bg-[#1b1f28] border border-[#323a4c] rounded-xl shadow-2xl p-4 space-y-3 text-xs"
      >
        <div className="font-bold text-white text-sm">{dialog.title}</div>
        <input
          autoFocus
          value={val}
          onChange={(e) => setVal(e.target.value)}
          placeholder={dialog.placeholder}
          className="w-full px-3 py-2 rounded bg-[#101319] border border-[#2c3344] text-white focus:outline-none focus:border-[#00d8ff]"
        />
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded text-[#9aa3b4] hover:bg-[#262c3a] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-3.5 py-1.5 rounded bg-[#00d8ff] text-[#0d1117] font-bold cursor-pointer"
          >
            {dialog.submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
};

const InlineConfirmModal: React.FC<{
  dialog: ConfirmDialogState;
  onClose: () => void;
}> = ({ dialog, onClose }) => (
  <div
    className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4"
    onClick={onClose}
  >
    <div
      onClick={(e) => e.stopPropagation()}
      className="w-full max-w-md bg-[#1b1f28] border border-[#323a4c] rounded-xl shadow-2xl p-4 space-y-3 text-xs"
    >
      <div className="font-bold text-white text-sm">{dialog.title}</div>
      <p className="text-[#aeb7c7] leading-relaxed">{dialog.message}</p>
      <div className="flex justify-end gap-2 pt-1">
        <button
          onClick={onClose}
          className="px-3 py-1.5 rounded text-[#9aa3b4] hover:bg-[#262c3a] cursor-pointer"
        >
          Cancel
        </button>
        <button
          onClick={() => {
            dialog.onConfirm();
            onClose();
          }}
          className={`px-3.5 py-1.5 rounded font-bold cursor-pointer ${
            dialog.danger
              ? "bg-[#ff5e8e] text-[#14070c]"
              : "bg-[#00d8ff] text-[#0d1117]"
          }`}
        >
          {dialog.confirmLabel}
        </button>
      </div>
    </div>
  </div>
);

export default App;
