import React, { useState } from "react";
import {
  GitBranch,
  ChevronRight,
  FolderOpen,
  RefreshCw,
} from "lucide-react";
import {
  UndoIcon,
  RedoIcon,
  PullIcon,
  PushIcon,
  BranchIcon,
  StashIcon,
  PopStashIcon,
  TerminalPromptIcon,
  ActionsSparkleIcon,
  SearchLensIcon,
  SolidCaretDown,
} from "./ToolbarIcons";
import type { RepoSnapshot, WorkspaceState } from "../types";
import { modKey, pathBasename } from "../api";

interface Props {
  repo: RepoSnapshot | null;
  workspace: WorkspaceState;
  busyLabel: string | null;
  searchOpen: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onPull: (rebase: boolean) => void;
  onFetchAll: () => void;
  onPush: (forceWithLease?: boolean) => void;
  onPromptCreateBranch: () => void;
  onStash: () => void;
  onPopStash: () => void;
  onOpenTerminal: () => void;
  onOpenActionsPalette: () => void;
  onToggleSearch: () => void;
  onCheckoutBranch: (branchName: string) => void;
  onOpenRecentRepo: (path: string) => void;
  onOpenFolderDialog: () => void;
}

export const ActionToolbar: React.FC<Props> = ({
  repo,
  workspace,
  busyLabel,
  searchOpen,
  onUndo,
  onRedo,
  onPull,
  onFetchAll,
  onPush,
  onPromptCreateBranch,
  onStash,
  onPopStash,
  onOpenTerminal,
  onOpenActionsPalette,
  onToggleSearch,
  onCheckoutBranch,
  onOpenRecentRepo,
  onOpenFolderDialog,
}) => {
  const [showPullMenu, setShowPullMenu] = useState(false);
  const [showBranchMenu, setShowBranchMenu] = useState(false);
  const [showRepoMenu, setShowRepoMenu] = useState(false);
  const [branchFilter, setBranchFilter] = useState("");

  const closeMenus = () => {
    setShowPullMenu(false);
    setShowBranchMenu(false);
    setShowRepoMenu(false);
  };

  const dirtyCount =
    (repo?.unstagedFiles.length || 0) + (repo?.stagedFiles.length || 0);

  return (
    <div
      className="h-[50px] bg-[#2b2d36] border-b border-[#16171c] flex items-center justify-between px-3 select-none relative z-20"
      onClick={closeMenus}
    >
      {/* Left: repository > branch breadcrumb selectors */}
      <div className="flex items-center gap-1 min-w-[260px]">
        {/* Repository Selector */}
        <div className="relative">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowBranchMenu(false);
              setShowPullMenu(false);
              setShowRepoMenu((v) => !v);
            }}
            className="flex flex-col items-start px-2 py-0.5 rounded hover:bg-[#363945] transition-colors cursor-pointer"
          >
            <span className="text-[10px] text-[#8d91a0] leading-none mb-[2px]">
              repository
            </span>
            <div className="flex items-center gap-1 text-[12.5px] font-bold text-white leading-tight">
              <span className="truncate max-w-[140px]">
                {repo ? repo.name : "Aucun dépôt"}
              </span>
              <SolidCaretDown className="w-2.5 h-2.5 text-[#9da1b0]" />
            </div>
          </button>

          {showRepoMenu && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute top-11 left-0 w-72 bg-[#252730] border border-[#3d404f] rounded shadow-2xl py-1.5 z-50 text-xs"
            >
              <button
                onClick={() => {
                  onOpenFolderDialog();
                  setShowRepoMenu(false);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#323542] flex items-center gap-2 text-[#64b5f6] font-medium cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Ouvrir un dossier local...
              </button>
              {workspace.recentRepos.length > 0 && (
                <>
                  <div className="my-1 border-t border-[#343744]" />
                  <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-[#848897]">
                    Dépôts récents
                  </div>
                  {workspace.recentRepos.map((rPath) => {
                    const base = pathBasename(rPath);
                    return (
                      <button
                        key={rPath}
                        onClick={() => {
                          onOpenRecentRepo(rPath);
                          setShowRepoMenu(false);
                        }}
                        className="w-full px-3 py-1.5 text-left hover:bg-[#323542] flex flex-col cursor-pointer"
                      >
                        <span className="text-white font-medium">{base}</span>
                        <span className="text-[10px] text-[#848897] truncate">
                          {rPath}
                        </span>
                      </button>
                    );
                  })}
                </>
              )}
            </div>
          )}
        </div>

        <ChevronRight className="w-3.5 h-3.5 text-[#666a78] shrink-0" />

        {/* Branch Selector */}
        <div className="relative">
          <button
            disabled={!repo}
            onClick={(e) => {
              e.stopPropagation();
              setShowRepoMenu(false);
              setShowPullMenu(false);
              setShowBranchMenu((v) => !v);
            }}
            className="flex flex-col items-start px-2 py-0.5 rounded hover:bg-[#363945] transition-colors disabled:opacity-40 cursor-pointer"
          >
            <span className="text-[10px] text-[#8d91a0] leading-none mb-[2px]">
              branch
            </span>
            <div className="flex items-center gap-1 text-[12.5px] font-medium text-[#e4e6ee] leading-tight">
              <span className="truncate max-w-[200px]">
                {repo
                  ? repo.headBranch ||
                    (repo.headSha
                      ? `DETACHED (${repo.headSha.slice(0, 7)})`
                      : "main")
                  : "—"}
              </span>
              <SolidCaretDown className="w-2.5 h-2.5 text-[#9da1b0]" />
            </div>
          </button>

          {showBranchMenu && repo && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute top-11 left-0 w-72 bg-[#252730] border border-[#3d404f] rounded shadow-2xl p-2 z-50 text-xs"
            >
              <input
                autoFocus
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
                placeholder="Changer de branche..."
                className="w-full px-2.5 py-1.5 mb-1.5 rounded bg-[#17181d] border border-[#353844] text-white text-xs focus:outline-none focus:border-[#4b83d6]"
              />
              <div className="max-h-60 overflow-y-auto">
                {repo.localBranches
                  .filter((b) =>
                    b.name.toLowerCase().includes(branchFilter.toLowerCase())
                  )
                  .map((b) => (
                    <button
                      key={b.name}
                      onClick={() => {
                        if (!b.isHead) onCheckoutBranch(b.name);
                        setShowBranchMenu(false);
                        setBranchFilter("");
                      }}
                      className={`w-full px-2.5 py-1.5 rounded text-left flex items-center justify-between cursor-pointer ${
                        b.isHead
                          ? "bg-[#2f4738] text-white font-semibold"
                          : "text-[#d4d7e0] hover:bg-[#323542]"
                      }`}
                    >
                      <span className="truncate">{b.name}</span>
                      {(b.ahead > 0 || b.behind > 0) && (
                        <span className="text-[10px] text-[#9599a8] shrink-0 ml-2">
                          {b.ahead > 0 ? `${b.ahead}↑` : ""}{" "}
                          {b.behind > 0 ? `${b.behind}↓` : ""}
                        </span>
                      )}
                    </button>
                  ))}
              </div>
              <div className="mt-1.5 pt-1.5 border-t border-[#343744]">
                <button
                  onClick={() => {
                    setShowBranchMenu(false);
                    onPromptCreateBranch();
                  }}
                  className="w-full px-2.5 py-1.5 rounded text-left text-[#6bd18a] hover:bg-[#323542] font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <GitBranch className="w-3.5 h-3.5" />+ Créer une nouvelle branche
                </button>
              </div>
            </div>
          )}
        </div>

        {repo?.stateLabel && (
          <span className="ml-2 px-2 py-0.5 rounded bg-[#4a361d] border border-[#b57e32] text-[#f0ba65] text-[10px] font-bold tracking-wide">
            {repo.stateLabel}
          </span>
        )}
      </div>

      {/* Center: Crisp Custom Geometric Toolbar Icons */}
      <div className="flex items-center gap-0.5">
        <ToolbarButton
          label="Undo"
          icon={<UndoIcon />}
          disabled={!repo || !repo.canUndo || !!busyLabel}
          onClick={onUndo}
          tooltip={
            repo?.undoLabel ? `Annuler : ${repo.undoLabel}` : "Rien à annuler"
          }
        />
        <ToolbarButton
          label="Redo"
          icon={<RedoIcon />}
          disabled={!repo || !repo.canRedo || !!busyLabel}
          onClick={onRedo}
          tooltip={
            repo?.redoLabel ? `Rétablir : ${repo.redoLabel}` : "Rien à rétablir"
          }
        />

        {/* Pull + solid caret dropdown */}
        <div className="relative flex items-center">
          <ToolbarButton
            label="Pull"
            icon={<PullIcon />}
            disabled={!repo || !!busyLabel}
            onClick={() => onPull(false)}
            badge={repo && repo.behind > 0 ? `${repo.behind}` : undefined}
            tooltip="Pull depuis le remote (fast-forward si possible)"
          />
          <button
            disabled={!repo || !!busyLabel}
            onClick={(e) => {
              e.stopPropagation();
              setShowRepoMenu(false);
              setShowBranchMenu(false);
              setShowPullMenu((v) => !v);
            }}
            className="h-10 px-1.5 rounded hover:bg-[#383b47] text-[#a5a9b8] hover:text-white disabled:opacity-30 cursor-pointer flex items-center"
            title="Options Pull / Fetch"
          >
            <SolidCaretDown className="w-2.5 h-2.5" />
          </button>

          {showPullMenu && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute top-11 left-0 w-52 bg-[#252730] border border-[#3d404f] rounded shadow-2xl py-1 z-50 text-xs"
            >
              <button
                onClick={() => {
                  setShowPullMenu(false);
                  onFetchAll();
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#323542] text-[#d8dae2] cursor-pointer"
              >
                Fetch All (--prune)
              </button>
              <button
                onClick={() => {
                  setShowPullMenu(false);
                  onPull(false);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#323542] text-[#d8dae2] cursor-pointer"
              >
                Pull (fast-forward if possible)
              </button>
              <button
                onClick={() => {
                  setShowPullMenu(false);
                  onPull(true);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#323542] text-[#d8dae2] cursor-pointer"
              >
                Pull (rebase)
              </button>
            </div>
          )}
        </div>

        <ToolbarButton
          label="Push"
          icon={<PushIcon />}
          disabled={!repo || !!busyLabel}
          onClick={() => onPush(false)}
          badge={repo && repo.ahead > 0 ? `${repo.ahead}` : undefined}
          tooltip="Push vers origin"
        />

        <ToolbarButton
          label="Branch"
          icon={<BranchIcon />}
          disabled={!repo || !!busyLabel}
          onClick={onPromptCreateBranch}
          tooltip="Créer une nouvelle branche"
        />

        <ToolbarButton
          label="Stash"
          icon={<StashIcon />}
          disabled={!repo || dirtyCount === 0 || !!busyLabel}
          onClick={onStash}
          tooltip="Stash les modifications locales"
        />

        <ToolbarButton
          label="Pop"
          icon={<PopStashIcon />}
          disabled={!repo || repo.stashes.length === 0 || !!busyLabel}
          onClick={onPopStash}
          tooltip="Pop le dernier Stash"
        />

        <div className="h-8 w-[1px] bg-[#3f4250] mx-1.5" />

        <ToolbarButton
          label="Terminal"
          icon={<TerminalPromptIcon />}
          disabled={!repo}
          onClick={onOpenTerminal}
          tooltip="Ouvrir le terminal système dans ce dépôt"
        />
      </div>

      {/* Right: Busy status + Actions + Search */}
      <div className="flex items-center justify-end gap-0.5 min-w-[200px]">
        {busyLabel && (
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#233754] border border-[#3d6399] text-[#9ec4fa] text-[11px] mr-2">
            <RefreshCw className="w-3 h-3 animate-spin" />
            <span className="truncate max-w-[110px]">{busyLabel}</span>
          </div>
        )}

        <ToolbarButton
          label="Actions"
          icon={<ActionsSparkleIcon />}
          disabled={false}
          onClick={onOpenActionsPalette}
          tooltip={`Palette d'actions rapides (${modKey("K")})`}
        />
        <ToolbarButton
          label="Search"
          icon={<SearchLensIcon />}
          disabled={!repo}
          active={searchOpen}
          onClick={onToggleSearch}
          tooltip={`Rechercher un commit, auteur ou SHA (${modKey("F")})`}
        />
      </div>
    </div>
  );
};

interface BtnProps {
  label: string;
  icon: React.ReactNode;
  disabled?: boolean;
  active?: boolean;
  badge?: string;
  tooltip?: string;
  onClick: () => void;
}

const ToolbarButton: React.FC<BtnProps> = ({
  label,
  icon,
  disabled,
  active,
  badge,
  tooltip,
  onClick,
}) => (
  <button
    disabled={disabled}
    onClick={(e) => {
      e.stopPropagation();
      onClick();
    }}
    title={tooltip || label}
    className={`relative flex flex-col items-center justify-center px-2.5 py-1 rounded transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
      active
        ? "bg-[#3b4254] text-white"
        : "text-[#e1e4ec] hover:bg-[#373a46] hover:text-white"
    }`}
  >
    <span className="text-[10.5px] leading-none mb-[4px] text-[#aeb2c0] font-normal">
      {label}
    </span>
    {icon}
    {badge && (
      <span className="absolute top-0.5 right-0.5 px-1 min-w-[14px] h-[13px] rounded-full bg-[#3f78d8] text-white text-[9px] font-bold flex items-center justify-center">
        {badge}
      </span>
    )}
  </button>
);
