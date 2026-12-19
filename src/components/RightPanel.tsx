import React, { useEffect, useMemo, useState } from "react";
import {
  Plus,
  Minus,
  Trash2,
  Copy,
  GitCommitHorizontal,
  FolderTree,
  AlignLeft,
  Pencil,
  ChevronDown,
  ChevronRight,
  Folder,
  ArrowDownAZ,
  AlertTriangle,
} from "lucide-react";
import { AuthorAvatar } from "./AuthorAvatar";
import type {
  CommitDetail,
  GitHubAuthStatus,
  RepoSnapshot,
  SelectedFileTarget,
  WorkingFile,
} from "../types";
import {
  buildFileTree,
  elideDirPath,
  type FileTreeNode,
} from "../utils/gitUi";

interface Props {
  repo: RepoSnapshot;
  githubStatus?: GitHubAuthStatus;
  mode: "WIP" | "COMMIT";
  commitDetail: CommitDetail | null;
  selectedFile: SelectedFileTarget | null;
  busy: boolean;
  onSelectFile: (target: SelectedFileTarget) => void;
  onStageFile: (path: string) => void;
  onStageAll: () => void;
  onUnstageFile: (path: string) => void;
  onUnstageAll: () => void;
  onDiscardFile: (file: WorkingFile) => void;
  onDiscardAll: () => void;
  onStashFile: (path: string) => void;
  onIgnoreFile: (path: string) => void;
  onOpenFileDefault: (path: string) => void;
  onRevealFileInOs: (path: string) => void;
  onResolveConflictFile: (
    path: string,
    strategy: "ours" | "theirs" | "mark_resolved"
  ) => void;
  onCommit: (
    summary: string,
    description: string,
    amend: boolean
  ) => Promise<boolean>;
  onJumpToCommit: (sha: string) => void;
  onSwitchToWip: () => void;
  onToast: (msg: string) => void;
}

function FileStatusIcon({ status }: { status: string }) {
  switch (status) {
    case "A":
    case "?":
      return <Plus className="w-3.5 h-3.5 text-[#52b870] shrink-0 stroke-[2.5]" />;
    case "D":
      return <Minus className="w-3.5 h-3.5 text-[#e05d67] shrink-0 stroke-[2.5]" />;
    case "R":
      return <Pencil className="w-3 h-3 text-[#6495ed] shrink-0" />;
    case "U":
      return <AlertTriangle className="w-3.5 h-3.5 text-[#f0a846] shrink-0" />;
    default:
      return <Pencil className="w-3 h-3 text-[#e5993b] shrink-0" />;
  }
}

