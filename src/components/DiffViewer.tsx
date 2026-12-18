import React, { useMemo, useRef, useState } from "react";
import {
  X,
  Columns2,
  AlignJustify,
  Pencil,
  Plus,
  Minus,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import type { DiffHunk, DiffLine, FileDiff, SelectedFileTarget } from "../types";

interface Props {
  diff: FileDiff | null;
  target: SelectedFileTarget;
  loading: boolean;
  onClose: () => void;
  onApplyHunk: (patch: string, action: "stage" | "unstage" | "discard") => void;
  onStageWholeFile: (path: string) => void;
  onUnstageWholeFile: (path: string) => void;
}

interface SplitPair {
  left: DiffLine | null;
  right: DiffLine | null;
}

function buildSplitRows(lines: DiffLine[]): SplitPair[] {
  const rows: SplitPair[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.origin === "\\") {
      i++;
      continue;
    }
    if (line.origin === " ") {
      rows.push({ left: line, right: line });
      i++;
    } else if (line.origin === "-") {
      const dels: DiffLine[] = [];
      while (i < lines.length && lines[i].origin === "-") {
        dels.push(lines[i]);
        i++;
      }
      const adds: DiffLine[] = [];
      while (i < lines.length && lines[i].origin === "+") {
        adds.push(lines[i]);
        i++;
      }
      const maxLen = Math.max(dels.length, adds.length);
      for (let k = 0; k < maxLen; k++) {
        rows.push({
          left: dels[k] || null,
          right: adds[k] || null,
        });
      }
    } else if (line.origin === "+") {
      rows.push({ left: null, right: line });
      i++;
    } else {
      i++;
    }
  }
  return rows;
}

// Lightweight zero-dependency syntax tokenizer for readable IDE-like diffs (Rust, TS/JS, Kotlin, Swift, Python, JSON...)
const KEYWORDS = new Set([
  "import", "export", "from", "const", "let", "var", "function", "return",
  "if", "else", "for", "while", "switch", "case", "break", "continue",
  "async", "await", "try", "catch", "throw", "new", "class", "interface",
  "type", "enum", "extends", "implements", "public", "private", "protected",
  "static", "readonly", "override", "val", "fun", "object", "package",
  "fn", "pub", "struct", "impl", "trait", "mod", "use", "match", "mut",
  "where", "crate", "self", "Self", "super", "true", "false", "null", "None",
  "Some", "Ok", "Err", "def", "None", "True", "False", "in", "as", "is",
]);

