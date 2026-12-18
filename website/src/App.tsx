import React, { useEffect, useState } from "react";
import {
  Download,
  Terminal,
  Copy,
  Check,
  Layers,
  GitBranch,
  FileCode2,
  Cpu,
  RotateCcw,
  ExternalLink,
  ChevronDown,
  ShieldCheck,
} from "lucide-react";
import { AppPreviewMockup } from "./components/AppPreviewMockup";
import {
  detectClientPlatform,
  GITHUB_REPO,
  INSTALL_COMMANDS,
  LATEST_RELEASE_API,
  RELEASES_PAGE_URL,
  resolveReleaseDownloads,
  type GitHubReleasePayload,
  type PlatformTarget,
  type ResolvedRelease,
} from "./utils/releases";

const AppleMark: React.FC<{ className?: string }> = ({ className = "w-4 h-4" }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
  </svg>
);

const WindowsMark: React.FC<{ className?: string }> = ({ className = "w-4 h-4" }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M2 3.5L10.8 2.3V11H2V3.5ZM11.9 2.1L22 0.8V11H11.9V2.1ZM2 12.1H10.8V20.8L2 19.6V12.1ZM11.9 12.1H22V22.3L11.9 21V12.1Z" />
  </svg>
);

const GitHubMark: React.FC<{ className?: string }> = ({ className = "w-4 h-4" }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12 .5C5.648.5.5 5.648.5 12c0 5.084 3.292 9.395 7.863 10.916.575.107.785-.25.785-.556 0-.274-.01-1-.015-1.962-3.199.695-3.874-1.542-3.874-1.542-.523-1.328-1.277-1.682-1.277-1.682-1.044-.714.079-.699.079-.699 1.155.081 1.763 1.186 1.763 1.186 1.026 1.758 2.692 1.25 3.348.956.104-.743.401-1.25.73-1.538-2.554-.291-5.239-1.277-5.239-5.683 0-1.255.448-2.281 1.184-3.085-.119-.291-.513-1.461.112-3.046 0 0 .966-.309 3.165 1.18a10.99 10.99 0 0 1 2.882-.388c.977.005 1.962.132 2.882.388 2.197-1.489 3.162-1.18 3.162-1.18.627 1.585.233 2.755.114 3.046.737.804 1.182 1.83 1.182 3.085 0 4.417-2.69 5.389-5.252 5.674.413.356.781 1.057.781 2.13 0 1.538-.014 2.778-.014 3.156 0 .309.207.669.791.555C20.211 21.391 23.5 17.082 23.5 12 23.5 5.648 18.352.5 12 .5Z" />
  </svg>
);

