import React, { useState } from "react";
import {
  FolderGit2,
  Plus,
  Trash2,
  Edit3,
  X,
  ArrowRightLeft,
  ChevronDown,
  Minus,
  Square,
} from "lucide-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { GitHubIcon } from "./GitHubIcon";
import { isMacPlatform, isWindowsPlatform } from "../api";
import type { GitHubAuthStatus, RepoTab, TabGroup, WorkspaceState } from "../types";

const GROUP_COLORS = [
  "#2ab3c6",
  "#5b7cfa",
  "#b558f6",
  "#49b36b",
  "#e5993b",
  "#e05d7b",
  "#d9b44a",
  "#34b89a",
];

interface Props {
  workspace: WorkspaceState;
  githubStatus: GitHubAuthStatus;
  onSelectGroup: (groupId: string) => void;
  onCreateGroup: (name: string, color: string) => void;
  onUpdateGroup: (groupId: string, name: string, color: string) => void;
  onDeleteGroup: (groupId: string) => void;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onMoveTabToGroup: (tabId: string, targetGroupId: string) => void;
  onOpenLocalRepoDialog: () => void;
  onOpenGithubModal: (tab: "account" | "clone" | "pr") => void;
}

export const TabGroupsBar: React.FC<Props> = ({
  workspace,
  githubStatus,
  onSelectGroup,
  onCreateGroup,
  onUpdateGroup,
  onDeleteGroup,
  onSelectTab,
  onCloseTab,
  onMoveTabToGroup,
  onOpenLocalRepoDialog,
  onOpenGithubModal,
}) => {
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupColor, setGroupColor] = useState(GROUP_COLORS[0]);
  const [editingGroup, setEditingGroup] = useState<TabGroup | null>(null);
  const [tabContextMenu, setTabContextMenu] = useState<{
    x: number;
    y: number;
    tab: RepoTab;
  } | null>(null);
  const [groupContextMenu, setGroupContextMenu] = useState<{
    x: number;
    y: number;
    group: TabGroup;
  } | null>(null);

  const activeGroup =
    workspace.groups.find((g) => g.id === workspace.activeGroupId) ||
    workspace.groups[0];

  const groupTabs = workspace.tabs.filter(
    (t) => t.groupId === workspace.activeGroupId
  );

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    onCreateGroup(groupName.trim(), groupColor);
    setGroupName("");
    setShowNewGroup(false);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGroup || !editingGroup.name.trim()) return;
    onUpdateGroup(editingGroup.id, editingGroup.name.trim(), editingGroup.color);
    setEditingGroup(null);
  };

  return (
    <div
      data-tauri-drag-region
      className={`h-[38px] bg-[#1e1f25] border-b border-[#141519] flex items-end justify-between pr-2 gap-2 text-[11.5px] relative z-30 select-none ${
        isMacPlatform ? "pl-[78px]" : "pl-2"
      }`}
      onClick={() => {
        setTabContextMenu(null);
        setGroupContextMenu(null);
      }}
    >
      {/* Left: Workspace Group Selector Pills + Repo Tabs */}
      <div
        data-tauri-drag-region
        className="flex items-end gap-1 min-w-0 flex-1 overflow-x-auto no-scrollbar h-full pt-1.5"
      >
        {/* Workspace Group Pills */}
        <div className="flex items-center gap-1 self-center pr-1.5 mr-0.5 border-r border-[#32343f] shrink-0">
          {workspace.groups.map((grp) => {
            const isActive = grp.id === workspace.activeGroupId;
            const count = workspace.tabs.filter((t) => t.groupId === grp.id).length;
            return (
              <button
                key={grp.id}
                onClick={() => onSelectGroup(grp.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setTabContextMenu(null);
                  setGroupContextMenu({ x: e.clientX, y: e.clientY, group: grp });
                }}
                className={`flex items-center gap-1.5 px-2 py-[3px] rounded text-[11px] transition-colors cursor-pointer ${
                  isActive
                    ? "bg-[#2e303a] text-white font-medium border border-[#424554]"
                    : "text-[#8e92a1] hover:text-[#d8dae2] hover:bg-[#262831] border border-transparent"
                }`}
                title={`Groupe "${grp.name}" (${count} dépôt${count > 1 ? "s" : ""}) — Clic droit pour éditer`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: grp.color }}
                />
                <span className="truncate max-w-[90px]">{grp.name}</span>
                {count > 0 && (
                  <span className="text-[10px] text-[#7c8192]">{count}</span>
                )}
              </button>
            );
          })}
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowNewGroup((v) => !v);
            }}
            className="p-1 rounded text-[#7c8192] hover:text-white hover:bg-[#2a2c35] transition-colors cursor-pointer"
            title="Nouveau groupe d'onglets"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>

        {/* Flat Attached Repo Tabs */}
        <div className="flex items-end gap-0.5 min-w-0 overflow-x-auto no-scrollbar h-full">
          {groupTabs.map((tab) => {
            const isTabActive = tab.id === workspace.activeTabId;
            return (
              <div
                key={tab.id}
                onClick={() => onSelectTab(tab.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setGroupContextMenu(null);
                  setTabContextMenu({ x: e.clientX, y: e.clientY, tab });
                }}
                className={`group flex items-center gap-2 pl-3 pr-2 h-[30px] rounded-t-[5px] transition-colors cursor-pointer shrink-0 max-w-[190px] relative ${
                  isTabActive
                    ? "bg-[#2b2d36] text-white font-semibold"
                    : "bg-transparent text-[#8c909f] hover:bg-[#252730] hover:text-[#d2d5df]"
                }`}
                title={`${tab.path}\nClic droit pour déplacer dans un autre groupe`}
              >
                {isTabActive && activeGroup && (
                  <span
                    className="absolute top-0 left-0 right-0 h-[2px] rounded-t-[5px]"
                    style={{ backgroundColor: activeGroup.color }}
                  />
                )}
                <FolderGit2
                  className="w-3.5 h-3.5 shrink-0"
                  style={{
                    color: isTabActive ? "#d8dae2" : "#707484",
                  }}
                />
                <span className="truncate uppercase tracking-wide text-[11px]">
                  {tab.name}
                </span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                  className={`rounded p-0.5 transition-opacity cursor-pointer hover:bg-[#3a3d49] ${
                    isTabActive
                      ? "opacity-75 hover:opacity-100"
                      : "opacity-0 group-hover:opacity-80"
                  }`}
                  title="Fermer l'onglet"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}

          <button
            onClick={onOpenLocalRepoDialog}
            className="h-[26px] w-[26px] mb-[2px] ml-0.5 rounded flex items-center justify-center text-[#8c909f] hover:text-white hover:bg-[#2b2d36] transition-colors shrink-0 cursor-pointer"
            title={`Ouvrir un dépôt dans "${activeGroup?.name || "ce groupe"}"`}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Flexible draggable empty gap inside tab strip */}
        <div data-tauri-drag-region className="flex-1 h-full min-w-[24px]" />
      </div>

      {/* Right: Profile / GitHub Switcher + Windows Native-style Controls */}
      <div className="flex items-center gap-1 self-center shrink-0">
        <button
          onClick={() =>
            onOpenGithubModal(githubStatus.connected ? "clone" : "account")
          }
          className="flex items-center gap-1.5 px-2 py-1 rounded hover:bg-[#2a2c35] text-[11px] text-[#c7cad5] transition-colors cursor-pointer"
          title={
            githubStatus.connected
              ? `GitHub connecté : @${githubStatus.username} — Cliquer pour cloner ou gérer`
              : "Connecter GitHub"
          }
        >
          <GitHubIcon className="w-3.5 h-3.5 text-[#c7cad5]" />
          {githubStatus.connected ? (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-[#49b36b]" />
              <span className="font-medium text-[#e2e4ec]">
                {githubStatus.username}
              </span>
            </>
          ) : (
            <span className="text-[#969aa8]">GitHub</span>
          )}
          <ChevronDown className="w-3 h-3 text-[#7e8291]" />
        </button>

        {isWindowsPlatform && (
          <div className="flex items-center ml-1 pl-1 border-l border-[#32343f]">
            <button
              onClick={() => getCurrentWindow().minimize()}
              className="w-8 h-7 flex items-center justify-center rounded hover:bg-[#2f323d] text-[#a5a9b7] hover:text-white cursor-pointer"
              title="Réduire"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => getCurrentWindow().toggleMaximize()}
              className="w-8 h-7 flex items-center justify-center rounded hover:bg-[#2f323d] text-[#a5a9b7] hover:text-white cursor-pointer"
              title="Agrandir / Restaurer"
            >
              <Square className="w-3 h-3" />
            </button>
            <button
              onClick={() => getCurrentWindow().close()}
              className="w-8 h-7 flex items-center justify-center rounded hover:bg-[#c42b1c] text-[#a5a9b7] hover:text-white cursor-pointer"
              title="Fermer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Popover: Create New Tab Group */}
      {showNewGroup && (
        <form
          onSubmit={handleCreateSubmit}
          onClick={(e) => e.stopPropagation()}
          className="absolute top-9 left-4 bg-[#252730] border border-[#3c3f4d] rounded-md shadow-2xl p-3 w-64 z-50"
        >
          <div className="text-xs font-semibold text-white mb-2">
            Nouveau groupe d'onglets
          </div>
          <input
            autoFocus
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="Ex: Perso, Pro, Clients..."
            className="w-full px-2.5 py-1.5 rounded bg-[#17181d] border border-[#353844] text-white text-xs focus:outline-none focus:border-[#4b83d6] mb-2.5"
          />
          <div className="flex items-center gap-1.5 mb-3">
            {GROUP_COLORS.map((c) => (
              <button
                type="button"
                key={c}
                onClick={() => setGroupColor(c)}
                className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                  groupColor === c ? "scale-120 ring-2 ring-white" : "opacity-80"
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setShowNewGroup(false)}
              className="px-2.5 py-1 rounded text-[#9fa3b2] hover:bg-[#313440] cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-3 py-1 rounded bg-[#2d5a3f] border border-[#458a5f] text-[#e6f9ed] font-semibold hover:brightness-110 cursor-pointer"
            >
              Créer
            </button>
          </div>
        </form>
      )}

      {/* Popover: Edit Group */}
      {editingGroup && (
        <form
          onSubmit={handleEditSubmit}
          onClick={(e) => e.stopPropagation()}
          className="absolute top-9 left-4 bg-[#252730] border border-[#3c3f4d] rounded-md shadow-2xl p-3 w-64 z-50"
        >
          <div className="text-xs font-semibold text-white mb-2">
            Modifier le groupe
          </div>
          <input
            autoFocus
            value={editingGroup.name}
            onChange={(e) =>
              setEditingGroup({ ...editingGroup, name: e.target.value })
            }
            className="w-full px-2.5 py-1.5 rounded bg-[#17181d] border border-[#353844] text-white text-xs focus:outline-none focus:border-[#4b83d6] mb-2.5"
          />
          <div className="flex items-center gap-1.5 mb-3">
            {GROUP_COLORS.map((c) => (
              <button
                type="button"
                key={c}
                onClick={() => setEditingGroup({ ...editingGroup, color: c })}
                className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                  editingGroup.color === c
                    ? "scale-120 ring-2 ring-white"
                    : "opacity-80"
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setEditingGroup(null)}
              className="px-2.5 py-1 rounded text-[#9fa3b2] hover:bg-[#313440] cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-3 py-1 rounded bg-[#2d5a3f] border border-[#458a5f] text-[#e6f9ed] font-semibold cursor-pointer"
            >
              Enregistrer
            </button>
          </div>
        </form>
      )}

      {/* Group Context Menu */}
      {groupContextMenu && (
        <div
          style={{ top: groupContextMenu.y, left: groupContextMenu.x }}
          onClick={(e) => e.stopPropagation()}
          className="fixed bg-[#252730] border border-[#3c3f4d] rounded shadow-2xl py-1 w-48 z-50 text-xs"
        >
          <button
            onClick={() => {
              setEditingGroup(groupContextMenu.group);
              setGroupContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#323542] flex items-center gap-2 text-[#d8dae2] cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5 text-[#5b8ef7]" />
            Renommer / Couleur...
          </button>
          {workspace.groups.length > 1 && (
            <button
              onClick={() => {
                onDeleteGroup(groupContextMenu.group.id);
                setGroupContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#49252a] flex items-center gap-2 text-[#f08088] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Supprimer ce groupe
            </button>
          )}
        </div>
      )}

      {/* Tab Context Menu */}
      {tabContextMenu && (
        <div
          style={{ top: tabContextMenu.y, left: tabContextMenu.x }}
          onClick={(e) => e.stopPropagation()}
          className="fixed bg-[#252730] border border-[#3c3f4d] rounded shadow-2xl py-1 w-56 z-50 text-xs"
        >
          <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-[#888c9b] flex items-center gap-1.5">
            <ArrowRightLeft className="w-3 h-3" />
            Déplacer vers un groupe
          </div>
          {workspace.groups
            .filter((g) => g.id !== tabContextMenu.tab.groupId)
            .map((grp) => (
              <button
                key={grp.id}
                onClick={() => {
                  onMoveTabToGroup(tabContextMenu.tab.id, grp.id);
                  setTabContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#323542] flex items-center gap-2 text-[#d8dae2] cursor-pointer"
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: grp.color }}
                />
                {grp.name}
              </button>
            ))}
          <div className="my-1 border-t border-[#343744]" />
          <button
            onClick={() => {
              onCloseTab(tabContextMenu.tab.id);
              setTabContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#49252a] flex items-center gap-2 text-[#f08088] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Fermer l'onglet
          </button>
        </div>
      )}
    </div>
  );
};
