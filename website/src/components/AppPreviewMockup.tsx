import React, { useState } from "react";
import { Check, FolderGit2, GitBranch, Monitor, Pencil, Plus } from "lucide-react";

type WorkspaceId = "personal" | "work";

interface MockCommit {
  sha: string;
  branch?: { name: string; isHead?: boolean; isRemote?: boolean; color: string };
  lane: number;
  color: string;
  initials: string;
  summary: string;
  isMerge?: boolean;
  selected?: boolean;
}

const WORKSPACES: Record<
  WorkspaceId,
  {
    groupName: string;
    groupColor: string;
    githubUser: string;
    tabs: string[];
    activeTab: string;
    activeBranch: string;
    branches: { name: string; isHead?: boolean; ahead?: number; behind?: number }[];
    wipFiles: { name: string; dir: string; status: "M" | "A" }[];
    stagedFiles: { name: string; dir: string; status: "M" | "A" }[];
    commits: MockCommit[];
  }
> = {
  personal: {
    groupName: "Personal",
    groupColor: "#15a0bf",
    githubUser: "zackdu35",
    tabs: ["GITTRIDENT", "RUST-CLI", "PORTFOLIO"],
    activeTab: "GITTRIDENT",
    activeBranch: "main",
    branches: [
      { name: "main", isHead: true },
      { name: "feat/tab-groups", ahead: 3 },
      { name: "feat/hunk-diff", ahead: 1 },
      { name: "fix/watcher-debounce" },
    ],
    wipFiles: [
      { dir: "src/components/", name: "CommitGraph.tsx", status: "M" },
    ],
    stagedFiles: [
      { dir: "src-tauri/src/", name: "graph_layout.rs", status: "M" },
      { dir: "src-tauri/src/", name: "github.rs", status: "A" },
    ],
    commits: [
      {
        sha: "c308ee",
        branch: { name: "main", isHead: true, isRemote: true, color: "#15a0bf" },
        lane: 0,
        color: "#15a0bf",
        initials: "ZB",
        summary: "feat(github): add 1-click browser OAuth login & multi-account switcher",
        selected: true,
      },
      {
        sha: "29bea7",
        lane: 0,
        color: "#15a0bf",
        initials: "ZB",
        summary: "Merge branch 'feat/hunk-diff' into main",
        isMerge: true,
      },
      {
        sha: "bb2af1",
        branch: { name: "feat/hunk-diff", color: "#3a72d6" },
        lane: 1,
        color: "#3a72d6",
        initials: "ZB",
        summary: "feat(staging): add syntax-highlighted split diff & hunk staging",
      },
      {
        sha: "93a390",
        lane: 1,
        color: "#3a72d6",
        initials: "AL",
        summary: "test(rust): add 26 real-repo git2 & undo/redo integration tests",
      },
      {
        sha: "0384fe",
        branch: { name: "feat/tab-groups", color: "#9642c8" },
        lane: 2,
        color: "#9642c8",
        initials: "ZB",
        summary: "feat(workspaces): add color-coded workspace tab groups",
      },
      {
        sha: "4048f1",
        lane: 0,
        color: "#15a0bf",
        initials: "ZB",
        summary: "feat(engine): add Rust topological multi-rail DAG layout",
      },
    ],
  },
  work: {
    groupName: "Work",
    groupColor: "#9642c8",
    githubUser: "zchbouvy",
    tabs: ["MOBILE-SDK", "DESIGN-SYS"],
    activeTab: "MOBILE-SDK",
    activeBranch: "feat/custom-lock-screen",
    branches: [
      { name: "feat/custom-lock-screen", isHead: true, ahead: 2 },
      { name: "develop", behind: 1 },
      { name: "release/v7.45" },
      { name: "fix/ble-reconnect" },
    ],
    wipFiles: [
      { dir: "kit/src/test/", name: "LockScreenActionTest.kt", status: "M" },
      { dir: "kit/src/main/", name: "ImageUploadEvent.kt", status: "A" },
    ],
    stagedFiles: [
      { dir: "kit/src/main/", name: "LockScreenState.kt", status: "M" },
    ],
    commits: [
      {
        sha: "678b27",
        branch: {
          name: "feat/custom-lock...",
          isHead: true,
          color: "#15a0bf",
        },
        lane: 0,
        color: "#15a0bf",
        initials: "ZB",
        summary: "feat(device-kit): upload custom lock screen image chunk by chunk",
        selected: true,
      },
      {
        sha: "5cbd1c",
        lane: 0,
        color: "#15a0bf",
        initials: "ZB",
        summary: "feat(device-kit): initialize lock screen transfer state machine",
      },
      {
        sha: "a91f02",
        branch: { name: "develop", isRemote: true, color: "#3a72d6" },
        lane: 1,
        color: "#3a72d6",
        initials: "MK",
        summary: "refactor(design-system): unify focus states across inputs",
      },
      {
        sha: "8e2c11",
        branch: { name: "fix/ble-reconnect", color: "#9642c8" },
        lane: 2,
        color: "#9642c8",
        initials: "SR",
        summary: "fix(transport): retry transient BLE disconnect during handshake",
      },
      {
        sha: "41d0f9",
        lane: 1,
        color: "#3a72d6",
        initials: "MK",
        summary: "chore(ci): run multi-platform desktop unit tests on PRs",
      },
      {
        sha: "1b7e44",
        lane: 0,
        color: "#15a0bf",
        initials: "ZB",
        summary: "chore: bump SDK release build to 7.45.0",
      },
    ],
  },
};

