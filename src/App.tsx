import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  FolderOpen,
  FolderPlus,
  Layers,
  Clock,
  AlertCircle,
  CheckCircle2,
  GitPullRequest,
} from "lucide-react";
import { GitHubIcon } from "./components/GitHubIcon";
import { api, modKey, pathBasename } from "./api";
import type {
  CommitDetail,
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

  // Load file diff when selectedFile changes
  useEffect(() => {
    if (!repo || !selectedFile) {
      setFileDiff(null);
      return;
    }
    let cancelled = false;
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

  // Helper to run mutating Git actions with busy indicator + refresh
  const runAction = useCallback(
    async (label: string, fn: () => Promise<unknown>, successToast?: string) => {
      setBusyLabel(label);
      try {
        await fn();
        await refreshRepo(undefined, true);
        if (successToast) showToast(successToast);
        return true;
      } catch (e: unknown) {
        showToast(String(e), true);
        return false;
      } finally {
        setBusyLabel(null);
      }
    },
    [refreshRepo, showToast]
  );

  // Dialog helpers for opening/initializing local repositories
  const handleOpenFolderDialog = useCallback(async () => {
    const selected = await openDialog({
      directory: true,
      multiple: false,
      title: "Ouvrir un dépôt Git local",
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
      title: "Choisir un dossier où initialiser un dépôt Git (git init)",
    });
    if (typeof selected === "string") {
      try {
        const ws = await api.initNewRepo(selected, workspace?.activeGroupId);
        setWorkspace(ws);
        showToast("Nouveau dépôt Git initialisé !");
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
          ? `Créer une branche depuis '${fromRef.slice(0, 18)}'`
          : `Créer une branche depuis '${repo.headBranch || "HEAD"}'`,
        placeholder: "Ex: feature/groupes-onglets",
        submitLabel: "Créer & Checkout",
        onConfirm: (branchName) => {
          runAction(
            "Branch...",
            () => api.createBranch(repo.path, branchName, fromRef, true),
            `Branche '${branchName}' créée`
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
            runAction("Redo...", () => api.redoAction(repo.path), "Action rétablie");
          }
        } else if (repo.canUndo) {
          runAction("Undo...", () => api.undoAction(repo.path), "Action annulée");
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
        label: "Ouvrir un dépôt Git local...",
        action: handleOpenFolderDialog,
      },
      {
        id: "clone-gh",
        category: "GitHub",
        label: "Cloner un dépôt depuis GitHub...",
        action: () => setGithubModalTab("clone"),
      },
      {
        id: "gh-account",
        category: "GitHub",
        label: "Configurer le compte GitHub",
        action: () => setGithubModalTab("account"),
      },
    ];

    if (workspace) {
      for (const g of workspace.groups) {
        cmds.push({
          id: `grp-${g.id}`,
          category: "Groupe",
          label: `Basculer vers l'espace "${g.name}"`,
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
            runAction("Fetch...", () => api.fetchAll(repo.path), "Fetch terminé"),
        },
        {
          id: "pull",
          category: "Git",
          label: "Pull (fast-forward)",
          action: () =>
            runAction("Pull...", () => api.pullRepo(repo.path, false), "Pull terminé"),
        },
        {
          id: "pull-rebase",
          category: "Git",
          label: "Pull (rebase)",
          action: () =>
            runAction(
              "Pull rebase...",
              () => api.pullRepo(repo.path, true),
              "Pull --rebase terminé"
            ),
        },
        {
          id: "push",
          category: "Git",
          label: "Push vers origin",
          action: () =>
            runAction("Push...", () => api.pushRepo(repo.path, false), "Push réussi"),
        },
        {
          id: "new-branch",
          category: "Git",
          label: "Créer une nouvelle branche...",
          action: () => promptCreateBranch(),
        },
        {
          id: "stash",
          category: "Git",
          label: "Stash les modifications locales",
          action: () =>
            runAction("Stash...", () => api.stashPush(repo.path), "Modifications mises en Stash"),
        },
        {
          id: "terminal",
          category: "Outils",
          label: "Ouvrir le Terminal dans ce dépôt",
          action: () => api.launchTerminal(repo.path),
        },
        {
          id: "search",
          category: "Outils",
          label: "Rechercher dans le graphe de commits",
          shortcut: modKey("F"),
          action: () => setSearchOpen(true),
        }
      );

      if (repo.githubSlug) {
        cmds.push({
          id: "create-pr",
          category: "GitHub",
          label: `Créer une Pull Request sur ${repo.githubSlug}`,
          action: () => setGithubModalTab("pr"),
        });
      }
    }

    return cmds;
  }, [workspace, repo, handleOpenFolderDialog, runAction, promptCreateBranch]);

  if (!workspace) {
    return (
      <div className="h-screen w-screen bg-[#16181d] flex items-center justify-center text-xs text-[#8d96a7]">
        Chargement de Git Trident...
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
      />

      {/* 2. Top Action Toolbar */}
      <ActionToolbar
        repo={repo}
        workspace={workspace}
        busyLabel={busyLabel}
        searchOpen={searchOpen}
        onUndo={() =>
          repo &&
          runAction("Undo...", () => api.undoAction(repo.path), "Action annulée")
        }
        onRedo={() =>
          repo &&
          runAction("Redo...", () => api.redoAction(repo.path), "Action rétablie")
        }
        onPull={(rebase) =>
          repo &&
          runAction(
            rebase ? "Pull (rebase)..." : "Pull...",
            () => api.pullRepo(repo.path, rebase),
            "Pull terminé"
          )
        }
        onFetchAll={() =>
          repo &&
          runAction("Fetch All...", () => api.fetchAll(repo.path), "Fetch terminé")
        }
        onPush={(force) =>
          repo &&
          runAction(
            "Push...",
            () => api.pushRepo(repo.path, !!force),
            "Push effectué avec succès"
          )
        }
        onPromptCreateBranch={() => promptCreateBranch()}
        onStash={() =>
          repo &&
          runAction(
            "Stash...",
            () => api.stashPush(repo.path),
            "Modifications mises en Stash"
          )
        }
        onPopStash={() =>
          repo &&
          runAction(
            "Stash Pop...",
            () => api.stashPop(repo.path, 0),
            "Stash restauré"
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
            `Sur la branche '${bName}'`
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
                  Espace de travail « {activeGroup?.name} »
                </h1>
                <p className="text-xs text-[#8d96a7]">
                  Ouvre ou clone un dépôt Git pour l'ajouter à ce groupe d'onglets.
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
                  Ouvrir un dépôt
                </div>
                <div className="text-[11px] text-[#8d96a7] text-left">
                  Dépôt Git local (Mac / Windows)
                </div>
              </button>

              <button
                onClick={() => setGithubModalTab("clone")}
                className="p-3.5 rounded-xl bg-[#222734] hover:bg-[#2a3142] border border-[#323a4e] flex flex-col items-start gap-2 transition-colors cursor-pointer"
              >
                <GitHubIcon className="w-5 h-5 text-[#d965ff]" />
                <div className="text-xs font-bold text-white">
                  Cloner GitHub
                </div>
                <div className="text-[11px] text-[#8d96a7] text-left">
                  Parcourir tes repos GitHub
                </div>
              </button>

              <button
                onClick={handleInitRepoDialog}
                className="p-3.5 rounded-xl bg-[#222734] hover:bg-[#2a3142] border border-[#323a4e] flex flex-col items-start gap-2 transition-colors cursor-pointer"
              >
                <FolderPlus className="w-5 h-5 text-[#2ecc71]" />
                <div className="text-xs font-bold text-white">
                  Initialiser Git
                </div>
                <div className="text-[11px] text-[#8d96a7] text-left">
                  Créer un nouveau repo vide
                </div>
              </button>
            </div>

            {workspace.recentRepos.length > 0 && (
              <div>
                <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider font-bold text-[#7d8697] mb-2">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Dépôts récents</span>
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
                `Branche '${b}' active`
              )
            }
            onCheckoutRemote={(rem) =>
              runAction(
                `Checkout ${rem}...`,
                () => api.checkoutRef(repo.path, rem, true),
                `Branche suivie depuis '${rem}'`
              )
            }
            onMergeBranch={(src) =>
              runAction(
                `Merge ${src}...`,
                () => api.mergeBranch(repo.path, src),
                `Merge de '${src}' effectué`
              )
            }
            onRebaseOnto={(onto) =>
              runAction(
                `Rebase sur ${onto}...`,
                () => api.rebaseBranch(repo.path, onto),
                `Rebase sur '${onto}' terminé`
              )
            }
            onRenameBranch={(oldName) =>
              setPromptDialog({
                title: `Renommer la branche '${oldName}'`,
                placeholder: "Nouveau nom de branche",
                defaultValue: oldName,
                submitLabel: "Renommer",
                onConfirm: (newName) =>
                  runAction(
                    "Renommage...",
                    () => api.renameBranch(repo.path, oldName, newName),
                    `Branche renommée en '${newName}'`
                  ),
              })
            }
            onDeleteBranch={(bName) =>
              setConfirmDialog({
                title: `Supprimer la branche '${bName}' ?`,
                message: `La branche locale '${bName}' sera supprimée.`,
                danger: true,
                confirmLabel: "Supprimer",
                onConfirm: () =>
                  runAction(
                    "Suppression...",
                    () => api.deleteBranch(repo.path, bName, true),
                    `Branche '${bName}' supprimée`
                  ),
              })
            }
            onCreateBranchFrom={(baseRef) => promptCreateBranch(baseRef)}
            onSelectCommitSha={(sha) => {
              setSelectedFile(null);
              setSelectedNodeId(sha);
            }}
            onDeleteTag={(tagName) =>
              runAction(
                "Suppression tag...",
                () => api.deleteTag(repo.path, tagName),
                `Tag '${tagName}' supprimé`
              )
            }
            onPopStash={(idx) =>
              runAction(
                "Stash Pop...",
                () => api.stashPop(repo.path, idx),
                `stash@{${idx}} restauré`
              )
            }
            onApplyStash={(idx) =>
              runAction(
                "Stash Apply...",
                () => api.stashApply(repo.path, idx),
                `stash@{${idx}} appliqué`
              )
            }
            onDropStash={(idx) =>
              runAction(
                "Suppression stash...",
                () => api.stashDrop(repo.path, idx),
                `stash@{${idx}} supprimé`
              )
            }
            onOpenCreatePr={() => setGithubModalTab("pr")}
            onRefreshPrs={() => refreshPullRequests(repo.githubSlug)}
          />

          {/* Center Pane: Diff Viewer (when a file is selected) OR Multi-Rail Commit Graph */}
          {selectedFile ? (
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
                  `HEAD détachée sur ${sha.slice(0, 7)}`
                )
              }
              onCherryPick={(sha) =>
                runAction(
                  "Cherry-pick...",
                  () => api.cherryPickCommit(repo.path, sha),
                  `Commit ${sha.slice(0, 7)} appliqué (cherry-pick)`
                )
              }
              onRevertCommit={(sha) =>
                runAction(
                  "Revert...",
                  () => api.revertCommit(repo.path, sha),
                  `Commit ${sha.slice(0, 7)} annulé par revert`
                )
              }
              onResetToCommit={(sha, mode) => {
                if (mode === "hard") {
                  setConfirmDialog({
                    title: "Confirmer Reset Hard ?",
                    message: `Toutes les modifications locales non commitées seront définitivement écrasées et la branche pointera vers ${sha.slice(
                      0,
                      7
                    )}.`,
                    danger: true,
                    confirmLabel: "Reset Hard",
                    onConfirm: () =>
                      runAction(
                        "Reset Hard...",
                        () => api.resetToCommit(repo.path, sha, "hard"),
                        `Reset --hard vers ${sha.slice(0, 7)}`
                      ),
                  });
                } else {
                  runAction(
                    `Reset ${mode}...`,
                    () => api.resetToCommit(repo.path, sha, mode),
                    `Reset --${mode} vers ${sha.slice(0, 7)}`
                  );
                }
              }}
              onCreateTagAt={(sha) =>
                setPromptDialog({
                  title: `Créer un tag sur ${sha.slice(0, 7)}`,
                  placeholder: "Ex: v0.1.0",
                  submitLabel: "Créer le tag",
                  onConfirm: (tagName) =>
                    runAction(
                      "Tag...",
                      () => api.createTag(repo.path, tagName, sha),
                      `Tag '${tagName}' créé`
                    ),
                })
              }
              onToast={(m) => showToast(m)}
            />
          )}

          {/* Right Pane: // WIP Staging & Commit OR Historical Commit Details */}
          <RightPanel
            repo={repo}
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
                    ? `Supprimer définitivement '${pathBasename(file.path)}' ?`
                    : `Annuler les modifications de '${pathBasename(file.path)}' ?`,
                message:
                  file.status === "?"
                    ? "Ce fichier non suivi sera supprimé du disque."
                    : "Les changements non stagés sur ce fichier seront perdus.",
                danger: true,
                confirmLabel: file.status === "?" ? "Delete file" : "Discard",
                onConfirm: () => {
                  if (selectedFile?.path === file.path && !selectedFile.staged) {
                    setSelectedFile(null);
                  }
                  runAction("Discard...", () =>
                    api.discardFiles(repo.path, [file.path])
                  );
                },
              })
            }
            onDiscardAll={() =>
              setConfirmDialog({
                title: "Discard all changes ?",
                message: `Toutes les modifications en cours (${
                  repo.unstagedFiles.length + repo.stagedFiles.length
                } fichier(s), stagés et non stagés) seront supprimées.`,
                danger: true,
                confirmLabel: "Discard All Changes",
                onConfirm: () => {
                  setSelectedFile(null);
                  runAction(
                    "Discard All...",
                    () => api.discardAllChanges(repo.path),
                    "Toutes les modifications ont été annulées"
                  );
                },
              })
            }
            onStashFile={(p) =>
              runAction(
                "Stash file...",
                () => api.stashFile(repo.path, p),
                `Fichier '${pathBasename(p)}' mis en Stash`
              )
            }
            onIgnoreFile={(p) =>
              runAction(
                "Ignore...",
                () => api.ignoreFile(repo.path, p),
                `'${p}' ajouté à .gitignore`
              )
            }
            onOpenFileDefault={(p) =>
              api.openFileDefault(repo.path, p).catch((e) => showToast(String(e), true))
            }
            onRevealFileInOs={(p) =>
              api.revealFileInOs(repo.path, p).catch((e) => showToast(String(e), true))
            }
            onCommit={async (sum, desc, amend) => {
              setSelectedFile(null);
              const ok = await runAction(
                "Commit...",
                () => api.commitChanges(repo.path, sum, desc, amend),
                amend ? "Commit amendé avec succès" : "Commit créé !"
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
            Annuler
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
          Annuler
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
