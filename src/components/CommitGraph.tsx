import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Tag,
  Search,
  X,
  Copy,
  Pencil,
  Monitor,
  Check,
  GitBranch,
} from "lucide-react";
import { GitHubIcon } from "./GitHubIcon";
import type { CommitNode, GraphRefBadge, RepoSnapshot, RowSegment } from "../types";

const ROW_HEIGHT = 28;
const LANE_WIDTH = 22;
const GRAPH_PAD_LEFT = 18;
const BRANCH_COL_WIDTH = 152;

function laneX(lane: number): number {
  return GRAPH_PAD_LEFT + lane * LANE_WIDTH;
}

function authorInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

interface Props {
  repo: RepoSnapshot;
  selectedId: string; // "WIP" or commit SHA
  searchOpen: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onCloseSearch: () => void;
  onSelectWip: () => void;
  onSelectCommit: (sha: string) => void;
  onCreateBranchAt: (sha: string) => void;
  onCheckoutCommit: (sha: string) => void;
  onCherryPick: (sha: string) => void;
  onRevertCommit: (sha: string) => void;
  onResetToCommit: (sha: string, mode: "soft" | "mixed" | "hard") => void;
  onCreateTagAt: (sha: string) => void;
  onToast: (msg: string) => void;
}

export const CommitGraph: React.FC<Props> = ({
  repo,
  selectedId,
  searchOpen,
  searchQuery,
  onSearchChange,
  onCloseSearch,
  onSelectWip,
  onSelectCommit,
  onCreateBranchAt,
  onCheckoutCommit,
  onCherryPick,
  onRevertCommit,
  onResetToCommit,
  onCreateTagAt,
  onToast,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(800);
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    commit: CommitNode;
  } | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const obs = new ResizeObserver(() => {
      setViewportHeight(el.clientHeight || 800);
    });
    obs.observe(el);
    setViewportHeight(el.clientHeight || 800);
    return () => obs.disconnect();
  }, []);

  const totalDirtyFiles =
    repo.unstagedFiles.length + repo.stagedFiles.length;
  const hasWip = totalDirtyFiles > 0;

  const q = searchQuery.trim().toLowerCase();

  const visibleCommits = useMemo(() => {
    if (!q) return repo.commits;
    return repo.commits.filter(
      (c) =>
        c.summary.toLowerCase().includes(q) ||
        c.authorName.toLowerCase().includes(q) ||
        c.sha.toLowerCase().startsWith(q) ||
        c.shortSha.toLowerCase().includes(q) ||
        c.refs.some((r) => r.name.toLowerCase().includes(q))
    );
  }, [repo.commits, q]);

  const isFiltered = q.length > 0;
  const graphColWidth = Math.max(
    118,
    Math.min(260, GRAPH_PAD_LEFT * 2 + Math.max(2, repo.maxLanes + 1) * LANE_WIDTH)
  );

  // Virtualization window
  const totalCommitRows = visibleCommits.length;
  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - 14);
  const endIdx = Math.min(
    totalCommitRows,
    Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + 18
  );
  const slice = visibleCommits.slice(startIdx, endIdx);

  const headCommit = useMemo(
    () => repo.commits.find((c) => c.isHead) || repo.commits[0],
    [repo.commits]
  );
  const wipLane = headCommit ? headCommit.lane : 0;
  const wipColor = headCommit ? headCommit.color : "#15a0bf";

  return (
    <div
      className="flex-1 flex flex-col bg-[#1b1c22] min-w-0 h-full relative select-none"
      onClick={() => setCtxMenu(null)}
    >
      {/* Floating Search Bar */}
      {searchOpen && (
        <div className="px-3 py-1.5 bg-[#22232b] border-b border-[#323440] flex items-center gap-2">
          <Search className="w-3.5 h-3.5 text-[#5b8ef7]" />
          <input
            autoFocus
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Rechercher un commit, branche, auteur ou SHA..."
            className="flex-1 bg-transparent text-xs text-white placeholder-[#747888] focus:outline-none"
          />
          {q && (
            <span className="text-[11px] text-[#8d91a0]">
              {visibleCommits.length} résultat(s)
            </span>
          )}
          <button
            onClick={onCloseSearch}
            className="p-1 rounded hover:bg-[#313440] text-[#8d91a0] hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3-Column Header: BRANCH / TAG | GRAPH | COMMIT MESSAGE */}
      <div className="h-[24px] bg-[#1e1f26] border-b border-[#2c2e38] flex items-center text-[10px] uppercase tracking-wider font-semibold text-[#7b7f8f] shrink-0">
        <div
          style={{ width: `${BRANCH_COL_WIDTH}px` }}
          className="shrink-0 px-2.5 truncate"
        >
          BRANCH / TAG
        </div>
        <div
          style={{ width: `${graphColWidth}px` }}
          className="shrink-0 px-2"
        >
          GRAPH
        </div>
        <div className="flex-1 min-w-0 px-2.5">COMMIT MESSAGE</div>
      </div>

      {/* Empty Unborn Repo Notice */}
      {repo.commits.length === 0 && !hasWip && (
        <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-[#858999]">
          <GitBranch className="w-9 h-9 text-[#29b6c7] mb-3 opacity-75" />
          <div className="text-sm font-semibold text-white mb-1">
            Dépôt initialisé sans aucun commit
          </div>
          <div className="text-xs max-w-sm">
            Ajoute ou modifie des fichiers dans{" "}
            <span className="text-[#d4d6df] font-mono-code">{repo.path}</span>{" "}
            pour faire apparaître <span className="text-[#29b6c7]">// WIP</span>.
          </div>
        </div>
      )}

      {/* Virtualized Scroll List */}
      <div
        ref={scrollRef}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        className="flex-1 overflow-y-auto overflow-x-hidden relative"
      >
        {/* // WIP Row at top */}
        {hasWip && !isFiltered && (
          <div
            onClick={onSelectWip}
            style={{ height: `${ROW_HEIGHT}px` }}
            className={`flex items-center cursor-pointer transition-colors ${
              selectedId === "WIP"
                ? "bg-[#232f42]"
                : "bg-[#1e2129] hover:bg-[#232732]"
            }`}
          >
            {/* Empty Branch/Tag col */}
            <div style={{ width: `${BRANCH_COL_WIDTH}px` }} className="shrink-0" />

            {/* WIP Graph Node + Horizontal Teal Bar */}
            <div
              style={{ width: `${graphColWidth}px`, height: `${ROW_HEIGHT}px` }}
              className="shrink-0 relative"
            >
              {/* Subtle teal horizontal bar extending from WIP circle to Commit Message column */}
              <div
                style={{
                  left: `${laneX(wipLane) + 8}px`,
                  backgroundColor:
                    selectedId === "WIP" ? `${wipColor}55` : `${wipColor}32`,
                }}
                className="absolute right-0 top-[4px] bottom-[4px] pointer-events-none"
              />
              <svg
                width={graphColWidth}
                height={ROW_HEIGHT}
                className="overflow-visible block relative z-10"
              >
                {repo.commits.length > 0 && (
                  <line
                    x1={laneX(wipLane)}
                    y1={ROW_HEIGHT / 2 + 7}
                    x2={laneX(wipLane)}
                    y2={ROW_HEIGHT}
                    stroke={wipColor}
                    strokeWidth={2}
                    strokeDasharray="2.5 2.5"
                  />
                )}
                <circle
                  cx={laneX(wipLane)}
                  cy={ROW_HEIGHT / 2}
                  r={7}
                  fill="#1b1c22"
                  stroke={wipColor}
                  strokeWidth={2}
                  strokeDasharray="3 2"
                />
              </svg>
            </div>

            {/* WIP Label + Orange Pencil + Changed File Count */}
            <div className="flex-1 min-w-0 h-full flex items-center gap-3 px-2.5 relative">
              <span
                style={{ backgroundColor: wipColor }}
                className="absolute left-0 top-[4px] bottom-[4px] w-[2px] rounded-full"
              />
              <span className="px-2 py-0.5 rounded bg-[#14161b] text-[#9fa4b5] font-mono-code text-[11px] font-medium">
                // WIP
              </span>
              <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#d8dae2]">
                <Pencil className="w-3 h-3 text-[#e5993b]" />
                <span>{totalDirtyFiles}</span>
              </span>
            </div>
          </div>
        )}

        {/* Virtualized Commit Rows */}
        <div
          style={{
            height: `${totalCommitRows * ROW_HEIGHT}px`,
            position: "relative",
          }}
        >
          {slice.map((commit, localI) => {
            const rowIndex = startIdx + localI;
            const isSelected = selectedId === commit.sha;
            const primaryRef = selectPrimaryBadge(commit.refs);

            return (
              <div
                key={commit.sha}
                onClick={() => onSelectCommit(commit.sha)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSelectCommit(commit.sha);
                  setCtxMenu({ x: e.clientX, y: e.clientY, commit });
                }}
                style={{
                  position: "absolute",
                  top: `${rowIndex * ROW_HEIGHT}px`,
                  left: 0,
                  right: 0,
                  height: `${ROW_HEIGHT}px`,
                }}
                className={`flex items-center cursor-pointer transition-colors group ${
                  isSelected
                    ? "bg-[#22354a]"
                    : "hover:bg-[#23252d]"
                }`}
              >
                {/* Column 1: BRANCH / TAG (Dedicated Left Column) */}
                <div
                  style={{ width: `${BRANCH_COL_WIDTH}px` }}
                  className="shrink-0 h-full flex items-center justify-end pr-2 pl-2 relative"
                >
                  {primaryRef && (
                    <>
                      {/* Horizontal connector tick from branch pill toward graph column */}
                      <div
                        style={{ backgroundColor: `${commit.color}55` }}
                        className="absolute right-0 top-1/2 -translate-y-1/2 w-2 h-[2px]"
                      />
                      <BranchRefPill
                        badge={primaryRef.primary}
                        hasLocalAndRemote={primaryRef.hasBoth}
                        extraCount={primaryRef.extraCount}
                        color={commit.color}
                        allNames={commit.refs.map((r) => r.name).join(", ")}
                      />
                    </>
                  )}
                </div>

                {/* Column 2: GRAPH (Rails + Avatar Node + Shaded Horizontal Connector) */}
                <div
                  style={{
                    width: `${graphColWidth}px`,
                    height: `${ROW_HEIGHT}px`,
                  }}
                  className="shrink-0 relative overflow-hidden"
                >
                  {/* Horizontal shaded bar from node to Commit Message */}
                  {!isFiltered && (
                    <div
                      style={{
                        left: `${laneX(commit.lane) + 8}px`,
                        backgroundColor: isSelected
                          ? `${commit.color}48`
                          : primaryRef
                          ? `${commit.color}22`
                          : "rgba(255, 255, 255, 0.032)",
                      }}
                      className="absolute right-0 top-[5px] bottom-[5px] pointer-events-none"
                    />
                  )}

                  {/* Left horizontal connector line when this commit has a branch pill in Column 1 */}
                  {!isFiltered && primaryRef && (
                    <div
                      style={{
                        left: 0,
                        width: `${Math.max(0, laneX(commit.lane) - 9)}px`,
                        backgroundColor: `${commit.color}55`,
                      }}
                      className="absolute top-1/2 -translate-y-1/2 h-[2px] pointer-events-none"
                    />
                  )}

                  {/* SVG Rail Lines */}
                  {!isFiltered ? (
                    <CommitRailLines
                      commit={commit}
                      width={graphColWidth}
                      connectFromWip={rowIndex === 0 && hasWip && commit.isHead}
                    />
                  ) : null}

                  {/* Circular Author Avatar Node centered directly ON the rail! */}
                  <div
                    style={{
                      left: `${
                        (isFiltered ? 22 : laneX(commit.lane)) - 9
                      }px`,
                      top: `${ROW_HEIGHT / 2 - 9}px`,
                      borderColor: commit.color,
                      boxShadow: isSelected
                        ? `0 0 0 2px ${commit.color}55`
                        : undefined,
                    }}
                    className="absolute w-[18px] h-[18px] rounded-full border-[2px] bg-[#1e2028] overflow-hidden flex items-center justify-center z-10 pointer-events-none"
                    title={`${commit.authorName} (${commit.shortSha})`}
                  >
                    <GraphAvatar
                      name={commit.authorName}
                      hash={commit.avatarHash}
                      color={commit.color}
                      isMerge={commit.isMerge}
                    />
                  </div>
                </div>

                {/* Column 3: COMMIT MESSAGE (with inset colored vertical tick per row) */}
                <div
                  className={`flex-1 min-w-0 h-full flex items-center justify-between px-2.5 gap-2 relative ${
                    isSelected ? "bg-[#22354a]" : ""
                  }`}
                >
                  <span
                    style={{
                      backgroundColor: isSelected
                        ? commit.color
                        : `${commit.color}cc`,
                    }}
                    className="absolute left-0 top-[4px] bottom-[4px] w-[2px] rounded-full"
                  />
                  <span
                    className={`text-[12px] truncate ${
                      isSelected
                        ? "text-white font-medium"
                        : commit.isHead
                        ? "text-[#f2f4f8] font-medium"
                        : commit.isMerge
                        ? "text-[#a4a8b6]"
                        : "text-[#d2d5de]"
                    }`}
                  >
                    {commit.summary}
                  </span>

                  {/* Subtle SHA on hover only */}
                  <span className="text-[10.5px] font-mono-code text-[#6c7080] opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                    {commit.shortSha}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Commit Right-Click Context Menu */}
      {ctxMenu && (
        <div
          style={{ top: ctxMenu.y, left: ctxMenu.x }}
          onClick={(e) => e.stopPropagation()}
          className="fixed bg-[#252730] border border-[#3d404f] rounded shadow-2xl py-1 w-64 z-50 text-xs"
        >
          <div className="px-3 py-1 text-[10px] font-mono-code text-[#8b8f9e] border-b border-[#343744] truncate">
            {ctxMenu.commit.shortSha} — {ctxMenu.commit.summary}
          </div>

          <CtxItem
            label="Créer une branche ici..."
            onClick={() => {
              onCreateBranchAt(ctxMenu.commit.sha);
              setCtxMenu(null);
            }}
          />
          <CtxItem
            label="Checkout ce commit (detached)"
            onClick={() => {
              onCheckoutCommit(ctxMenu.commit.sha);
              setCtxMenu(null);
            }}
          />
          <CtxItem
            label="Cherry-pick ce commit"
            onClick={() => {
              onCherryPick(ctxMenu.commit.sha);
              setCtxMenu(null);
            }}
          />
          <CtxItem
            label="Revert ce commit"
            onClick={() => {
              onRevertCommit(ctxMenu.commit.sha);
              setCtxMenu(null);
            }}
          />
          <CtxItem
            label="Créer un tag ici..."
            onClick={() => {
              onCreateTagAt(ctxMenu.commit.sha);
              setCtxMenu(null);
            }}
          />

          <div className="my-1 border-t border-[#343744]" />
          <div className="px-3 py-0.5 text-[10px] uppercase tracking-wider text-[#858999]">
            Reset {repo.headBranch || "HEAD"} vers ce commit
          </div>
          <CtxItem
            label="Reset Soft (garder les modifs en stage)"
            onClick={() => {
              onResetToCommit(ctxMenu.commit.sha, "soft");
              setCtxMenu(null);
            }}
          />
          <CtxItem
            label="Reset Mixed (garder les modifs non stagées)"
            onClick={() => {
              onResetToCommit(ctxMenu.commit.sha, "mixed");
              setCtxMenu(null);
            }}
          />
          <CtxItem
            danger
            label="Reset Hard (écraser toutes les modifs)"
            onClick={() => {
              onResetToCommit(ctxMenu.commit.sha, "hard");
              setCtxMenu(null);
            }}
          />

          <div className="my-1 border-t border-[#343744]" />
          <CtxItem
            icon={<Copy className="w-3.5 h-3.5" />}
            label="Copier le SHA complet"
            onClick={() => {
              navigator.clipboard.writeText(ctxMenu.commit.sha);
              onToast(`SHA copié : ${ctxMenu.commit.shortSha}`);
              setCtxMenu(null);
            }}
          />
        </div>
      )}
    </div>
  );
};

function selectPrimaryBadge(refs: GraphRefBadge[]): {
  primary: GraphRefBadge;
  hasBoth: boolean;
  extraCount: number;
} | null {
  if (!refs.length) return null;
  const primary = refs[0];
  const hasLocal = refs.some((r) => r.kind === "head" || r.kind === "local");
  const hasRemote = refs.some((r) => r.kind === "remote");
  const primaryShort =
    primary.kind === "remote"
      ? primary.name.split("/").slice(1).join("/")
      : primary.name;
  const paired =
    hasLocal &&
    hasRemote &&
    refs.some(
      (r) =>
        r.kind === "remote" &&
        r.name.endsWith(`/${primaryShort}`)
    );
  const shown = paired ? 2 : 1;
  return {
    primary,
    hasBoth: paired,
    extraCount: Math.max(0, refs.length - shown),
  };
}

const BranchRefPill: React.FC<{
  badge: GraphRefBadge;
  hasLocalAndRemote: boolean;
  extraCount: number;
  color: string;
  allNames: string;
}> = ({ badge, hasLocalAndRemote, extraCount, color, allNames }) => {
  const displayName =
    badge.kind === "remote"
      ? badge.name.replace(/^origin\//, "")
      : badge.name;

  return (
    <div
      style={{
        backgroundColor: badge.isHead ? `${color}4d` : `${color}30`,
        borderColor: `${color}99`,
      }}
      title={allNames}
      className="h-[20px] max-w-full px-1.5 rounded-[3px] border flex items-center gap-1 text-[10.5px] font-medium text-[#eff2f8] shadow-xs"
    >
      {badge.isHead && (
        <Check className="w-3 h-3 text-white shrink-0 stroke-[2.5]" />
      )}
      {badge.kind === "tag" && (
        <Tag className="w-2.5 h-2.5 text-[#f0ca59] shrink-0" />
      )}
      <span className="truncate">{displayName}</span>
      {hasLocalAndRemote ? (
        <span className="flex items-center gap-0.5 shrink-0 opacity-90">
          <Monitor className="w-2.5 h-2.5" />
          <GitHubIcon className="w-2.5 h-2.5" />
        </span>
      ) : badge.kind === "remote" ? (
        <GitHubIcon className="w-2.5 h-2.5 shrink-0 opacity-90" />
      ) : badge.kind !== "tag" ? (
        <Monitor className="w-2.5 h-2.5 shrink-0 opacity-85" />
      ) : null}
      {extraCount > 0 && (
        <span className="text-[9px] px-1 rounded bg-black/35 text-white/90 shrink-0">
          +{extraCount}
        </span>
      )}
    </div>
  );
};

const CommitRailLines: React.FC<{
  commit: CommitNode;
  width: number;
  connectFromWip: boolean;
}> = React.memo(({ commit, width, connectFromWip }) => {
  const midY = ROW_HEIGHT / 2;
  const cx = laneX(commit.lane);

  const renderSeg = (seg: RowSegment, y1: number, y2: number, key: string) => {
    const x1 = laneX(seg.fromLane);
    const x2 = laneX(seg.toLane);
    if (seg.fromLane === seg.toLane) {
      return (
        <line
          key={key}
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={seg.color}
          strokeWidth={2.3}
        />
      );
    }
    const ctrlY = (y1 + y2) / 2;
    const d = `M ${x1} ${y1} C ${x1} ${ctrlY}, ${x2} ${ctrlY}, ${x2} ${y2}`;
    return (
      <path
        key={key}
        d={d}
        fill="none"
        stroke={seg.color}
        strokeWidth={2.3}
      />
    );
  };

  return (
    <svg
      width={width}
      height={ROW_HEIGHT}
      className="block overflow-visible relative z-0"
    >
      {connectFromWip && (
        <line
          x1={cx}
          y1={0}
          x2={cx}
          y2={midY}
          stroke={commit.color}
          strokeWidth={2}
          strokeDasharray="2.5 2.5"
        />
      )}
      {commit.topSegments.map((seg, i) =>
        renderSeg(seg, 0, midY, `t-${i}-${seg.fromLane}-${seg.toLane}`)
      )}
      {commit.bottomSegments.map((seg, i) =>
        renderSeg(seg, midY, ROW_HEIGHT, `b-${i}-${seg.fromLane}-${seg.toLane}`)
      )}
    </svg>
  );
});

const GraphAvatar: React.FC<{
  name: string;
  hash: string;
  color: string;
  isMerge: boolean;
}> = React.memo(({ name, hash, color, isMerge }) => {
  const [failed, setFailed] = useState(false);

  if (isMerge) {
    return (
      <span
        className="w-2 h-2 rounded-full"
        style={{ backgroundColor: color }}
      />
    );
  }

  if (!failed && hash) {
    return (
      <img
        src={`https://www.gravatar.com/avatar/${hash}?s=36&d=404`}
        alt={name}
        onError={() => setFailed(true)}
        className="w-full h-full object-cover"
      />
    );
  }

  return (
    <span className="text-[7.5px] font-bold text-[#e5e8f0] leading-none">
      {authorInitials(name)}
    </span>
  );
});

const CtxItem: React.FC<{
  label: string;
  danger?: boolean;
  icon?: React.ReactNode;
  onClick: () => void;
}> = ({ label, danger, icon, onClick }) => (
  <button
    onClick={onClick}
    className={`w-full px-3 py-1.5 text-left flex items-center gap-2 cursor-pointer ${
      danger
        ? "text-[#f08088] hover:bg-[#49252a]"
        : "text-[#d8dae2] hover:bg-[#323542]"
    }`}
  >
    {icon}
    <span className="truncate">{label}</span>
  </button>
);