export const RightPanel: React.FC<Props> = ({
  repo,
  githubStatus,
  mode,
  commitDetail,
  selectedFile,
  busy,
  onSelectFile,
  onStageFile,
  onStageAll,
  onUnstageFile,
  onUnstageAll,
  onDiscardFile,
  onDiscardAll,
  onStashFile,
  onIgnoreFile,
  onOpenFileDefault,
  onRevealFileInOs,
  onResolveConflictFile,
  onCommit,
  onJumpToCommit,
  onSwitchToWip,
  onToast,
}) => {
  const [summary, setSummary] = useState("");
  const [description, setDescription] = useState("");
  const [amend, setAmend] = useState(false);
  const [viewMode, setViewMode] = useState<"path" | "tree">("path");
  const [sortAsc, setSortAsc] = useState(true);
  const [unstagedOpen, setUnstagedOpen] = useState(true);
  const [stagedOpen, setStagedOpen] = useState(true);
  const [conflictsOpen, setConflictsOpen] = useState(true);
  const [collapsedDirs, setCollapsedDirs] = useState<Record<string, boolean>>({});
  const [fileCtxMenu, setFileCtxMenu] = useState<{
    x: number;
    y: number;
    file: WorkingFile;
    staged: boolean;
    readonly?: boolean;
  } | null>(null);

  useEffect(() => {
    if (amend && repo.commits.length > 0 && !summary.trim()) {
      const head = repo.commits.find((c) => c.isHead) || repo.commits[0];
      if (head) {
        setSummary(head.summary);
        setDescription(head.body || "");
      }
    }
  }, [amend, repo.commits]);

  const sortFiles = (list: WorkingFile[]) =>
    [...list].sort((a, b) =>
      sortAsc ? a.path.localeCompare(b.path) : b.path.localeCompare(a.path)
    );

  const sortedConflicted = useMemo(
    () => sortFiles(repo.unstagedFiles.filter((f) => f.status === "U")),
    [repo.unstagedFiles, sortAsc]
  );
  const sortedUnstaged = useMemo(
    () => sortFiles(repo.unstagedFiles.filter((f) => f.status !== "U")),
    [repo.unstagedFiles, sortAsc]
  );
  const sortedStaged = useMemo(
    () => sortFiles(repo.stagedFiles),
    [repo.stagedFiles, sortAsc]
  );
  const sortedCommitFiles = useMemo(
    () => (commitDetail ? sortFiles(commitDetail.files) : []),
    [commitDetail, sortAsc]
  );

  const totalDirty = repo.unstagedFiles.length + repo.stagedFiles.length;

  const handleCommitSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!summary.trim()) return;
    if (repo.stagedFiles.length === 0 && !amend) return;
    const ok = await onCommit(summary, description, amend);
    if (ok) {
      setSummary("");
      setDescription("");
      setAmend(false);
    }
  };

  const renderTreeNodes = (
    node: FileTreeNode,
    sectionPrefix: string,
    staged: boolean,
    commitSha?: string,
    depth = 0
  ) => (
    <>
      {Object.entries(node.folders).map(([dirName, child]) => {
        const key = `${sectionPrefix}/${dirName}`;
        const isClosed = !!collapsedDirs[key];
        return (
          <div key={key}>
            <button
              onClick={() =>
                setCollapsedDirs((p) => ({ ...p, [key]: !isClosed }))
              }
              style={{ paddingLeft: `${10 + depth * 12}px` }}
              className="w-full py-[3px] pr-2 flex items-center gap-1.5 text-[11.5px] text-[#9fa3b2] hover:bg-[#2c2e38] cursor-pointer"
            >
              {isClosed ? (
                <ChevronRight className="w-3 h-3 shrink-0" />
              ) : (
                <ChevronDown className="w-3 h-3 shrink-0" />
              )}
              <Folder className="w-3.5 h-3.5 text-[#7f8393] shrink-0" />
              <span className="truncate">{dirName}</span>
            </button>
            {!isClosed &&
              renderTreeNodes(child, key, staged, commitSha, depth + 1)}
          </div>
        );
      })}
      {node.files.map(({ name, file }) => {
        const isActive = commitSha
          ? selectedFile?.commitSha === commitSha &&
            selectedFile?.path === file.path
          : !selectedFile?.commitSha &&
            selectedFile?.staged === staged &&
            selectedFile?.path === file.path;

        return (
          <FileListItem
            key={`${sectionPrefix}:${file.path}`}
            file={file}
            displayName={name}
            displayDir=""
            indentPx={16 + depth * 12}
            active={isActive}
            actionKind={commitSha ? "none" : staged ? "unstage" : "stage"}
            onClick={() =>
              onSelectFile({ path: file.path, staged, commitSha })
            }
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setFileCtxMenu({
                x: Math.min(e.clientX, window.innerWidth - 230),
                y: Math.min(e.clientY, window.innerHeight - 280),
                file,
                staged,
                readonly: !!commitSha,
              });
            }}
            onStage={() => onStageFile(file.path)}
            onUnstage={() => onUnstageFile(file.path)}
          />
        );
      })}
    </>
  );

  // -------------------------------------------------------------------------
  // MODE 1: Historical Commit Inspector (exact match to Screenshot 3!)
  // -------------------------------------------------------------------------
  if (mode === "COMMIT" && commitDetail) {
    const dt = new Date(commitDetail.timestamp * 1000);
    const formattedDate = `${dt.toLocaleDateString("en-US")} @ ${dt.toLocaleTimeString(
      "en-US",
      { hour: "2-digit", minute: "2-digit" }
    )}`;
    const modCount = commitDetail.files.filter((f) => f.status === "M").length;
    const addCount = commitDetail.files.filter(
      (f) => f.status === "A" || f.status === "?"
    ).length;
    const delCount = commitDetail.files.filter((f) => f.status === "D").length;

    return (
      <aside className="w-[356px] shrink-0 bg-[#22232a] border-l border-[#141519] flex flex-col h-full select-none">
        {/* Royal Blue Banner when working tree has uncommitted changes */}
        {totalDirty > 0 && (
          <div className="px-3 py-2 bg-[#2d4c86] border-b border-[#1c2e52] flex items-center justify-between gap-2 text-xs">
            <span className="text-[#eef3ff] font-medium truncate">
              {totalDirty} file change{totalDirty > 1 ? "s" : ""} in working directory
            </span>
            <button
              onClick={onSwitchToWip}
              className="px-2.5 py-1 rounded-[3px] bg-[#243d6e] hover:bg-[#1e335c] border border-[#6a8ed4] text-white text-[11px] font-medium shrink-0 cursor-pointer"
            >
              View Changes
            </button>
          </div>
        )}

        {/* Commit SHA Sub-bar */}
        <div className="px-3 py-2 bg-[#24262f] border-b border-[#31333e] flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5 font-mono-code text-[#c9ccd6]">
            <GitCommitHorizontal className="w-4 h-4 text-[#8c90a0]" />
            <span>
              commit: <strong className="text-white">{commitDetail.shortSha}</strong>
            </span>
          </div>
          <button
            onClick={() => {
              navigator.clipboard.writeText(commitDetail.sha);
              onToast(`Copied SHA: ${commitDetail.shortSha}`);
            }}
            className="px-2 py-0.5 rounded hover:bg-[#333642] text-[#9fa3b2] hover:text-white flex items-center gap-1 text-[11px] cursor-pointer"
            title="Copy full SHA"
          >
            <Copy className="w-3 h-3" />
            <span>Copy</span>
          </button>
        </div>

        {/* Dark Inset Commit Message Box */}
        <div className="p-2.5 border-b border-[#30323d]">
          <div className="p-2.5 rounded-[3px] bg-[#18191f] border border-[#323440] text-[12px] text-[#eceef5] leading-relaxed select-text max-h-32 overflow-y-auto">
            <div className="font-medium">{commitDetail.summary}</div>
            {commitDetail.body && (
              <pre className="mt-1.5 text-[11.5px] text-[#aeb2c0] whitespace-pre-wrap font-sans">
                {commitDetail.body}
              </pre>
            )}
          </div>

          {/* Author Avatar + Date + Parent link */}
          <div className="mt-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <AuthorAvatar
                name={commitDetail.authorName}
                email={commitDetail.authorEmail}
                hash={commitDetail.avatarHash}
                githubStatus={githubStatus}
                className="w-8 h-8 rounded-[4px] border border-[#3a3d4b]"
                textClassName="text-xs font-bold text-[#dce0ec]"
              />
              <div className="min-w-0">
                <div className="text-[12px] font-semibold text-white truncate">
                  {commitDetail.authorName}
                </div>
                <div className="text-[10.5px] text-[#8d91a0] truncate">
                  authored {formattedDate}
                </div>
              </div>
            </div>

            {commitDetail.parents.length > 0 && (
              <div className="text-[11px] text-[#8d91a0] shrink-0 text-right">
                <span>parent: </span>
                {commitDetail.parents.map((p, idx) => (
                  <React.Fragment key={p}>
                    {idx > 0 && ", "}
                    <button
                      onClick={() => onJumpToCommit(p)}
                      className="font-mono-code text-[#d8dae2] hover:text-[#6aa2ff] hover:underline cursor-pointer"
                    >
                      {p.slice(0, 6)}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>

          {/* Summary change counts */}
          <div className="mt-3 pt-2 border-t border-[#2c2e38] flex items-center gap-3 text-[11px] text-[#b5b9c7]">
            {modCount > 0 && (
              <span className="flex items-center gap-1">
                <Pencil className="w-3 h-3 text-[#e5993b]" />
                {modCount} modified
              </span>
            )}
            {addCount > 0 && (
              <span className="flex items-center gap-1">
                <Plus className="w-3.5 h-3.5 text-[#52b870]" />
                {addCount} added
              </span>
            )}
            {delCount > 0 && (
              <span className="flex items-center gap-1">
                <Minus className="w-3.5 h-3.5 text-[#e05d67]" />
                {delCount} deleted
              </span>
            )}
          </div>
        </div>

        {/* Path | Tree Toggle Bar */}
        <PathTreeToolbar
          viewMode={viewMode}
          onChangeView={setViewMode}
          onToggleSort={() => setSortAsc((v) => !v)}
        />

        {/* Commit Files List */}
        <div
          className="flex-1 overflow-y-auto py-1"
          onClick={() => setFileCtxMenu(null)}
        >
          {viewMode === "tree"
            ? renderTreeNodes(
                buildFileTree(sortedCommitFiles),
                `c:${commitDetail.sha}`,
                false,
                commitDetail.sha
              )
            : sortedCommitFiles.map((file) => {
                const parts = file.path.split("/");
                const name = parts[parts.length - 1];
                const dir = elideDirPath(parts.slice(0, -1).join("/"));
                const active =
                  selectedFile?.commitSha === commitDetail.sha &&
                  selectedFile?.path === file.path;
                return (
                  <FileListItem
                    key={file.path}
                    file={file}
                    displayName={name}
                    displayDir={dir}
                    active={active}
                    actionKind="none"
                    onClick={() =>
                      onSelectFile({
                        path: file.path,
                        staged: false,
                        commitSha: commitDetail.sha,
                      })
                    }
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setFileCtxMenu({
                        x: Math.min(e.clientX, window.innerWidth - 230),
                        y: Math.min(e.clientY, window.innerHeight - 280),
                        file,
                        staged: false,
                        readonly: true,
                      });
                    }}
                  />
                );
              })}
        </div>

        {fileCtxMenu && (
          <FileContextMenuPopup
            menu={fileCtxMenu}
            onClose={() => setFileCtxMenu(null)}
            onStageFile={onStageFile}
            onUnstageFile={onUnstageFile}
            onIgnoreFile={onIgnoreFile}
            onStashFile={onStashFile}
            onOpenFileDefault={onOpenFileDefault}
            onRevealFileInOs={onRevealFileInOs}
            onDiscardFile={onDiscardFile}
            onToast={onToast}
          />
        )}
      </aside>
    );
  }

  // -------------------------------------------------------------------------
  // MODE 2: // WIP Staging & Commit Panel (exact match to Screenshots 1 & 2!)
  // -------------------------------------------------------------------------
  const canCommit =
    !busy && !!summary.trim() && (repo.stagedFiles.length > 0 || amend);

  return (
    <aside
      className="w-[356px] shrink-0 bg-[#22232a] border-l border-[#141519] flex flex-col h-full select-none"
      onClick={() => setFileCtxMenu(null)}
    >
      {/* Top WIP Status Header with Crimson Discard-All Trash Button on the far left */}
      <div className="h-[36px] px-2.5 bg-[#24262f] border-b border-[#31333e] flex items-center justify-between gap-2 text-xs shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            disabled={busy || totalDirty === 0}
            onClick={onDiscardAll}
            title="Discard all changes"
            className="w-[22px] h-[22px] rounded-[3px] bg-[#462126] hover:bg-[#5f2b32] border border-[#963d47] text-[#f4ccd0] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <span className="text-[#d8dae2] font-medium shrink-0">
            {totalDirty} file change{totalDirty > 1 ? "s" : ""} on
          </span>
          <span className="px-1.5 py-0.5 rounded-[3px] bg-[#1e4049] border border-[#2d7e8d] text-[#a5eef9] text-[11px] font-medium truncate">
            {repo.headBranch || "HEAD"}
          </span>
        </div>
      </div>

      {/* Path | Tree Segmented Bar */}
      <PathTreeToolbar
        viewMode={viewMode}
        onChangeView={setViewMode}
        onToggleSort={() => setSortAsc((v) => !v)}
      />

      {/* Conflicted Files Pane (shown prominently during Merge / Rebase / Cherry-pick conflicts) */}
      {sortedConflicted.length > 0 && (
        <div className="max-h-[38%] min-h-[96px] flex flex-col border-b border-[#5e4422] bg-[#251f19]">
          <div className="px-2.5 py-1.5 flex items-center justify-between text-xs shrink-0">
            <button
              onClick={() => setConflictsOpen((v) => !v)}
              className="flex items-center gap-1.5 text-[#f7c574] font-semibold cursor-pointer"
            >
              {conflictsOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-[#d49b4b]" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-[#d49b4b]" />
              )}
              <AlertTriangle className="w-3.5 h-3.5 text-[#f0a846]" />
              <span>Conflicted Files ({sortedConflicted.length})</span>
            </button>
          </div>

          {conflictsOpen && (
            <div className="flex-1 overflow-y-auto pb-1">
              {sortedConflicted.map((file) => {
                const parts = file.path.split("/");
                const name = parts[parts.length - 1];
                const dir = elideDirPath(parts.slice(0, -1).join("/"));
                const active =
                  !selectedFile?.commitSha &&
                  !!selectedFile?.isConflict &&
                  selectedFile?.path === file.path;
                return (
                  <div
                    key={`c:${file.path}`}
                    onClick={() =>
                      onSelectFile({
                        path: file.path,
                        staged: false,
                        isConflict: true,
                      })
                    }
                    className={`group px-2.5 py-[4px] flex items-center justify-between gap-1.5 text-[11.5px] cursor-pointer transition-colors ${
                      active
                        ? "bg-[#4a351e] text-white"
                        : "text-[#f2dec0] hover:bg-[#33271c]"
                    }`}
                    title={`${file.path}\nClick to open visual Conflict Resolver`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <AlertTriangle className="w-3.5 h-3.5 text-[#f0a846] shrink-0" />
                      <div className="min-w-0 truncate">
                        {dir && (
                          <span className="text-[#a89476]">{dir}</span>
                        )}
                        <span className="font-medium text-white">{name}</span>
                      </div>
                    </div>

                    <div className="hidden group-hover:flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={(e) => {
                          e.stopPropagation();
                          onResolveConflictFile(file.path, "ours");
                        }}
                        className="px-1.5 py-[1px] rounded-[3px] bg-[#1a3945] hover:bg-[#224b5a] border border-[#2f7b92] text-[#a5eef9] text-[10px] font-medium cursor-pointer"
                        title="Keep Current (Ours)"
                      >
                        Ours
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={(e) => {
                          e.stopPropagation();
                          onResolveConflictFile(file.path, "theirs");
                        }}
                        className="px-1.5 py-[1px] rounded-[3px] bg-[#362146] hover:bg-[#482c5e] border border-[#7c46a8] text-[#e6c4ff] text-[10px] font-medium cursor-pointer"
                        title="Keep Incoming (Theirs)"
                      >
                        Theirs
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Unstaged Files Pane */}
      <div className="flex-1 min-h-0 flex flex-col border-b border-[#31333e]">
        <div className="px-2.5 py-1.5 flex items-center justify-between text-xs shrink-0">
          <button
            onClick={() => setUnstagedOpen((v) => !v)}
            className="flex items-center gap-1 text-[#d4d6df] font-medium cursor-pointer"
          >
            {unstagedOpen ? (
              <ChevronDown className="w-3.5 h-3.5 text-[#8c90a0]" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-[#8c90a0]" />
            )}
            <span>Unstaged Files ({sortedUnstaged.length})</span>
          </button>

          {sortedUnstaged.length > 0 && (
            <button
              disabled={busy}
              onClick={onStageAll}
              className="px-2.5 py-[3px] rounded-[3px] bg-[#243d2d] hover:bg-[#2d503a] border border-[#428458] text-[#daf5e1] text-[11px] font-medium cursor-pointer"
            >
              Stage All Changes
            </button>
          )}
        </div>

        {unstagedOpen && (
          <div className="flex-1 overflow-y-auto pb-1">
            {sortedUnstaged.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[11px] text-[#6d7180] italic px-4 text-center">
                No unstaged files
              </div>
            ) : viewMode === "tree" ? (
              renderTreeNodes(buildFileTree(sortedUnstaged), "u", false)
            ) : (
              sortedUnstaged.map((file) => {
                const parts = file.path.split("/");
                const name = parts[parts.length - 1];
                const dir = elideDirPath(parts.slice(0, -1).join("/"));
                const active =
                  !selectedFile?.commitSha &&
                  selectedFile?.staged === false &&
                  selectedFile?.path === file.path;
                return (
                  <FileListItem
                    key={`u:${file.path}`}
                    file={file}
                    displayName={name}
                    displayDir={dir}
                    active={active}
                    actionKind="stage"
                    onClick={() =>
                      onSelectFile({ path: file.path, staged: false })
                    }
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setFileCtxMenu({
                        x: Math.min(e.clientX, window.innerWidth - 230),
                        y: Math.min(e.clientY, window.innerHeight - 280),
                        file,
                        staged: false,
                      });
                    }}
                    onStage={() => onStageFile(file.path)}
                  />
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Staged Files Pane */}
      <div className="flex-1 min-h-0 flex flex-col border-b border-[#31333e]">
        <div className="px-2.5 py-1.5 flex items-center justify-between text-xs shrink-0">
          <button
            onClick={() => setStagedOpen((v) => !v)}
            className="flex items-center gap-1 text-[#d4d6df] font-medium cursor-pointer"
          >
            {stagedOpen ? (
              <ChevronDown className="w-3.5 h-3.5 text-[#8c90a0]" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-[#8c90a0]" />
            )}
            <span>Staged Files ({repo.stagedFiles.length})</span>
          </button>

          {repo.stagedFiles.length > 0 && (
            <button
              disabled={busy}
              onClick={onUnstageAll}
              className="px-2.5 py-[3px] rounded-[3px] bg-[#4c2227] hover:bg-[#612b32] border border-[#9a3f4a] text-[#fad8db] text-[11px] font-medium cursor-pointer"
            >
              Unstage All Changes
            </button>
          )}
        </div>

        {stagedOpen && (
          <div className="flex-1 overflow-y-auto pb-1">
            {sortedStaged.length === 0 ? (
              <div className="h-full flex items-center justify-center text-[11px] text-[#6d7180] italic px-4 text-center">
                No staged files
              </div>
            ) : viewMode === "tree" ? (
              renderTreeNodes(buildFileTree(sortedStaged), "s", true)
            ) : (
              sortedStaged.map((file) => {
                const parts = file.path.split("/");
                const name = parts[parts.length - 1];
                const dir = elideDirPath(parts.slice(0, -1).join("/"));
                const active =
                  !selectedFile?.commitSha &&
                  selectedFile?.staged === true &&
                  selectedFile?.path === file.path;
                return (
                  <FileListItem
                    key={`s:${file.path}`}
                    file={file}
                    displayName={name}
                    displayDir={dir}
                    active={active}
                    actionKind="unstage"
                    onClick={() =>
                      onSelectFile({ path: file.path, staged: true })
                    }
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setFileCtxMenu({
                        x: Math.min(e.clientX, window.innerWidth - 230),
                        y: Math.min(e.clientY, window.innerHeight - 280),
                        file,
                        staged: true,
                      });
                    }}
                    onUnstage={() => onUnstageFile(file.path)}
                  />
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Right-Click Context Menu for Staging Files */}
      {fileCtxMenu && (
        <FileContextMenuPopup
          menu={fileCtxMenu}
          onClose={() => setFileCtxMenu(null)}
          onStageFile={onStageFile}
          onUnstageFile={onUnstageFile}
          onIgnoreFile={onIgnoreFile}
          onStashFile={onStashFile}
          onOpenFileDefault={onOpenFileDefault}
          onRevealFileInOs={onRevealFileInOs}
          onDiscardFile={onDiscardFile}
          onToast={onToast}
        />
      )}

      {/* Bottom Commit Box */}
      <form
        onSubmit={handleCommitSubmit}
        className="p-2.5 bg-[#202128] space-y-2 shrink-0"
      >
        <div className="flex items-center justify-between border-b border-[#31333e] pb-1.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-white border-b-2 border-[#d8dae2] -mb-[7px] pb-1.5 px-1">
            <GitCommitHorizontal className="w-3.5 h-3.5" />
            <span>Commit</span>
          </div>
          <label className="flex items-center gap-1.5 text-[11px] text-[#aeb2c0] cursor-pointer">
            <input
              type="checkbox"
              checked={amend}
              onChange={(e) => setAmend(e.target.checked)}
              className="accent-[#4f7df3] rounded-[2px] cursor-pointer"
            />
            <span>Amend previous commit</span>
          </label>
        </div>

        {/* Unified Inset Commit Summary + Description Card */}
        <div className="rounded-[3px] bg-[#18191e] border border-[#363945] focus-within:border-[#4f7df3] overflow-hidden">
          <div className="relative flex items-center border-b border-[#282a34]">
            <input
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  handleCommitSubmit();
                }
              }}
              placeholder="Commit summary"
              className="w-full px-2.5 py-2 pr-9 bg-transparent text-[12.5px] text-white placeholder-[#7d8191] focus:outline-none"
            />
            <span
              className={`absolute right-2.5 text-[11px] font-mono-code ${
                summary.length > 72
                  ? "text-[#e05d67]"
                  : summary.length > 50
                  ? "text-[#e5993b]"
                  : "text-[#6e7282]"
              }`}
            >
              {72 - summary.length}
            </span>
          </div>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                handleCommitSubmit();
              }
            }}
            placeholder="Description"
            className="w-full px-2.5 py-2 bg-transparent text-[11.5px] text-[#d8dae2] placeholder-[#686c7b] focus:outline-none resize-none"
          />
        </div>

        {/* Full-Width Matte Green Commit Button */}
        <button
          type="submit"
          disabled={!canCommit}
          className={`w-full h-[34px] rounded-[3px] border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
            canCommit
              ? "bg-[#285a3b] hover:bg-[#316e48] border-[#489b67] text-[#ebfff1] cursor-pointer"
              : "bg-[#233229] border-[#354c3e] text-[#7c9485] cursor-not-allowed"
          }`}
        >
          <GitCommitHorizontal className="w-4 h-4" />
          {!summary.trim()
            ? "Type a Message to Commit"
            : amend
            ? "Amend previous commit"
            : `Commit changes to ${repo.stagedFiles.length} file${
                repo.stagedFiles.length > 1 ? "s" : ""
              }`}
        </button>
      </form>
    </aside>
  );
};

const PathTreeToolbar: React.FC<{
  viewMode: "path" | "tree";
  onChangeView: (m: "path" | "tree") => void;
  onToggleSort: () => void;
}> = ({ viewMode, onChangeView, onToggleSort }) => (
  <div className="px-2.5 py-1.5 border-b border-[#2e303b] flex items-center justify-between bg-[#212229] shrink-0">
    <button
      onClick={onToggleSort}
      className="p-1 rounded hover:bg-[#2e303a] text-[#8f93a3] hover:text-white cursor-pointer"
      title="Toggle alphabetical sort"
    >
      <ArrowDownAZ className="w-3.5 h-3.5" />
    </button>

    <div className="inline-flex rounded-[3px] border border-[#3a3d4b] overflow-hidden text-[11px]">
      <button
        onClick={() => onChangeView("path")}
        className={`px-2.5 py-[2px] flex items-center gap-1 cursor-pointer transition-colors ${
          viewMode === "path"
            ? "bg-[#2b426d] text-white font-medium"
            : "bg-[#1c1d23] text-[#969aa9] hover:text-white"
        }`}
      >
        <AlignLeft className="w-3 h-3" />
        <span>Path</span>
      </button>
      <button
        onClick={() => onChangeView("tree")}
        className={`px-2.5 py-[2px] flex items-center gap-1 border-l border-[#3a3d4b] cursor-pointer transition-colors ${
          viewMode === "tree"
            ? "bg-[#2b426d] text-white font-medium"
            : "bg-[#1c1d23] text-[#969aa9] hover:text-white"
        }`}
      >
        <FolderTree className="w-3 h-3" />
        <span>Tree</span>
      </button>
    </div>

    <div className="w-5" />
  </div>
);

const FileListItem: React.FC<{
  file: WorkingFile;
  displayName: string;
  displayDir: string;
  indentPx?: number;
  active: boolean;
  actionKind: "stage" | "unstage" | "none";
  onClick: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  onStage?: () => void;
  onUnstage?: () => void;
}> = ({
  file,
  displayName,
  displayDir,
  indentPx = 10,
  active,
  actionKind,
  onClick,
  onContextMenu,
  onStage,
  onUnstage,
}) => (
  <div
    onClick={onClick}
    onContextMenu={onContextMenu}
    style={{ paddingLeft: `${indentPx}px` }}
    className={`group pr-2 py-[4px] flex items-center justify-between gap-1.5 text-[11.5px] cursor-pointer transition-colors ${
      active
        ? "bg-[#2a416b] text-white"
        : "text-[#cfd2dc] hover:bg-[#2a2c36]"
    }`}
    title={file.path}
  >
    <div className="flex items-center gap-1.5 min-w-0 flex-1">
      <FileStatusIcon status={file.status} />
      <div className="min-w-0 truncate">
        {displayDir && (
          <span className={active ? "text-[#a9c1ef]" : "text-[#7c8090]"}>
            {displayDir}
          </span>
        )}
        <span className="font-medium text-[#ebedf4]">{displayName}</span>
      </div>
    </div>

    {actionKind !== "none" && (
      <div className="hidden group-hover:flex items-center gap-1 shrink-0">
        {actionKind === "stage" && onStage && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onStage();
            }}
            className="px-1.5 py-[1px] rounded-[3px] bg-[#243d2d] hover:bg-[#31583f] border border-[#428458] text-[#d6f5df] text-[10px] font-medium cursor-pointer"
          >
            Stage File
          </button>
        )}
        {actionKind === "unstage" && onUnstage && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onUnstage();
            }}
            className="px-1.5 py-[1px] rounded-[3px] bg-[#4c2227] hover:bg-[#662c33] border border-[#9a3f4a] text-[#fad8db] text-[10px] font-medium cursor-pointer"
          >
            Unstage File
          </button>
        )}
      </div>
    )}
  </div>
);

const FileContextMenuPopup: React.FC<{
  menu: {
    x: number;
    y: number;
    file: WorkingFile;
    staged: boolean;
    readonly?: boolean;
  };
  onClose: () => void;
  onStageFile: (path: string) => void;
  onUnstageFile: (path: string) => void;
  onIgnoreFile: (path: string) => void;
  onStashFile: (path: string) => void;
  onOpenFileDefault: (path: string) => void;
  onRevealFileInOs: (path: string) => void;
  onDiscardFile: (file: WorkingFile) => void;
  onToast: (msg: string) => void;
}> = ({
  menu,
  onClose,
  onStageFile,
  onUnstageFile,
  onIgnoreFile,
  onStashFile,
  onOpenFileDefault,
  onRevealFileInOs,
  onDiscardFile,
  onToast,
}) => (
  <div
    style={{ top: menu.y, left: menu.x }}
    onClick={(e) => e.stopPropagation()}
    className="fixed bg-[#22242d] border border-[#3e4252] rounded-md shadow-2xl py-1.5 w-56 z-50 text-[12px]"
  >
    {!menu.readonly && (
      <>
        <CtxMenuRow
          label={menu.staged ? "Unstage" : "Stage"}
          onClick={() => {
            if (menu.staged) onUnstageFile(menu.file.path);
            else onStageFile(menu.file.path);
            onClose();
          }}
        />
        <CtxMenuRow
          label="Ignore (add to .gitignore)"
          onClick={() => {
            onIgnoreFile(menu.file.path);
            onClose();
          }}
        />
        <CtxMenuRow
          label="Stash file"
          onClick={() => {
            onStashFile(menu.file.path);
            onClose();
          }}
        />
        <div className="my-1 border-t border-[#343746]" />
      </>
    )}

    <CtxMenuRow
      label="Open file in default program"
      onClick={() => {
        onOpenFileDefault(menu.file.path);
        onClose();
      }}
    />
    <CtxMenuRow
      label={
        navigator.userAgent.toLowerCase().includes("win")
          ? "Show in Explorer"
          : "Show in Finder"
      }
      onClick={() => {
        onRevealFileInOs(menu.file.path);
        onClose();
      }}
    />

    <div className="my-1 border-t border-[#343746]" />

    <CtxMenuRow
      label="Copy file path"
      onClick={() => {
        navigator.clipboard.writeText(menu.file.path);
        onToast(`Copied path: ${menu.file.path}`);
        onClose();
      }}
    />

    {!menu.readonly && !menu.staged && (
      <>
        <div className="my-1 border-t border-[#343746]" />
        <CtxMenuRow
          danger
          label={menu.file.status === "?" ? "Delete file" : "Discard changes"}
          onClick={() => {
            onDiscardFile(menu.file);
            onClose();
          }}
        />
      </>
    )}
  </div>
);

const CtxMenuRow: React.FC<{
  label: string;
  danger?: boolean;
  onClick: () => void;
}> = ({ label, danger, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`w-full px-3.5 py-1.5 text-left transition-colors cursor-pointer ${
      danger
        ? "text-[#f27e86] hover:bg-[#4b2328]"
        : "text-[#e1e3eb] hover:bg-[#323644]"
    }`}
  >
    {label}
  </button>
);