const TOKEN_REGEX =
  /(\/\/.*$|#.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|@[A-Za-z_]\w*|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b)/gm;

function renderHighlightedCode(rawLine: string): React.ReactNode {
  const text = rawLine.replace(/\r?\n$/, "");
  if (!text) return " ";

  const nodes: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  TOKEN_REGEX.lastIndex = 0;

  while ((match = TOKEN_REGEX.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const tok = match[0];
    let cls = "";
    if (tok.startsWith("//") || tok.startsWith("#")) {
      cls = "text-[#6e7b70] italic";
    } else if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith("`")) {
      cls = "text-[#98c982]";
    } else if (tok.startsWith("@")) {
      cls = "text-[#d99b52]";
    } else if (/^\d/.test(tok)) {
      cls = "text-[#78b7e8]";
    } else if (KEYWORDS.has(tok)) {
      cls = "text-[#6ea2e8]";
    } else if (/^[A-Z][A-Za-z0-9_]*$/.test(tok)) {
      cls = "text-[#4ec9b0]";
    }

    if (cls) {
      nodes.push(
        <span key={match.index} className={cls}>
          {tok}
        </span>
      );
    } else {
      nodes.push(tok);
    }
    lastIdx = match.index + tok.length;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }
  return nodes;
}

export const DiffViewer: React.FC<Props> = ({
  diff,
  target,
  loading,
  onClose,
  onApplyHunk,
  onStageWholeFile,
  onUnstageWholeFile,
}) => {
  const [splitMode, setSplitMode] = useState(false);
  const [activeHunkIdx, setActiveHunkIdx] = useState(0);
  const hunkRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const isWip = !target.commitSha;
  const parts = target.path.split("/");
  const fileName = parts[parts.length - 1];
  const dirPath = parts.slice(0, -1).join("/");

  const jumpHunk = (delta: number) => {
    if (!diff || diff.hunks.length === 0) return;
    const next = Math.max(
      0,
      Math.min(diff.hunks.length - 1, activeHunkIdx + delta)
    );
    setActiveHunkIdx(next);
    hunkRefs.current[next]?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="flex-1 flex flex-col bg-[#1b1c22] min-w-0 h-full select-text">
      {/* Diff Bar 1: File Path + UTF-8 + Stage File + Close */}
      <div className="h-[36px] px-3 bg-[#24262f] border-b border-[#141519] flex items-center justify-between gap-2 shrink-0 select-none">
        <div className="flex items-center gap-2 min-w-0 text-xs">
          {diff?.status === "A" || diff?.status === "?" ? (
            <Plus className="w-3.5 h-3.5 text-[#52b870] shrink-0" />
          ) : diff?.status === "D" ? (
            <Minus className="w-3.5 h-3.5 text-[#e05d67] shrink-0" />
          ) : (
            <Pencil className="w-3 h-3 text-[#e5993b] shrink-0" />
          )}
          <div className="truncate">
            {dirPath && <span className="text-[#888c9b]">{dirPath}/</span>}
            <span className="text-white font-semibold">{fileName}</span>
          </div>
          {diff && (
            <span className="text-[11px] font-mono-code ml-1 shrink-0">
              <span className="text-[#52b870]">+{diff.additions}</span>{" "}
              <span className="text-[#e05d67]">-{diff.deletions}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[10.5px] text-[#7c8090] font-mono-code">
            UTF-8
          </span>

          {isWip && (
            <button
              onClick={() =>
                target.staged
                  ? onUnstageWholeFile(target.path)
                  : onStageWholeFile(target.path)
              }
              className={`px-2.5 py-[3px] rounded-[3px] border text-[11px] font-medium cursor-pointer ${
                target.staged
                  ? "bg-[#4c2227] hover:bg-[#612b32] border-[#9a3f4a] text-[#fad8db]"
                  : "bg-[#243d2d] hover:bg-[#2d503a] border-[#428458] text-[#daf5e1]"
              }`}
            >
              {target.staged ? "Unstage File" : "Stage File"}
            </button>
          )}

          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-[#353846] text-[#9fa3b2] hover:text-white cursor-pointer"
            title="Fermer le Diff et revenir au graphe (Échap)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Diff Bar 2: Status Badge + Hunk Nav + Inline/Split Controls */}
      <div className="h-[34px] px-3 bg-[#1f2027] border-b border-[#2e303b] flex items-center justify-between gap-2 shrink-0 select-none text-[11px]">
        <div className="flex items-center gap-2">
          <span
            className={`px-2 py-0.5 rounded-[3px] border font-medium ${
              !isWip
                ? "bg-[#253657] border-[#4363a0] text-[#b4cef8]"
                : target.staged
                ? "bg-[#223d2c] border-[#3d7c53] text-[#c7f2d4]"
                : "bg-[#283552] border-[#476094] text-[#bdd1f7]"
            }`}
          >
            {!isWip
              ? `Commit ${target.commitSha?.slice(0, 7)}`
              : target.staged
              ? "Staged"
              : "Unstaged"}
          </span>

          <span className="px-2 py-0.5 rounded-[3px] bg-[#2c2e38] text-[#e0e2ea] font-medium">
            Diff View
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Jump Prev / Next Hunk */}
          {diff && diff.hunks.length > 1 && (
            <div className="inline-flex rounded-[3px] border border-[#383b48] overflow-hidden">
              <button
                onClick={() => jumpHunk(-1)}
                className="px-1.5 py-1 bg-[#24262f] hover:bg-[#313440] text-[#b5b9c7] cursor-pointer"
                title="Hunk précédent"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => jumpHunk(1)}
                className="px-1.5 py-1 bg-[#24262f] hover:bg-[#313440] border-l border-[#383b48] text-[#b5b9c7] cursor-pointer"
                title="Hunk suivant"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Inline vs Split Segmented Switch */}
          <div className="inline-flex rounded-[3px] border border-[#383b48] overflow-hidden">
            <button
              onClick={() => setSplitMode(false)}
              className={`px-2 py-1 flex items-center gap-1 cursor-pointer ${
                !splitMode
                  ? "bg-[#2b426d] text-white"
                  : "bg-[#24262f] text-[#969aa9] hover:text-white"
              }`}
              title="Inline View"
            >
              <AlignJustify className="w-3.5 h-3.5" />
              <span>Inline</span>
            </button>
            <button
              onClick={() => setSplitMode(true)}
              className={`px-2 py-1 flex items-center gap-1 border-l border-[#383b48] cursor-pointer ${
                splitMode
                  ? "bg-[#2b426d] text-white"
                  : "bg-[#24262f] text-[#969aa9] hover:text-white"
              }`}
              title="Split View"
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>Split</span>
            </button>
          </div>
        </div>
      </div>

      {/* Diff Code Body */}
      <div className="flex-1 overflow-auto font-mono-code text-[12px] leading-[20px] bg-[#1b1c22]">
        {loading ? (
          <div className="p-8 text-center text-xs text-[#8d91a0]">
            Chargement du diff...
          </div>
        ) : !diff ? (
          <div className="p-8 text-center text-xs text-[#8d91a0]">
            Impossible de charger le diff.
          </div>
        ) : diff.isBinary ? (
          <div className="p-8 text-center text-xs text-[#8d91a0]">
            Fichier binaire modifié (aperçu texte non disponible).
          </div>
        ) : diff.hunks.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#8d91a0]">
            Aucune différence textuelle (fichier vide, permissions ou renommage pur).
          </div>
        ) : (
          diff.hunks.map((hunk) => (
            <div
              key={hunk.index}
              ref={(el) => {
                hunkRefs.current[hunk.index] = el;
              }}
            >
              <HunkBlock
                hunk={hunk}
                splitMode={splitMode}
                isWip={isWip}
                isStaged={target.staged}
                fileStatus={diff.status}
                onApplyHunk={onApplyHunk}
              />
            </div>
          ))
        )}
      </div>
    </div>
  );
};

const HunkBlock: React.FC<{
  hunk: DiffHunk;
  splitMode: boolean;
  isWip: boolean;
  isStaged: boolean;
  fileStatus: string;
  onApplyHunk: (patch: string, action: "stage" | "unstage" | "discard") => void;
}> = ({ hunk, splitMode, isWip, isStaged, fileStatus, onApplyHunk }) => {
  const splitRows = useMemo(
    () => (splitMode ? buildSplitRows(hunk.lines) : []),
    [splitMode, hunk.lines]
  );

  const canPatchHunk = isWip && fileStatus !== "?";

  return (
    <div className="mb-3">
      {/* Hunk Header Bar with Outlined Discard Hunk & Stage Hunk Buttons */}
      <div className="px-3 py-1 bg-[#22232b] text-[#9fa4b5] text-[11px] flex items-center justify-between select-none sticky top-0 z-10 border-y border-[#30323d]">
        <span className="truncate font-mono-code">{hunk.header}</span>
        {canPatchHunk && (
          <div className="flex items-center gap-1.5 shrink-0">
            {!isStaged ? (
              <>
                <button
                  onClick={() => onApplyHunk(hunk.patch, "discard")}
                  className="px-2 py-[2px] rounded-[3px] bg-[#3f1e24] hover:bg-[#572730] border border-[#9e3f4a] text-[#f5cdd2] text-[10.5px] font-sans font-medium cursor-pointer"
                >
                  Discard Hunk
                </button>
                <button
                  onClick={() => onApplyHunk(hunk.patch, "stage")}
                  className="px-2 py-[2px] rounded-[3px] bg-[#213a2a] hover:bg-[#2c503a] border border-[#438559] text-[#d5f3de] text-[10.5px] font-sans font-medium cursor-pointer"
                >
                  Stage Hunk
                </button>
              </>
            ) : (
              <button
                onClick={() => onApplyHunk(hunk.patch, "unstage")}
                className="px-2 py-[2px] rounded-[3px] bg-[#4c2227] hover:bg-[#612b32] border border-[#9e3f4a] text-[#fad8db] text-[10.5px] font-sans font-medium cursor-pointer"
              >
                Unstage Hunk
              </button>
            )}
          </div>
        )}
      </div>

      {/* Unified View */}
      {!splitMode ? (
        <div>
          {hunk.lines
            .filter((l) => l.origin !== "\\")
            .map((line, idx) => {
              const isAdd = line.origin === "+";
              const isDel = line.origin === "-";
              return (
                <div
                  key={idx}
                  className={`flex items-stretch ${
                    isAdd
                      ? "bg-[#26472e]"
                      : isDel
                      ? "bg-[#492327]"
                      : "bg-[#1b1c22]"
                  }`}
                >
                  <span className="w-11 px-2 text-right text-[11px] text-[#707484] select-none bg-[#1e1f26]/80 shrink-0">
                    {line.oldLineno ?? ""}
                  </span>
                  <span className="w-11 px-2 text-right text-[11px] text-[#707484] select-none bg-[#1e1f26]/80 border-r border-[#2b2d37] shrink-0">
                    {line.newLineno ?? ""}
                  </span>
                  <span
                    className={`w-5 text-center select-none shrink-0 font-bold ${
                      isAdd
                        ? "text-[#63c97d]"
                        : isDel
                        ? "text-[#e36c76]"
                        : "text-[#585c6b]"
                    }`}
                  >
                    {line.origin === " " ? "" : line.origin}
                  </span>
                  <pre className="flex-1 whitespace-pre overflow-x-visible pr-4 m-0 font-mono-code text-[#d8dce6]">
                    {renderHighlightedCode(line.content)}
                  </pre>
                </div>
              );
            })}
        </div>
      ) : (
        /* Split Side-by-Side View */
        <div>
          {splitRows.map((pair, idx) => (
            <div key={idx} className="grid grid-cols-2">
              <div
                className={`flex items-stretch border-r border-[#2c2e38] min-w-0 overflow-hidden ${
                  pair.left?.origin === "-"
                    ? "bg-[#492327]"
                    : !pair.left
                    ? "bg-[#16171c]"
                    : "bg-[#1b1c22]"
                }`}
              >
                <span className="w-10 px-1.5 text-right text-[11px] text-[#707484] select-none bg-[#1e1f26]/80 border-r border-[#2a2c36] shrink-0">
                  {pair.left?.oldLineno ?? ""}
                </span>
                <pre className="flex-1 whitespace-pre overflow-x-auto px-2 m-0 font-mono-code text-[#d8dce6]">
                  {pair.left ? renderHighlightedCode(pair.left.content) : ""}
                </pre>
              </div>

              <div
                className={`flex items-stretch min-w-0 overflow-hidden ${
                  pair.right?.origin === "+"
                    ? "bg-[#26472e]"
                    : !pair.right
                    ? "bg-[#16171c]"
                    : "bg-[#1b1c22]"
                }`}
              >
                <span className="w-10 px-1.5 text-right text-[11px] text-[#707484] select-none bg-[#1e1f26]/80 border-r border-[#2a2c36] shrink-0">
                  {pair.right?.newLineno ?? ""}
                </span>
                <pre className="flex-1 whitespace-pre overflow-x-auto px-2 m-0 font-mono-code text-[#d8dce6]">
                  {pair.right ? renderHighlightedCode(pair.right.content) : ""}
                </pre>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
