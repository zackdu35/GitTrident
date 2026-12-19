import React, { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  GitBranch,
  Cloud,
  GitPullRequest,
  Tag,
  Archive,
  Folder,
  Check,
  Plus,
  ExternalLink,
  Search,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import type {
  BranchInfo,
  GitHubPullRequest,
  RemoteBranchInfo,
  RepoSnapshot,
} from "../types";
import { openUrl } from "@tauri-apps/plugin-opener";

interface Props {
  repo: RepoSnapshot;
  collapsed: boolean;
  onToggleCollapse: () => void;
  pullRequests: GitHubPullRequest[];
  loadingPrs: boolean;
  onCheckoutLocal: (branchName: string) => void;
  onCheckoutRemote: (remoteRef: string) => void;
  onMergeBranch: (sourceBranch: string) => void;
  onRebaseOnto: (targetBranch: string) => void;
  onRenameBranch: (oldName: string) => void;
  onDeleteBranch: (branchName: string) => void;
  onDeleteRemoteBranch: (remoteRef: string) => void;
  onCreateBranchFrom: (baseRef?: string) => void;
  onSelectCommitSha: (sha: string) => void;
  onPushTag: (tagName: string, remote: string) => void;
  onCheckoutTag: (tagName: string) => void;
  onDeleteTag: (tagName: string) => void;
  onDeleteRemoteTag: (tagName: string, remote: string) => void;
  onPopStash: (index: number) => void;
  onApplyStash: (index: number) => void;
  onDropStash: (index: number) => void;
  onOpenCreatePr: () => void;
  onRefreshPrs: () => void;
}

interface TreeFolder<T> {
  folders: Record<string, TreeFolder<T>>;
  items: { leaf: string; data: T }[];
}

function buildFolderTree<T>(
  items: T[],
  getName: (item: T) => string
): TreeFolder<T> {
  const root: TreeFolder<T> = { folders: {}, items: [] };
  for (const item of items) {
    const parts = getName(item).split("/");
    let curr = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const seg = parts[i];
      if (!curr.folders[seg]) {
        curr.folders[seg] = { folders: {}, items: [] };
      }
      curr = curr.folders[seg];
    }
    curr.items.push({ leaf: parts[parts.length - 1], data: item });
  }
  return root;
}