export const App: React.FC = () => {
  const [detectedPlatform, setDetectedPlatform] =
    useState<PlatformTarget>("macos-arm64");
  const [release, setRelease] = useState<ResolvedRelease>(() =>
    resolveReleaseDownloads(null)
  );
  const [loadingRelease, setLoadingRelease] = useState(true);
  const [cliTab, setCliTab] = useState<"macos" | "windows">("macos");
  const [copiedCli, setCopiedCli] = useState(false);
  const [showOtherDownloads, setShowOtherDownloads] = useState(false);

  useEffect(() => {
    detectClientPlatform().then((p) => {
      setDetectedPlatform(p);
      setCliTab(p === "windows-x64" ? "windows" : "macos");
    });

    fetch(LATEST_RELEASE_API, {
      headers: { Accept: "application/vnd.github+json" },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: GitHubReleasePayload | null) => {
        if (data) setRelease(resolveReleaseDownloads(data));
      })
      .catch(() => {
        // graceful fallback to releases page
      })
      .finally(() => setLoadingRelease(false));
  }, []);

  const primaryOption =
    detectedPlatform === "windows-x64"
      ? release.assets["windows-x64"]
      : detectedPlatform === "macos-x64"
      ? release.assets["macos-x64"]
      : release.assets["macos-arm64"];

  const isWindows = detectedPlatform === "windows-x64";

  const handleCopyCli = async () => {
    const cmd = INSTALL_COMMANDS[cliTab];
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCli(true);
      window.setTimeout(() => setCopiedCli(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="min-h-screen bg-[#16171c] text-[#d8dae2] relative overflow-x-hidden">
      {/* Subtle Ambient Background Glow matching Git Trident rail colors */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-[540px] opacity-35"
        style={{
          background:
            "radial-gradient(ellipse 60% 45% at 50% -5%, rgba(21,160,191,0.34), rgba(58,114,214,0.14) 45%, transparent 75%)",
        }}
      />

      {/* Sticky Navigation Header */}
      <header className="sticky top-0 z-40 backdrop-blur-md bg-[#16171c]/85 border-b border-[#272933]">
        <div className="max-w-6xl mx-auto px-5 h-14 flex items-center justify-between">
          <a href="#" className="flex items-center gap-2.5 group">
            <img src="/logo.svg" alt="Git Trident" className="w-7 h-7" />
            <span className="font-bold text-white tracking-tight text-[15px]">
              Git Trident
            </span>
            <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-[#23252f] border border-[#343746] text-[10px] font-mono-code text-[#8e93a4]">
              {release.version}
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-[#9a9eae]">
            <a href="#features" className="hover:text-white transition-colors">
              Features
            </a>
            <a href="#cli-install" className="hover:text-white transition-colors">
              1-Line Install
            </a>
            <a href="#architecture" className="hover:text-white transition-colors">
              Why Rust
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <a
              href={`https://github.com/${GITHUB_REPO}`}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-md bg-[#21222a] hover:bg-[#2a2c36] border border-[#343746] text-xs font-medium text-[#d8dae2] flex items-center gap-1.5 transition-colors"
            >
              <GitHubMark className="w-3.5 h-3.5" />
              <span>GitHub</span>
            </a>
            <a
              href={primaryOption.url}
              className="px-3.5 py-1.5 rounded-md bg-[#285a3b] hover:bg-[#316e48] border border-[#489b67] text-xs font-semibold text-white flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Install</span>
            </a>
          </div>
        </div>
      </header>

      <main className="relative z-10">
        {/* Hero Section */}
        <section className="max-w-6xl mx-auto px-5 pt-14 pb-16 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#1f212a] border border-[#323646] text-[11.5px] text-[#aeb3c2] mb-6">
            <span className="w-2 h-2 rounded-full bg-[#15a0bf]" />
            <span>
              {release.version} • Free &amp; Open Source • Built in Rust + Tauri v2
            </span>
          </div>

          <h1 className="text-4xl sm:text-5xl md:text-[56px] font-extrabold text-white tracking-tight leading-[1.08] max-w-3xl mx-auto">
            Git at native speed.
            <span className="block text-transparent bg-clip-text bg-gradient-to-r from-[#15a0bf] via-[#5a8ef7] to-[#b566ea]">
              Zero subscriptions.
            </span>
          </h1>

          <p className="mt-5 text-[15px] sm:text-base text-[#989cad] max-w-2xl mx-auto leading-relaxed">
            A lightweight desktop Git client crafted in Rust for{" "}
            <strong className="text-[#e1e3ec] font-medium">macOS</strong> and{" "}
            <strong className="text-[#e1e3ec] font-medium">Windows</strong>.
            Workspace tab groups, 3-column commit graph, hunk-level diff staging,
            and 1-click multi-account GitHub sign-in.
          </p>

          {/* Auto-Detected Smart Install CTA */}
          <div className="mt-8 flex flex-col items-center gap-3">
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <a
                href={primaryOption.url}
                className="h-12 px-6 rounded-lg bg-[#285a3b] hover:bg-[#316e48] border border-[#499e68] text-white font-semibold text-sm flex items-center gap-2.5 shadow-[0_8px_30px_rgba(40,90,59,0.35)] transition-all hover:-translate-y-[1px]"
              >
                {isWindows ? (
                  <WindowsMark className="w-4 h-4" />
                ) : (
                  <AppleMark className="w-4 h-4" />
                )}
                <span>Install for {primaryOption.label}</span>
                <span className="px-1.5 py-0.5 rounded bg-[#1b3d28] text-[11px] font-mono-code text-[#b9f2c8]">
                  {primaryOption.ext}
                  {primaryOption.sizeLabel ? ` · ${primaryOption.sizeLabel}` : ""}
                </span>
              </a>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowOtherDownloads((v) => !v)}
                  className="h-12 px-4 rounded-lg bg-[#21222a] hover:bg-[#2a2c36] border border-[#353847] text-xs font-medium text-[#d2d5df] flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <span>All Platforms</span>
                  <ChevronDown className="w-3.5 h-3.5 text-[#8d91a0]" />
                </button>

                {showOtherDownloads && (
                  <div className="absolute right-0 mt-2 w-64 rounded-lg bg-[#22242d] border border-[#3a3e4f] shadow-2xl py-1.5 text-left z-30">
                    {(
                      [
                        release.assets["macos-arm64"],
                        release.assets["macos-x64"],
                        release.assets["windows-x64"],
                        release.assets["windows-msi"],
                      ] as const
                    ).map((opt) => (
                      <a
                        key={opt.id}
                        href={opt.url}
                        className="px-3.5 py-2 hover:bg-[#2e313e] flex items-center justify-between gap-2 text-xs text-[#e1e3ec]"
                      >
                        <div className="flex items-center gap-2">
                          {opt.id.startsWith("windows") ? (
                            <WindowsMark className="w-3.5 h-3.5 text-[#5a8ef7]" />
                          ) : (
                            <AppleMark className="w-3.5 h-3.5 text-[#15a0bf]" />
                          )}
                          <span>{opt.label}</span>
                        </div>
                        <span className="text-[10.5px] font-mono-code text-[#8b8f9e]">
                          {opt.sizeLabel || opt.ext}
                        </span>
                      </a>
                    ))}
                    <div className="my-1 border-t border-[#323544]" />
                    <a
                      href={RELEASES_PAGE_URL}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3.5 py-1.5 hover:bg-[#2e313e] flex items-center justify-between text-[11px] text-[#69b7ff]"
                    >
                      <span>View all releases on GitHub</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}
              </div>
            </div>

            <div className="text-[11.5px] text-[#848897] flex items-center gap-2">
              {loadingRelease ? (
                <span>Checking latest release...</span>
              ) : primaryOption.direct ? (
                <span>
                  Detected{" "}
                  <strong className="text-[#cfd2dc]">
                    {primaryOption.shortLabel}
                  </strong>{" "}
                  • Direct download ({release.version})
                </span>
              ) : (
                <span>
                  Detected{" "}
                  <strong className="text-[#cfd2dc]">
                    {primaryOption.shortLabel}
                  </strong>{" "}
                  • Release assets build via GitHub Actions
                </span>
              )}
            </div>
          </div>

          {/* Interactive Desktop App Preview */}
          <div className="mt-12 max-w-5xl mx-auto">
            <AppPreviewMockup />
          </div>
        </section>

        {/* 1-Line Terminal Installer Strip */}
        <section
          id="cli-install"
          className="max-w-4xl mx-auto px-5 py-10"
        >
          <div className="rounded-xl bg-[#1e1f26] border border-[#2f323f] p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#15a0bf]/15 border border-[#15a0bf]/40 flex items-center justify-center text-[#15a0bf]">
                  <Terminal className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-white">
                    Prefer the terminal? Install in one line.
                  </h2>
                  <p className="text-xs text-[#8d91a0]">
                    Downloads and installs the latest signed-free release automatically.
                  </p>
                </div>
              </div>

              <div className="inline-flex rounded-md border border-[#353847] bg-[#16171c] p-0.5 text-xs self-start">
                <button
                  type="button"
                  onClick={() => {
                    setCliTab("macos");
                    setCopiedCli(false);
                  }}
                  className={`px-3 py-1 rounded flex items-center gap-1.5 cursor-pointer transition-colors ${
                    cliTab === "macos"
                      ? "bg-[#2b426d] text-white font-medium"
                      : "text-[#8e92a1] hover:text-white"
                  }`}
                >
                  <AppleMark className="w-3 h-3" />
                  <span>macOS</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCliTab("windows");
                    setCopiedCli(false);
                  }}
                  className={`px-3 py-1 rounded flex items-center gap-1.5 cursor-pointer transition-colors ${
                    cliTab === "windows"
                      ? "bg-[#2b426d] text-white font-medium"
                      : "text-[#8e92a1] hover:text-white"
                  }`}
                >
                  <WindowsMark className="w-3 h-3" />
                  <span>Windows</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg bg-[#14151a] border border-[#2c2f3b] px-4 py-3 font-mono-code text-xs text-[#e1e4ee]">
              <code className="overflow-x-auto whitespace-nowrap">
                <span className="text-[#52b870] mr-2 select-none">
                  {cliTab === "macos" ? "$" : ">"}
                </span>
                {INSTALL_COMMANDS[cliTab]}
              </code>
              <button
                type="button"
                onClick={handleCopyCli}
                className="px-2.5 py-1.5 rounded bg-[#242630] hover:bg-[#303342] border border-[#3a3e4f] text-[#e1e3ec] font-sans text-[11px] font-medium flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                {copiedCli ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#52b870]" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* Features Grid */}
        <section id="features" className="max-w-6xl mx-auto px-5 py-14">
          <div className="text-center mb-10">
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Everything you use every day — nothing slowing you down
            </h2>
            <p className="mt-2 text-sm text-[#8d91a0] max-w-xl mx-auto">
              Designed around the real workflows of engineers juggling multiple
              repositories, branches, and GitHub accounts.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <FeatureCard
              accent="#15a0bf"
              icon={<Layers className="w-5 h-5" />}
              title="Workspace Tab Groups"
              description="Bundle projects into color-coded groups like Personal, Work, and Open Source. Switch entire contexts in one click and pin a default GitHub account per workspace."
            />
            <FeatureCard
              accent="#3a72d6"
              icon={<GitBranch className="w-5 h-5" />}
              title="3-Column Commit Graph"
              description="Dedicated BRANCH / TAG, GRAPH (with circular author avatars ringed in branch color), and COMMIT MESSAGE columns computed by a native Rust DAG layout engine."
            />
            <FeatureCard
              accent="#2e9c74"
              icon={<FileCode2 className="w-5 h-5" />}
              title="Hunk Staging & Syntax Diffs"
              description="Toggle between Path and collapsible Tree views, stage or discard individual hunks, inspect Inline or Split diffs, and use a safe file context menu."
            />
            <FeatureCard
              accent="#9642c8"
              icon={<GitHubMark className="w-5 h-5" />}
              title="1-Click GitHub Multi-Account"
              description="Sign in directly through your browser with multiple accounts. Git Trident auto-selects the matching account when pushing, pulling, cloning, or opening PRs."
            />
            <FeatureCard
              accent="#cf7538"
              icon={<RotateCcw className="w-5 h-5" />}
              title="Action Toolbar & Undo / Redo"
              description="Fast top toolbar for Pull, Push, Branch, Stash, Pop, Terminal, Command Palette (⌘K / Ctrl+K), Graph Search, and lossless Undo / Redo for local Git actions."
            />
            <FeatureCard
              accent="#c24692"
              icon={<Cpu className="w-5 h-5" />}
              title="Native Rust + Tauri v2 Core"
              description="Uses git2 (libgit2) for sub-millisecond reads, trailing-edge file watching, and your OS native WebView — a fraction of the RAM and ~15 MB on disk."
            />
          </div>
        </section>

        {/* Native Engineering Specs Strip */}
        <section id="architecture" className="max-w-6xl mx-auto px-5 py-10">
          <div className="rounded-xl bg-[#1d1e25] border border-[#2e313e] p-6 sm:p-8 grid grid-cols-2 lg:grid-cols-4 gap-6 text-center">
            <StatItem value="~15 MB" label="Native desktop binary" color="#15a0bf" />
            <StatItem value="macOS & Win" label="Apple Silicon, Intel & x64" color="#3a72d6" />
            <StatItem value="33 Tests" label="Rust integration + Vitest CI" color="#9642c8" />
            <StatItem value="MIT" label="100% free & open source" color="#2e9c74" />
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#262832] mt-10 bg-[#14151a]">
        <div className="max-w-6xl mx-auto px-5 py-7 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#858999]">
          <div className="flex items-center gap-2">
            <img src="/logo.svg" alt="Git Trident" className="w-5 h-5" />
            <span className="font-semibold text-[#d2d5df]">Git Trident</span>
            <span>•</span>
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#2e9c74]" />
              MIT License
            </span>
          </div>

          <div className="flex items-center gap-5">
            <a
              href={`https://github.com/${GITHUB_REPO}`}
              target="_blank"
              rel="noreferrer"
              className="hover:text-white transition-colors"
            >
              Source Code
            </a>
            <a
              href={RELEASES_PAGE_URL}
              target="_blank"
              rel="noreferrer"
              className="hover:text-white transition-colors"
            >
              Releases
            </a>
            <a
              href={`https://github.com/${GITHUB_REPO}/actions`}
              target="_blank"
              rel="noreferrer"
              className="hover:text-white transition-colors"
            >
              CI Status
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};

const FeatureCard: React.FC<{
  accent: string;
  icon: React.ReactNode;
  title: string;
  description: string;
}> = ({ accent, icon, title, description }) => (
  <div className="rounded-xl bg-[#1e1f26] border border-[#2d303c] hover:border-[#3d4152] p-5 transition-colors">
    <div
      style={{
        backgroundColor: `${accent}1e`,
        borderColor: `${accent}55`,
        color: accent,
      }}
      className="w-10 h-10 rounded-lg border flex items-center justify-center mb-3.5"
    >
      {icon}
    </div>
    <h3 className="text-sm font-bold text-white mb-1.5">{title}</h3>
    <p className="text-xs text-[#969aa8] leading-relaxed">{description}</p>
  </div>
);

const StatItem: React.FC<{ value: string; label: string; color: string }> = ({
  value,
  label,
  color,
}) => (
  <div>
    <div
      style={{ color }}
      className="text-2xl sm:text-3xl font-extrabold tracking-tight"
    >
      {value}
    </div>
    <div className="text-xs text-[#8d91a0] mt-1">{label}</div>
  </div>
);

export default App;
