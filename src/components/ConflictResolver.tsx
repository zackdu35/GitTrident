import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Code2,
  Save,
  X,
} from "lucide-react";
import type { ConflictFileContent } from "../types";

interface Props {
  file: ConflictFileContent | null;
  filePath: string;
  loading: boolean;
  busy: boolean;
  onClose: () => void;
  onResolveBlock: (
    conflictIndex: number,
    choice: "ours" | "theirs" | "both_ours_first" | "both_theirs_first"
  ) => void;
  onUseWholeFile: (strategy: "ours" | "theirs" | "mark_resolved") => void;
  onSaveManualContent: (content: string, markResolved: boolean) => void;
}

export const ConflictResolver: React.FC<Props> = ({
  file,
  filePath,
  loading,
  busy,
  onClose,
  onResolveBlock,
  onUseWholeFile,
  onSaveManualContent,
}) => {
  const [manualMode, setManualMode] = useState(false);
  const [draftText, setDraftText] = useState("");

  useEffect(() => {
    setManualMode(false);
  }, [filePath]);

  useEffect(() => {
    if (file) {
      setDraftText(file.rawContent);
    }
  }, [file]);

  const parts = filePath.split("/");
  const fileName = parts[parts.length - 1];
  const dirPath = parts.slice(0, -1).join("/");
  const remaining = file?.conflictCount ?? 0;

  return (
    <div className="flex-1 flex flex-col bg-[#1b1c22] min-w-0 h-full select-text">
      {/* Header Bar 1: File Path + Whole-File Quick Actions + Close */}
      <div className="h-[38px] px-3 bg-[#24262f] border-b border-[#141519] flex items-center justify-between gap-2 shrink-0 select-none">
        <div className="flex items-center gap-2 min-w-0 text-xs">
          <AlertTriangle className="w-3.5 h-3.5 text-[#f0a846] shrink-0" />
          <div className="truncate">
            {dirPath && <span className="text-[#888c9b]">{dirPath}/</span>}
            <span className="text-white font-semibold">{fileName}</span>
          </div>
          {file && !file.isBinary && (
            <span
              className={`px-2 py-0.5 rounded-[3px] text-[10.5px] font-semibold border shrink-0 ${
                remaining > 0
                  ? "bg-[#4a321a] border-[#b87b2e] text-[#f7c574]"
                  : "bg-[#1f422c] border-[#3d8b59] text-[#a7f3c2]"
              }`}
            >
              {remaining > 0
                ? `${remaining} conflict${remaining > 1 ? "s" : ""} remaining`
                : "All conflicts resolved"}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            disabled={busy}
            onClick={() => onUseWholeFile("ours")}
            className="px-2 py-[3px] rounded-[3px] bg-[#1a3945] hover:bg-[#224b5a] border border-[#2f7b92] text-[#a5eef9] text-[11px] font-medium cursor-pointer disabled:opacity-40"
            title="Keep current branch version for the entire file and stage"
          >
            Use Current (Ours)
          </button>
          <button
            disabled={busy}
            onClick={() => onUseWholeFile("theirs")}
            className="px-2 py-[3px] rounded-[3px] bg-[#362146] hover:bg-[#482c5e] border border-[#7c46a8] text-[#e6c4ff] text-[11px] font-medium cursor-pointer disabled:opacity-40"
            title="Keep incoming branch version for the entire file and stage"
          >
            Use Incoming (Theirs)
          </button>

          {file && !file.isBinary && (
            <button
              disabled={busy}
              onClick={() => setManualMode((v) => !v)}
              className={`px-2 py-[3px] rounded-[3px] border text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                manualMode
                  ? "bg-[#2b426d] border-[#5179c4] text-white"
                  : "bg-[#2a2c36] hover:bg-[#353845] border-[#3e4150] text-[#cfd3df]"
              }`}
              title="Toggle manual raw text editor"
            >
              <Code2 className="w-3 h-3" />
              <span>{manualMode ? "Visual View" : "Edit Manually"}</span>
            </button>
          )}

          {file && !file.isBinary && !manualMode && (
            <button
              disabled={busy || remaining > 0}
              onClick={() => onUseWholeFile("mark_resolved")}
              className={`px-2.5 py-[3px] rounded-[3px] border text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                remaining === 0 && !busy
                  ? "bg-[#285a3b] hover:bg-[#316e48] border-[#489b67] text-[#ebfff1] cursor-pointer"
                  : "bg-[#232f28] border-[#35483d] text-[#6d8777] cursor-not-allowed"
              }`}
              title={
                remaining > 0
                  ? "Resolve all conflict blocks before marking as resolved"
                  : "Stage resolved file"
              }
            >
              <Check className="w-3 h-3 stroke-[2.5]" />
              <span>Mark Resolved</span>
            </button>
          )}

          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-[#353846] text-[#9fa3b2] hover:text-white cursor-pointer"
            title="Close conflict resolver (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-auto bg-[#1b1c22]">
        {loading ? (
          <div className="p-8 text-center text-xs text-[#8d91a0]">
            Loading conflict markers...
          </div>
        ) : !file ? (
          <div className="p-8 text-center text-xs text-[#8d91a0]">
            Unable to load conflict details for this file.
          </div>
        ) : file.isBinary ? (
          <div className="h-full flex items-center justify-center p-8">
            <div className="max-w-md w-full bg-[#21222a] border border-[#343746] rounded-xl p-6 text-center space-y-4">
              <AlertTriangle className="w-8 h-8 text-[#f0a846] mx-auto" />
              <div>
                <h3 className="text-sm font-bold text-white">
                  Binary File Conflict
                </h3>
                <p className="text-xs text-[#9aa0b0] mt-1">
                  This binary file cannot be merged line-by-line. Choose which version to keep:
                </p>
              </div>
              <div className="flex items-center justify-center gap-3 pt-1">
                <button
                  disabled={busy}
                  onClick={() => onUseWholeFile("ours")}
                  className="px-3.5 py-2 rounded bg-[#1a3945] hover:bg-[#224b5a] border border-[#2f7b92] text-[#a5eef9] text-xs font-semibold cursor-pointer"
                >
                  Keep Current (Ours)
                </button>
                <button
                  disabled={busy}
                  onClick={() => onUseWholeFile("theirs")}
                  className="px-3.5 py-2 rounded bg-[#362146] hover:bg-[#482c5e] border border-[#7c46a8] text-[#e6c4ff] text-xs font-semibold cursor-pointer"
                >
                  Keep Incoming (Theirs)
                </button>
              </div>
            </div>
          </div>
        ) : manualMode ? (
          <div className="h-full flex flex-col p-3 gap-2.5">
            <div className="flex items-center justify-between text-xs text-[#9ea3b2] select-none">
              <span>
                Edit the resolved file directly below. Remove all{" "}
                <code className="text-[#f0a846]">&lt;&lt;&lt;&lt;&lt;&lt;&lt;</code>{" "}
                conflict markers before staging.
              </span>
              <div className="flex items-center gap-2">
                <button
                  disabled={busy}
                  onClick={() => onSaveManualContent(draftText, false)}
                  className="px-2.5 py-1 rounded bg-[#2a2d38] hover:bg-[#353948] border border-[#424656] text-white text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3 h-3" />
                  <span>Save Draft</span>
                </button>
                <button
                  disabled={busy}
                  onClick={() => onSaveManualContent(draftText, true)}
                  className="px-2.5 py-1 rounded bg-[#285a3b] hover:bg-[#316e48] border border-[#489b67] text-white text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Save &amp; Mark Resolved</span>
                </button>
              </div>
            </div>
            <textarea
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              spellCheck={false}
              className="flex-1 w-full p-3 rounded bg-[#14151a] border border-[#323544] focus:border-[#4b83d6] focus:outline-none font-mono-code text-[12px] leading-[20px] text-[#e0e3ec] resize-none"
            />
          </div>
        ) : (
          <div className="p-3 space-y-2 font-mono-code text-[12px] leading-[20px]">
            {remaining === 0 && (
              <div className="mb-3 px-3.5 py-2.5 rounded-lg bg-[#1d3828] border border-[#3b8555] flex items-center justify-between gap-3 font-sans text-xs select-none">
                <div className="flex items-center gap-2 text-[#c8f7d8]">
                  <CheckCircle2 className="w-4 h-4 text-[#4ad17d] shrink-0" />
                  <span>
                    All conflict markers in <strong>{fileName}</strong> are resolved. Stage this file to mark it resolved.
                  </span>
                </div>
                <button
                  disabled={busy}
                  onClick={() => onUseWholeFile("mark_resolved")}
                  className="px-3 py-1 rounded bg-[#285a3b] hover:bg-[#316e48] border border-[#489b67] text-white text-[11.5px] font-semibold shrink-0 cursor-pointer"
                >
                  Mark Resolved &amp; Stage
                </button>
              </div>
            )}

            {file.segments.map((seg, segIdx) => {
              if (seg.kind === "context") {
                return (
                  <div
                    key={`ctx-${segIdx}`}
                    className="rounded border border-[#252732] bg-[#181920] overflow-x-auto"
                  >
                    {seg.lines.map((line, lIdx) => (
                      <div
                        key={lIdx}
                        className="px-3 whitespace-pre text-[#b5bac8] hover:bg-[#20222b]"
                      >
                        {line || " "}
                      </div>
                    ))}
                  </div>
                );
              }

              const cIdx = seg.index ?? 0;
              return (
                <div
                  key={`conflict-${segIdx}`}
                  className="rounded-lg border border-[#b57a2e]/70 bg-[#191a21] overflow-hidden shadow-lg"
                >
                  {/* Block Action Header */}
                  <div className="px-3 py-1.5 bg-[#2a231c] border-b border-[#5e4422] flex flex-wrap items-center justify-between gap-2 font-sans text-[11px] select-none">
                    <div className="flex items-center gap-2 font-semibold text-[#f5c06f]">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>Conflict #{cIdx + 1}</span>
                      <span className="text-[#9fa3b2] font-normal">
                        ({seg.oursLabel || "HEAD"} vs {seg.theirsLabel || "Incoming"})
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        disabled={busy}
                        onClick={() => onResolveBlock(cIdx, "ours")}
                        className="px-2 py-0.5 rounded bg-[#183b47] hover:bg-[#204e5e] border border-[#2b829c] text-[#9bebff] font-semibold cursor-pointer disabled:opacity-40"
                      >
                        Accept Current
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => onResolveBlock(cIdx, "theirs")}
                        className="px-2 py-0.5 rounded bg-[#39224a] hover:bg-[#4c2e63] border border-[#8a4ebb] text-[#eacbff] font-semibold cursor-pointer disabled:opacity-40"
                      >
                        Accept Incoming
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => onResolveBlock(cIdx, "both_ours_first")}
                        className="px-2 py-0.5 rounded bg-[#233d2e] hover:bg-[#2e523d] border border-[#428f5e] text-[#c3f5d4] font-semibold cursor-pointer disabled:opacity-40"
                      >
                        Accept Both
                      </button>
                    </div>
                  </div>

                  {/* Current (Ours) Section */}
                  <div className="border-b border-[#2b2e3a]">
                    <div className="px-3 py-0.5 bg-[#152d36] text-[#66dcf5] font-sans text-[10px] font-bold uppercase tracking-wider select-none">
                      Current Change — {seg.oursLabel || "HEAD"}
                    </div>
                    <div className="bg-[#15252c]/70 overflow-x-auto">
                      {seg.oursLines.length === 0 ? (
                        <div className="px-3 py-1 text-[11px] italic text-[#6d8590]">
                          (empty)
                        </div>
                      ) : (
                        seg.oursLines.map((l, idx) => (
                          <div
                            key={idx}
                            className="px-3 whitespace-pre text-[#d7f4fc]"
                          >
                            {l || " "}
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Optional Common Ancestor Base Section (diff3) */}
                  {seg.baseLines.length > 0 && (
                    <div className="border-b border-[#2b2e3a]">
                      <div className="px-3 py-0.5 bg-[#23252f] text-[#9599aa] font-sans text-[10px] font-bold uppercase tracking-wider select-none">
                        Common Ancestor (Base)
                      </div>
                      <div className="bg-[#1c1d24] overflow-x-auto">
                        {seg.baseLines.map((l, idx) => (
                          <div
                            key={idx}
                            className="px-3 whitespace-pre text-[#8b90a0]"
                          >
                            {l || " "}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Incoming (Theirs) Section */}
                  <div>
                    <div className="px-3 py-0.5 bg-[#2d1c3a] text-[#d59eff] font-sans text-[10px] font-bold uppercase tracking-wider select-none">
                      Incoming Change — {seg.theirsLabel || "Incoming"}
                    </div>
                    <div className="bg-[#25192f]/75 overflow-x-auto">
                      {seg.theirsLines.length === 0 ? (
                        <div className="px-3 py-1 text-[11px] italic text-[#967da8]">
                          (empty)
                        </div>
                      ) : (
                        seg.theirsLines.map((l, idx) => (
                          <div
                            key={idx}
                            className="px-3 whitespace-pre text-[#f2e2ff]"
                          >
                            {l || " "}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