export const LeftSidebar: React.FC<Props> = ({
  repo,
  collapsed,
  onToggleCollapse,
  pullRequests,
  loadingPrs,
  onCheckoutLocal,
  onCheckoutRemote,
  onMergeBranch,
  onRebaseOnto,
  onRenameBranch,
  onDeleteBranch,
  onDeleteRemoteBranch,
  onCreateBranchFrom,
  onSelectCommitSha,
  onPushTag,
  onCheckoutTag,
  onDeleteTag,
  onDeleteRemoteTag,
  onPopStash,
  onApplyStash,
  onDropStash,
  onOpenCreatePr,
  onRefreshPrs,
}) => {
  const [filter, setFilter] = useState("");
  const [openSections, setOpenSections] = useState({
    local: true,
    remote: false,
    stashes: true,
    prs: true,
    tags: false,
  });
  const [collapsedFolders, setCollapsedFolders] = useState<
    Record<string, boolean>
  >({});
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    kind: "local" | "remote" | "tag" | "stash";
    name: string;
    sha?: string;
    isHead?: boolean;
    stashIndex?: number;
  } | null>(null);

  const toggleSection = (key: keyof typeof openSections) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const q = filter.trim().toLowerCase();

  const filteredLocal = useMemo(
    () => repo.localBranches.filter((b) => b.name.toLowerCase().includes(q)),
    [repo.localBranches, q]
  );

  const filteredRemote = useMemo(
    () => repo.remoteBranches.filter((b) => b.name.toLowerCase().includes(q)),
    [repo.remoteBranches, q]
  );

  const localTree = useMemo(
    () => buildFolderTree(filteredLocal, (b) => b.name),
    [filteredLocal]
  );

  const remotesGrouped = useMemo(() => {
    const byRemote: Record<string, TreeFolder<RemoteBranchInfo>> = {};
    const mapList: Record<string, RemoteBranchInfo[]> = {};
    for (const rb of filteredRemote) {
      if (!mapList[rb.remote]) mapList[rb.remote] = [];
      mapList[rb.remote].push(rb);
    }
    for (const [rem, list] of Object.entries(mapList)) {
      byRemote[rem] = buildFolderTree(list, (b) => b.shortName);
    }
    return byRemote;
  }, [filteredRemote]);

  // Collapsed 38px Icon Rail (used automatically when viewing a Diff)
  if (collapsed) {
    return (
      <aside className="w-[38px] shrink-0 bg-[#212228] border-r border-[#141519] flex flex-col items-center py-2 gap-3 select-none">
        <button
          onClick={onToggleCollapse}
          className="p-1.5 rounded hover:bg-[#2e303a] text-[#9b9fae] hover:text-white cursor-pointer"
          title="Expand left sidebar"
        >
          <PanelLeftOpen className="w-4 h-4" />
        </button>

        <RailIconBadge
          icon={<Monitor className="w-3.5 h-3.5" />}
          count={repo.localBranches.length}
          title="LOCAL"
          onClick={() => {
            setOpenSections((p) => ({ ...p, local: true }));
            onToggleCollapse();
          }}
        />
        <RailIconBadge
          icon={<Cloud className="w-3.5 h-3.5" />}
          count={repo.remoteBranches.length}
          title="REMOTE"
          onClick={() => {
            setOpenSections((p) => ({ ...p, remote: true }));
            onToggleCollapse();
          }}
        />
        <RailIconBadge
          icon={<Archive className="w-3.5 h-3.5" />}
          count={repo.stashes.length}
          title="STASHES"
          onClick={() => {
            setOpenSections((p) => ({ ...p, stashes: true }));
            onToggleCollapse();
          }}
        />
        <RailIconBadge
          icon={<GitPullRequest className="w-3.5 h-3.5" />}
          count={pullRequests.length}
          title="PULL REQUESTS"
          onClick={() => {
            setOpenSections((p) => ({ ...p, prs: true }));
            onToggleCollapse();
          }}
        />
        <RailIconBadge
          icon={<Tag className="w-3.5 h-3.5" />}
          count={repo.tags.length}
          title="TAGS"
          onClick={() => {
            setOpenSections((p) => ({ ...p, tags: true }));
            onToggleCollapse();
          }}
        />
      </aside>
    );
  }

  const renderLocalTree = (
    node: TreeFolder<BranchInfo>,
    prefix = "",
    depth = 0
  ) => (
    <>
      {Object.entries(node.folders).map(([folderName, child]) => {
        const key = `local:${prefix}${folderName}`;
        const isCollapsed = !!collapsedFolders[key];
        return (
          <div key={key}>
            <button
              onClick={() =>
                setCollapsedFolders((p) => ({ ...p, [key]: !isCollapsed }))
              }
              style={{ paddingLeft: `${12 + depth * 12}px` }}
              className="w-full py-[3px] pr-2 flex items-center gap-1.5 text-[11.5px] text-[#adb1c0] hover:bg-[#2a2c35] hover:text-white cursor-pointer"
            >
              <Folder className="w-3.5 h-3.5 text-[#7e8292] shrink-0" />
              <span className="truncate">{folderName}</span>
            </button>
            {!isCollapsed &&
              renderLocalTree(child, `${prefix}${folderName}/`, depth + 1)}
          </div>
        );
      })}
      {node.items.map(({ leaf, data }) => (
        <div
          key={data.name}
          onDoubleClick={() => {
            if (!data.isHead) onCheckoutLocal(data.name);
          }}
          onClick={() => {
            if (data.targetSha) onSelectCommitSha(data.targetSha);
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setContextMenu({
              x: e.clientX,
              y: e.clientY,
              kind: "local",
              name: data.name,
              sha: data.targetSha,
              isHead: data.isHead,
            });
          }}
          style={{ paddingLeft: data.isHead ? "0px" : `${14 + depth * 12}px` }}
          className={`group py-[3.5px] pr-2.5 flex items-center justify-between text-[11.5px] cursor-pointer transition-colors ${
            data.isHead
              ? "bg-[#2e4838] text-white font-medium"
              : "text-[#c3c6d1] hover:bg-[#2a2c35] hover:text-white"
          }`}
          title={`${data.name}\nDouble-click: Checkout • Right-click: Options`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {data.isHead ? (
              <span className="w-4 h-4 ml-1.5 mr-1 rounded-[2px] bg-[#49b36b] text-[#0c1d12] flex items-center justify-center shrink-0">
                <Check className="w-3 h-3 stroke-[3]" />
              </span>
            ) : (
              <GitBranch className="w-3 h-3 text-[#7e8292] shrink-0" />
            )}
            <span className="truncate">{leaf}</span>
          </div>
          {(data.ahead > 0 || data.behind > 0) && (
            <span className="text-[10px] text-[#8d91a0] shrink-0 ml-1 font-mono-code">
              {data.ahead > 0 ? `${data.ahead}↑` : ""}
              {data.ahead > 0 && data.behind > 0 ? " " : ""}
              {data.behind > 0 ? `${data.behind}↓` : ""}
            </span>
          )}
        </div>
      ))}
    </>
  );

  const renderRemoteTree = (
    node: TreeFolder<RemoteBranchInfo>,
    prefix = "",
    depth = 1
  ) => (
    <>
      {Object.entries(node.folders).map(([folderName, child]) => {
        const key = `remote:${prefix}${folderName}`;
        const isCollapsed = !!collapsedFolders[key];
        return (
          <div key={key}>
            <button
              onClick={() =>
                setCollapsedFolders((p) => ({ ...p, [key]: !isCollapsed }))
              }
              style={{ paddingLeft: `${12 + depth * 12}px` }}
              className="w-full py-[3px] pr-2 flex items-center gap-1.5 text-[11.5px] text-[#adb1c0] hover:bg-[#2a2c35] cursor-pointer"
            >
              <Folder className="w-3.5 h-3.5 text-[#7e8292] shrink-0" />
              <span className="truncate">{folderName}</span>
            </button>
            {!isCollapsed &&
              renderRemoteTree(child, `${prefix}${folderName}/`, depth + 1)}
          </div>
        );
      })}
      {node.items.map(({ leaf, data }) => (
        <div
          key={data.name}
          onDoubleClick={() => onCheckoutRemote(data.name)}
          onClick={() => {
            if (data.targetSha) onSelectCommitSha(data.targetSha);
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setContextMenu({
              x: e.clientX,
              y: e.clientY,
              kind: "remote",
              name: data.name,
              sha: data.targetSha,
            });
          }}
          style={{ paddingLeft: `${14 + depth * 12}px` }}
          className="py-[3.5px] pr-2.5 flex items-center gap-1.5 text-[11.5px] text-[#b9bdc9] hover:bg-[#2a2c35] hover:text-white cursor-pointer"
          title={`${data.name}\nDouble-click: Checkout & Track locally`}
        >
          <GitBranch className="w-3 h-3 text-[#7e8292] shrink-0" />
          <span className="truncate">{leaf}</span>
        </div>
      ))}
    </>
  );

  const orderedRemotes = useMemo(() => {
    const list = [...repo.remotes];
    list.sort((a, b) => {
      if (a === "origin") return -1;
      if (b === "origin") return 1;
      return a.localeCompare(b);
    });
    return list;
  }, [repo.remotes]);

  const totalRefs =
    repo.localBranches.length +
    repo.remoteBranches.length +
    repo.tags.length;

  return (
    <aside
      className="w-[248px] shrink-0 bg-[#212228] border-r border-[#141519] flex flex-col h-full select-none"
      onClick={() => setContextMenu(null)}
    >
      {/* Top Viewing Header & Filter Box */}
      <div className="px-2.5 pt-2 pb-2 border-b border-[#2c2e38] space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-[#9599a8]">
          <span>
            Viewing <strong className="text-[#5f87d9] font-semibold">{totalRefs}</strong>
          </span>
          <button
            onClick={onToggleCollapse}
            className="p-0.5 rounded hover:bg-[#2e303a] text-[#7f8393] hover:text-white cursor-pointer"
            title="Collapse left sidebar"
          >
            <PanelLeftClose className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="relative flex items-center">
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter branches, tags..."
            className="w-full pl-2.5 pr-7 py-1 rounded-[3px] bg-[#17181d] border border-[#2f313b] text-[11.5px] text-white placeholder-[#6b6f7e] focus:outline-none focus:border-[#4b83d6]"
          />
          <Search className="w-3.5 h-3.5 text-[#6b6f7e] absolute right-2 pointer-events-none" />
        </div>
      </div>

      {/* Accordion Sections */}
      <div className="flex-1 overflow-y-auto">
        {/* LOCAL */}
        <SectionHeader
          icon={<Monitor className="w-3.5 h-3.5" />}
          title="LOCAL"
          count={repo.localBranches.length}
          open={openSections.local}
          onToggle={() => toggleSection("local")}
          actionTitle="Create local branch"
          onAction={() => onCreateBranchFrom()}
        />
        {openSections.local && (
          <div className="pb-1.5">{renderLocalTree(localTree)}</div>
        )}

        {/* REMOTE */}
        <SectionHeader
          icon={<Cloud className="w-3.5 h-3.5" />}
          title="REMOTE"
          count={repo.remoteBranches.length}
          open={openSections.remote}
          onToggle={() => toggleSection("remote")}
        />
        {openSections.remote && (
          <div className="pb-1.5">
            {Object.keys(remotesGrouped).length === 0 ? (
              <div className="px-4 py-1 text-[11px] text-[#6d7180] italic">
                No remotes configured
              </div>
            ) : (
              Object.entries(remotesGrouped).map(([remoteName, tree]) => {
                const key = `remroot:${remoteName}`;
                const isCollapsed = !!collapsedFolders[key];
                return (
                  <div key={remoteName}>
                    <button
                      onClick={() =>
                        setCollapsedFolders((p) => ({
                          ...p,
                          [key]: !isCollapsed,
                        }))
                      }
                      className="w-full px-3 py-1 flex items-center gap-1.5 text-[11.5px] font-medium text-[#c5c8d4] hover:bg-[#2a2c35] cursor-pointer"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="w-3 h-3 text-[#7e8292]" />
                      ) : (
                        <ChevronDown className="w-3 h-3 text-[#7e8292]" />
                      )}
                      <Cloud className="w-3.5 h-3.5 text-[#8a8e9e]" />
                      <span>{remoteName}</span>
                    </button>
                    {!isCollapsed &&
                      renderRemoteTree(tree, `${remoteName}/`, 1)}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* STASHES */}
        <SectionHeader
          icon={<Archive className="w-3.5 h-3.5" />}
          title="STASHES"
          count={repo.stashes.length}
          open={openSections.stashes}
          onToggle={() => toggleSection("stashes")}
        />
        {openSections.stashes && repo.stashes.length > 0 && (
          <div className="pb-1.5">
            {repo.stashes.map((st) => (
              <div
                key={st.index}
                onDoubleClick={() => onApplyStash(st.index)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setContextMenu({
                    x: e.clientX,
                    y: e.clientY,
                    kind: "stash",
                    name: st.message,
                    stashIndex: st.index,
                  });
                }}
                className="px-3.5 py-[3.5px] flex items-center gap-1.5 text-[11.5px] text-[#c3c6d1] hover:bg-[#2a2c35] hover:text-white cursor-pointer"
                title={`stash@{${st.index}}: ${st.message}\nRight-click: Pop / Apply / Drop`}
              >
                <Archive className="w-3 h-3 text-[#8a8e9e] shrink-0" />
                <span className="truncate">
                  <span className="text-[#7c8090] mr-1">#{st.index}</span>
                  {st.message}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* PULL REQUESTS */}
        <SectionHeader
          icon={<GitPullRequest className="w-3.5 h-3.5" />}
          title="PULL REQUESTS"
          count={pullRequests.length}
          open={openSections.prs}
          onToggle={() => toggleSection("prs")}
          actionTitle={
            repo.githubSlug
              ? "Create Pull Request on GitHub"
              : "GitHub remote not detected"
          }
          onAction={repo.githubSlug ? onOpenCreatePr : undefined}
        />
        {openSections.prs && (
          <div className="pb-1.5">
            {!repo.githubSlug ? (
              <div className="px-4 py-1 text-[11px] text-[#6d7180] italic">
                GitHub remote not detected
              </div>
            ) : loadingPrs ? (
              <div className="px-4 py-1 text-[11px] text-[#8d91a0]">
                Loading pull requests...
              </div>
            ) : pullRequests.length === 0 ? (
              <div className="px-4 py-1 text-[11px] text-[#6d7180] flex items-center justify-between">
                <span>No open pull requests</span>
                <button
                  onClick={onRefreshPrs}
                  className="text-[#5f87d9] hover:underline cursor-pointer"
                >
                  Refresh
                </button>
              </div>
            ) : (
              pullRequests.map((pr) => (
                <div
                  key={pr.number}
                  onDoubleClick={() => onCheckoutRemote(`origin/${pr.headRef}`)}
                  className="px-3 py-1.5 hover:bg-[#2a2c35] flex items-start justify-between gap-1.5 text-[11.5px] cursor-pointer group"
                  title={`PR #${pr.number} (${pr.headRef} -> ${pr.baseRef})\nDouble-click to checkout branch`}
                >
                  <div className="flex items-start gap-1.5 min-w-0">
                    <GitPullRequest className="w-3.5 h-3.5 text-[#49b36b] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="truncate text-[#dfe1ea] font-medium">
                        <span className="text-[#808494] mr-1">#{pr.number}</span>
                        {pr.title}
                      </div>
                      <div className="text-[10px] text-[#808494] truncate">
                        {pr.headRef} → {pr.baseRef}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      openUrl(pr.htmlUrl);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[#383b48] text-[#9ea2b1] hover:text-white cursor-pointer"
                    title="Open on GitHub"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAGS */}
        <SectionHeader
          icon={<Tag className="w-3.5 h-3.5" />}
          title="TAGS"
          count={repo.tags.length}
          open={openSections.tags}
          onToggle={() => toggleSection("tags")}
        />
        {openSections.tags && repo.tags.length > 0 && (
          <div className="pb-1.5">
            {repo.tags
              .filter((t) => t.name.toLowerCase().includes(q))
              .map((tag) => (
                <div
                  key={tag.name}
                  onClick={() => onSelectCommitSha(tag.targetSha)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setContextMenu({
                      x: e.clientX,
                      y: e.clientY,
                      kind: "tag",
                      name: tag.name,
                      sha: tag.targetSha,
                    });
                  }}
                  className="px-3.5 py-[3.5px] flex items-center gap-1.5 text-[11.5px] text-[#c3c6d1] hover:bg-[#2a2c35] hover:text-white cursor-pointer"
                  title={`${tag.name}\nClick: Select commit • Right-click: Push / Checkout / Delete`}
                >
                  <Tag className="w-3 h-3 text-[#d8b342] shrink-0" />
                  <span className="truncate">{tag.name}</span>
                </div>
              ))}
          </div>
        )}
      </div>

      {/* Right-Click Context Menu */}
      {contextMenu && (
        <div
          style={{
            top: Math.min(contextMenu.y, window.innerHeight - 220),
            left: Math.min(contextMenu.x, window.innerWidth - 260),
          }}
          onClick={(e) => e.stopPropagation()}
          className="fixed bg-[#252730] border border-[#3d404f] rounded shadow-2xl py-1 w-60 z-50 text-xs"
        >
          {contextMenu.kind === "local" && (
            <>
              {!contextMenu.isHead && (
                <MenuBtn
                  label={`Checkout '${contextMenu.name}'`}
                  onClick={() => {
                    onCheckoutLocal(contextMenu.name);
                    setContextMenu(null);
                  }}
                />
              )}
              {!contextMenu.isHead && repo.headBranch && (
                <>
                  <MenuBtn
                    label={`Merge '${contextMenu.name}' into '${repo.headBranch}'`}
                    onClick={() => {
                      onMergeBranch(contextMenu.name);
                      setContextMenu(null);
                    }}
                  />
                  <MenuBtn
                    label={`Rebase '${repo.headBranch}' onto '${contextMenu.name}'`}
                    onClick={() => {
                      onRebaseOnto(contextMenu.name);
                      setContextMenu(null);
                    }}
                  />
                </>
              )}
              <MenuBtn
                label="Create branch here..."
                onClick={() => {
                  onCreateBranchFrom(contextMenu.name);
                  setContextMenu(null);
                }}
              />
              <MenuBtn
                label="Rename branch..."
                onClick={() => {
                  onRenameBranch(contextMenu.name);
                  setContextMenu(null);
                }}
              />
              {!contextMenu.isHead && (
                <>
                  <div className="my-1 border-t border-[#343744]" />
                  <MenuBtn
                    danger
                    label={`Delete '${contextMenu.name}'`}
                    onClick={() => {
                      onDeleteBranch(contextMenu.name);
                      setContextMenu(null);
                    }}
                  />
                </>
              )}
            </>
          )}

          {contextMenu.kind === "remote" && (
            <>
              <MenuBtn
                label={`Checkout & Track '${contextMenu.name}'`}
                onClick={() => {
                  onCheckoutRemote(contextMenu.name);
                  setContextMenu(null);
                }}
              />
              {repo.headBranch && (
                <MenuBtn
                  label={`Merge '${contextMenu.name}' into '${repo.headBranch}'`}
                  onClick={() => {
                    onMergeBranch(contextMenu.name);
                    setContextMenu(null);
                  }}
                />
              )}
              <MenuBtn
                label="Create branch from remote..."
                onClick={() => {
                  onCreateBranchFrom(contextMenu.name);
                  setContextMenu(null);
                }}
              />
              <div className="my-1 border-t border-[#343744]" />
              <MenuBtn
                danger
                label={`Delete remote '${contextMenu.name}'`}
                onClick={() => {
                  onDeleteRemoteBranch(contextMenu.name);
                  setContextMenu(null);
                }}
              />
            </>
          )}

          {contextMenu.kind === "tag" && (
            <>
              {orderedRemotes.length > 0 ? (
                orderedRemotes.map((rem) => (
                  <MenuBtn
                    key={`push-${rem}`}
                    label={`Push '${contextMenu.name}' to '${rem}'`}
                    onClick={() => {
                      onPushTag(contextMenu.name, rem);
                      setContextMenu(null);
                    }}
                  />
                ))
              ) : (
                <div className="px-3 py-1.5 text-[11px] text-[#787c8c] italic">
                  No remote configured
                </div>
              )}
              <MenuBtn
                label={`Checkout '${contextMenu.name}' (detached)`}
                onClick={() => {
                  onCheckoutTag(contextMenu.name);
                  setContextMenu(null);
                }}
              />
              <div className="my-1 border-t border-[#343744]" />
              <MenuBtn
                danger
                label={`Delete local tag '${contextMenu.name}'`}
                onClick={() => {
                  onDeleteTag(contextMenu.name);
                  setContextMenu(null);
                }}
              />
              {orderedRemotes.map((rem) => (
                <MenuBtn
                  key={`del-rem-${rem}`}
                  danger
                  label={`Delete '${contextMenu.name}' on '${rem}'`}
                  onClick={() => {
                    onDeleteRemoteTag(contextMenu.name, rem);
                    setContextMenu(null);
                  }}
                />
              ))}
            </>
          )}

          {contextMenu.kind === "stash" &&
            contextMenu.stashIndex !== undefined && (
              <>
                <MenuBtn
                  label="Pop Stash (apply & drop)"
                  onClick={() => {
                    onPopStash(contextMenu.stashIndex!);
                    setContextMenu(null);
                  }}
                />
                <MenuBtn
                  label="Apply Stash (keep in stash list)"
                  onClick={() => {
                    onApplyStash(contextMenu.stashIndex!);
                    setContextMenu(null);
                  }}
                />
                <div className="my-1 border-t border-[#343744]" />
                <MenuBtn
                  danger
                  label="Drop Stash"
                  onClick={() => {
                    onDropStash(contextMenu.stashIndex!);
                    setContextMenu(null);
                  }}
                />
              </>
            )}
        </div>
      )}
    </aside>
  );
};

const RailIconBadge: React.FC<{
  icon: React.ReactNode;
  count: number;
  title: string;
  onClick: () => void;
}> = ({ icon, count, title, onClick }) => (
  <button
    onClick={onClick}
    title={`${title} (${count})`}
    className="flex flex-col items-center gap-0.5 w-full py-1 text-[#9599a8] hover:text-white hover:bg-[#2a2c35] transition-colors cursor-pointer"
  >
    {icon}
    <span className="text-[9.5px] font-semibold text-[#5f87d9] leading-none">
      {count}
    </span>
  </button>
);

const SectionHeader: React.FC<{
  icon: React.ReactNode;
  title: string;
  count: number;
  open: boolean;
  onToggle: () => void;
  actionTitle?: string;
  onAction?: () => void;
}> = ({ icon, title, count, open, onToggle, actionTitle, onAction }) => (
  <div className="px-2 py-1.5 flex items-center justify-between text-[10.5px] font-semibold tracking-wider text-[#9ea2b1] hover:text-white border-t border-[#2c2e38] first:border-t-0 group">
    <button
      onClick={onToggle}
      className="flex items-center gap-1.5 flex-1 text-left cursor-pointer"
    >
      {open ? (
        <ChevronDown className="w-3 h-3 text-[#7a7e8e]" />
      ) : (
        <ChevronRight className="w-3 h-3 text-[#7a7e8e]" />
      )}
      <span className="text-[#8e92a1]">{icon}</span>
      <span>{title}</span>
    </button>
    <div className="flex items-center gap-1.5">
      {onAction && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onAction();
          }}
          title={actionTitle}
          className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-[#343744] text-[#9ea2b1] hover:text-white cursor-pointer"
        >
          <Plus className="w-3 h-3" />
        </button>
      )}
      <span className="text-[11px] font-semibold text-[#5f87d9] min-w-[16px] text-right">
        {count}
      </span>
    </div>
  </div>
);

const MenuBtn: React.FC<{
  label: string;
  danger?: boolean;
  onClick: () => void;
}> = ({ label, danger, onClick }) => (
  <button
    onClick={onClick}
    className={`w-full px-3 py-1.5 text-left cursor-pointer truncate ${
      danger
        ? "text-[#f08088] hover:bg-[#49252a]"
        : "text-[#d8dae2] hover:bg-[#323542]"
    }`}
  >
    {label}
  </button>
);