export const AppPreviewMockup: React.FC = () => {
  const [wsId, setWsId] = useState<WorkspaceId>("personal");
  const ws = WORKSPACES[wsId];

  return (
    <div className="rounded-xl border border-[#323542] bg-[#1b1c22] shadow-[0_28px_90px_rgba(0,0,0,0.65)] overflow-hidden text-left select-none">
      {/* 1. Overlay Title + Workspace Tab Groups Bar */}
      <div className="h-9 bg-[#1e1f25] border-b border-[#141519] px-3 flex items-end justify-between text-[11px]">
        <div className="flex items-end gap-1.5 h-full pt-1.5 overflow-hidden">
          {/* macOS Traffic Lights */}
          <div className="flex items-center gap-1.5 self-center mr-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#ff5f57]" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#febc2e]" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#28c840]" />
          </div>

          {/* Interactive Tab Group Switcher */}
          <div className="flex items-center gap-1 self-center pr-2 mr-1 border-r border-[#32343f]">
            {(["personal", "work"] as WorkspaceId[]).map((id) => {
              const item = WORKSPACES[id];
              const active = id === wsId;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setWsId(id)}
                  className={`flex items-center gap-1.5 px-2 py-0.5 rounded text-[10.5px] transition-colors cursor-pointer ${
                    active
                      ? "bg-[#2e303a] text-white font-medium border border-[#424554]"
                      : "text-[#8e92a1] hover:text-white hover:bg-[#262831] border border-transparent"
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: item.groupColor }}
                  />
                  <span>{item.groupName}</span>
                  <span className="text-[9.5px] text-[#7c8192]">
                    {item.tabs.length}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Repo Tabs */}
          <div className="hidden sm:flex items-end gap-0.5 h-full">
            {ws.tabs.map((tab) => {
              const isActive = tab === ws.activeTab;
              return (
                <div
                  key={tab}
                  className={`flex items-center gap-1.5 px-2.5 h-[26px] rounded-t-[4px] relative text-[10px] tracking-wide ${
                    isActive
                      ? "bg-[#2b2d36] text-white font-semibold"
                      : "text-[#848897]"
                  }`}
                >
                  {isActive && (
                    <span
                      className="absolute top-0 left-0 right-0 h-[2px] rounded-t-[4px]"
                      style={{ backgroundColor: ws.groupColor }}
                    />
                  )}
                  <FolderGit2 className="w-3 h-3 opacity-80" />
                  <span>{tab}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Active GitHub Account Pill */}
        <div className="self-center flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#252730] text-[10.5px] text-[#d8dae2]">
          <span className="w-1.5 h-1.5 rounded-full bg-[#49b36b]" />
          <span className="font-medium">@{ws.githubUser}</span>
        </div>
      </div>

      {/* 2. Action Toolbar */}
      <div className="h-11 bg-[#2b2d36] border-b border-[#16171c] px-3 flex items-center justify-between text-[10px] text-[#aeb2c0]">
        <div className="flex items-center gap-2 min-w-0">
          <div className="leading-tight">
            <div className="text-[9px] text-[#858999]">repository</div>
            <div className="text-[11.5px] font-bold text-white truncate">
              {ws.activeTab}
            </div>
          </div>
          <span className="text-[#5e6270]">›</span>
          <div className="leading-tight">
            <div className="text-[9px] text-[#858999]">branch</div>
            <div className="text-[11.5px] font-medium text-[#e4e6ee] truncate max-w-[140px]">
              {ws.activeBranch}
            </div>
          </div>
        </div>

        <div className="hidden md:flex items-center gap-4 text-[10px]">
          {["Undo", "Redo", "Pull", "Push", "Branch", "Stash", "Pop", "Terminal"].map(
            (act) => (
              <div
                key={act}
                className="flex flex-col items-center gap-0.5 text-[#c8cbd6]"
              >
                <span className="text-[9.5px] text-[#969aa8]">{act}</span>
                <span className="w-3.5 h-[2px] rounded bg-[#d2d5de]/70" />
              </div>
            )
          )}
        </div>

        <div className="flex items-center gap-3 text-[9.5px] text-[#969aa8]">
          <span>Actions</span>
          <span>Search</span>
        </div>
      </div>

      {/* 3. Main 3-Pane Layout */}
      <div className="grid grid-cols-1 md:grid-cols-[175px_1fr_215px] min-h-[268px]">
        {/* Left Sidebar */}
        <div className="hidden md:flex flex-col bg-[#212228] border-r border-[#141519] py-2 text-[11px]">
          <div className="px-2.5 pb-1.5 flex items-center justify-between text-[10px] font-semibold tracking-wider text-[#9ea2b1]">
            <span>LOCAL</span>
            <span className="text-[#5f87d9]">{ws.branches.length}</span>
          </div>
          {ws.branches.map((b) => (
            <div
              key={b.name}
              className={`py-1 pr-2 flex items-center justify-between truncate ${
                b.isHead
                  ? "bg-[#2e4838] text-white font-medium pl-1.5"
                  : "text-[#b9bdc9] pl-3"
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {b.isHead ? (
                  <span className="w-3.5 h-3.5 rounded-[2px] bg-[#49b36b] text-[#0c1d12] flex items-center justify-center shrink-0">
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                ) : (
                  <GitBranch className="w-3 h-3 text-[#7e8292] shrink-0" />
                )}
                <span className="truncate">{b.name}</span>
              </div>
              {b.ahead && (
                <span className="text-[9.5px] text-[#8d91a0] font-mono-code">
                  {b.ahead}↑
                </span>
              )}
            </div>
          ))}

          <div className="mt-3 pt-2 border-t border-[#2c2e38] px-2.5 space-y-2 text-[10px] font-semibold tracking-wider text-[#8d91a0]">
            <div className="flex justify-between">
              <span>REMOTE</span>
              <span className="text-[#5f87d9]">12</span>
            </div>
            <div className="flex justify-between">
              <span>PULL REQUESTS</span>
              <span className="text-[#5f87d9]">2</span>
            </div>
            <div className="flex justify-between">
              <span>STASHES</span>
              <span className="text-[#5f87d9]">1</span>
            </div>
            <div className="flex justify-between">
              <span>TAGS</span>
              <span className="text-[#5f87d9]">4</span>
            </div>
          </div>
        </div>

        {/* Center 3-Column Commit Graph */}
        <div className="bg-[#1b1c22] flex flex-col min-w-0">
          <div className="h-6 bg-[#1e1f26] border-b border-[#2c2e38] flex items-center text-[9.5px] uppercase tracking-wider font-semibold text-[#7b7f8f]">
            <div className="w-[106px] sm:w-[116px] shrink-0 px-2">
              BRANCH / TAG
            </div>
            <div className="w-[74px] shrink-0 px-1">GRAPH</div>
            <div className="flex-1 px-2">COMMIT MESSAGE</div>
          </div>

          {/* // WIP Row */}
          <div className="h-[28px] flex items-center bg-[#1e2129] text-[11px]">
            <div className="w-[106px] sm:w-[116px] shrink-0" />
            <div className="w-[74px] shrink-0 h-full relative flex items-center">
              <div className="absolute left-[22px] right-0 top-[4px] bottom-[4px] bg-[#15a0bf]/30" />
              <svg width="74" height="28" className="relative z-10">
                <line
                  x1="16"
                  y1="21"
                  x2="16"
                  y2="28"
                  stroke="#15a0bf"
                  strokeWidth="2"
                  strokeDasharray="2.5 2.5"
                />
                <circle
                  cx="16"
                  cy="14"
                  r="6"
                  fill="#1b1c22"
                  stroke="#15a0bf"
                  strokeWidth="2"
                  strokeDasharray="3 2"
                />
              </svg>
            </div>
            <div className="flex-1 min-w-0 h-full flex items-center gap-2 px-2 relative">
              <span className="absolute left-0 top-[4px] bottom-[4px] w-[2px] bg-[#15a0bf] rounded-full" />
              <span className="px-1.5 py-0.5 rounded bg-[#14161b] text-[#9fa4b5] font-mono-code text-[10px]">
                // WIP
              </span>
              <span className="inline-flex items-center gap-1 text-[10.5px] text-[#d8dae2]">
                <Pencil className="w-2.5 h-2.5 text-[#e5993b]" />
                {ws.wipFiles.length + ws.stagedFiles.length}
              </span>
            </div>
          </div>

          {/* Commit Rows */}
          {ws.commits.map((c, idx) => {
            const cx = 16 + c.lane * 18;
            return (
              <div
                key={c.sha}
                className={`h-[30px] flex items-center text-[11px] ${
                  c.selected ? "bg-[#22354a]" : ""
                }`}
              >
                {/* Branch/Tag Col */}
                <div className="w-[106px] sm:w-[116px] shrink-0 px-1.5 flex justify-end">
                  {c.branch && (
                    <div
                      style={{
                        backgroundColor: `${c.branch.color}38`,
                        borderColor: `${c.branch.color}aa`,
                      }}
                      className="h-[18px] max-w-full px-1.5 rounded-[3px] border flex items-center gap-1 text-[9.5px] font-medium text-white truncate"
                    >
                      {c.branch.isHead && (
                        <Check className="w-2.5 h-2.5 shrink-0 stroke-[2.5]" />
                      )}
                      <span className="truncate">{c.branch.name}</span>
                      <Monitor className="w-2.5 h-2.5 shrink-0 opacity-80" />
                    </div>
                  )}
                </div>

                {/* SVG Rails + Avatar Node */}
                <div className="w-[74px] shrink-0 h-full relative">
                  <div
                    style={{
                      left: `${cx + 8}px`,
                      backgroundColor: c.selected
                        ? `${c.color}40`
                        : "rgba(255,255,255,0.03)",
                    }}
                    className="absolute right-0 top-[5px] bottom-[5px]"
                  />
                  <svg width="74" height="30" className="block relative z-0">
                    {/* Primary Rail 0 */}
                    <line
                      x1="16"
                      y1="0"
                      x2="16"
                      y2={idx === ws.commits.length - 1 ? 15 : 30}
                      stroke="#15a0bf"
                      strokeWidth="2.2"
                    />
                    {/* Branch curves for lanes 1 & 2 */}
                    {idx === 1 && (
                      <path
                        d="M 16 15 C 16 23, 34 23, 34 30"
                        fill="none"
                        stroke="#3a72d6"
                        strokeWidth="2.2"
                      />
                    )}
                    {idx >= 2 && idx <= 4 && (
                      <line
                        x1="34"
                        y1="0"
                        x2="34"
                        y2={idx === 4 ? 15 : 30}
                        stroke="#3a72d6"
                        strokeWidth="2.2"
                      />
                    )}
                    {idx === 4 && (
                      <path
                        d="M 34 15 C 34 23, 16 23, 16 30"
                        fill="none"
                        stroke="#3a72d6"
                        strokeWidth="2.2"
                      />
                    )}
                    {idx === 3 && (
                      <path
                        d="M 34 15 C 34 23, 52 23, 52 30"
                        fill="none"
                        stroke="#9642c8"
                        strokeWidth="2.2"
                      />
                    )}
                    {idx === 4 && (
                      <path
                        d="M 52 0 L 52 15 C 52 24, 16 24, 16 30"
                        fill="none"
                        stroke="#9642c8"
                        strokeWidth="2.2"
                      />
                    )}
                  </svg>

                  {/* Circular Ringed Avatar Node */}
                  <div
                    style={{
                      left: `${cx - 8}px`,
                      top: "7px",
                      borderColor: c.color,
                    }}
                    className="absolute w-4 h-4 rounded-full border-2 bg-[#1e2028] flex items-center justify-center text-[6.5px] font-bold text-[#e6e8f0] z-10"
                  >
                    {c.isMerge ? (
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: c.color }}
                      />
                    ) : (
                      c.initials
                    )}
                  </div>
                </div>

                {/* Commit Message */}
                <div className="flex-1 min-w-0 h-full flex items-center px-2 relative">
                  <span
                    style={{ backgroundColor: c.color }}
                    className="absolute left-0 top-[4px] bottom-[4px] w-[2px] rounded-full"
                  />
                  <span className="truncate text-[#d5d8e2]">{c.summary}</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Staging Panel */}
        <div className="hidden md:flex flex-col bg-[#22232a] border-l border-[#141519] text-[10.5px]">
          <div className="px-2.5 py-2 bg-[#24262f] border-b border-[#31333e] flex items-center gap-1.5">
            <span className="px-1.5 py-0.5 rounded bg-[#1e4049] border border-[#2d7e8d] text-[#a5eef9] text-[10px] truncate">
              {ws.activeBranch}
            </span>
          </div>

          <div className="p-2 space-y-1 border-b border-[#2e303b]">
            <div className="flex items-center justify-between text-[#cfd2dc] font-medium">
              <span>Unstaged ({ws.wipFiles.length})</span>
              <span className="px-1.5 py-0.5 rounded bg-[#243d2d] border border-[#428458] text-[#daf5e1] text-[9.5px]">
                Stage All
              </span>
            </div>
            {ws.wipFiles.map((f) => (
              <div key={f.name} className="flex items-center gap-1 truncate pt-0.5">
                {f.status === "A" ? (
                  <Plus className="w-3 h-3 text-[#52b870] shrink-0" />
                ) : (
                  <Pencil className="w-2.5 h-2.5 text-[#e5993b] shrink-0" />
                )}
                <span className="text-[#7c8090] truncate">{f.dir}</span>
                <span className="text-[#ebedf4] font-medium truncate">
                  {f.name}
                </span>
              </div>
            ))}
          </div>

          <div className="p-2 space-y-1 flex-1 border-b border-[#2e303b]">
            <div className="flex items-center justify-between text-[#cfd2dc] font-medium">
              <span>Staged ({ws.stagedFiles.length})</span>
              <span className="px-1.5 py-0.5 rounded bg-[#4c2227] border border-[#9a3f4a] text-[#fad8db] text-[9.5px]">
                Unstage
              </span>
            </div>
            {ws.stagedFiles.map((f) => (
              <div key={f.name} className="flex items-center gap-1 truncate pt-0.5">
                {f.status === "A" ? (
                  <Plus className="w-3 h-3 text-[#52b870] shrink-0" />
                ) : (
                  <Pencil className="w-2.5 h-2.5 text-[#e5993b] shrink-0" />
                )}
                <span className="text-[#7c8090] truncate">{f.dir}</span>
                <span className="text-[#ebedf4] font-medium truncate">
                  {f.name}
                </span>
              </div>
            ))}
          </div>

          <div className="p-2 bg-[#202128] space-y-1.5">
            <div className="px-2 py-1.5 rounded bg-[#18191e] border border-[#353844] text-[#7c8090] text-[10px]">
              Commit summary
            </div>
            <div className="py-1.5 rounded bg-[#285a3b] border border-[#489b67] text-center text-[#ebfff1] font-semibold text-[10px]">
              Commit changes ({ws.stagedFiles.length})
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Hint Strip */}
      <div className="h-6 bg-[#1e1f26] border-t border-[#141519] px-3 flex items-center justify-between text-[10px] text-[#7f8393]">
        <span>
          Try clicking <strong className="text-[#d8dae2]">Personal</strong> or{" "}
          <strong className="text-[#d8dae2]">Work</strong> in the tab bar above
        </span>
        <span className="font-mono-code">0.1.0</span>
      </div>
    </div>
  );
};
