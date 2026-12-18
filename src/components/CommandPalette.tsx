import React, { useMemo, useState } from "react";
import { Wand2, X } from "lucide-react";

export interface PaletteCommand {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  action: () => void;
}

interface Props {
  commands: PaletteCommand[];
  onClose: () => void;
}

export const CommandPalette: React.FC<Props> = ({ commands, onClose }) => {
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
    );
  }, [commands, query]);

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-start justify-center pt-20 z-50"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-[#1a1e27] border border-[#30384a] rounded-xl shadow-2xl overflow-hidden"
      >
        <div className="px-3.5 py-2.5 border-b border-[#282f3e] flex items-center gap-2.5">
          <Wand2 className="w-4 h-4 text-[#00d8ff]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelectedIdx((i) => Math.min(filtered.length - 1, i + 1));
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelectedIdx((i) => Math.max(0, i - 1));
              }
              if (e.key === "Enter" && filtered[selectedIdx]) {
                e.preventDefault();
                filtered[selectedIdx].action();
                onClose();
              }
            }}
            placeholder="Exécuter une action Git Trident (Pull, Push, Branche, Groupe, GitHub...)"
            className="flex-1 bg-transparent text-xs text-white placeholder-[#6b7486] focus:outline-none"
          />
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-[#272d3b] text-[#8d96a7] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto py-1.5">
          {filtered.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-[#6e7788]">
              Aucune commande correspondante
            </div>
          ) : (
            filtered.map((cmd, idx) => (
              <button
                key={cmd.id}
                onClick={() => {
                  cmd.action();
                  onClose();
                }}
                onMouseEnter={() => setSelectedIdx(idx)}
                className={`w-full px-3.5 py-2 text-left flex items-center justify-between text-xs cursor-pointer ${
                  idx === selectedIdx
                    ? "bg-[#00d8ff]/16 text-white"
                    : "text-[#cbd2df] hover:bg-[#232836]"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#252b39] text-[#8f98a8] uppercase font-semibold shrink-0">
                    {cmd.category}
                  </span>
                  <span className="truncate font-medium">{cmd.label}</span>
                </div>
                {cmd.shortcut && (
                  <span className="text-[10px] font-mono-code text-[#7e8798] ml-2">
                    {cmd.shortcut}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
