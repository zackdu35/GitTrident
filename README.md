<div align="center">
  <img src="./app-icon.svg" width="112" height="112" alt="Git Trident Logo" />

  <h1>Git Trident</h1>

  <p>
    <strong>A fast, free, native desktop Git client built in Rust for macOS and Windows.</strong>
  </p>

  <p>
    <a href="https://git-trident.vercel.app">
      <img src="https://img.shields.io/badge/Download%20Git%20Trident-git--trident.vercel.app-15a0bf?style=for-the-badge&logo=vercel&logoColor=white" alt="Download Git Trident" />
    </a>
  </p>

  <p>
    <a href="https://github.com/zackdu35/GitTrident/releases/latest">
      <img src="https://img.shields.io/github/v/release/zackdu35/GitTrident?style=flat-square&color=15a0bf&label=release" alt="Latest Release" />
    </a>
    <a href="https://github.com/zackdu35/GitTrident/actions/workflows/build-desktop.yml">
      <img src="https://img.shields.io/github/actions/workflow/status/zackdu35/GitTrident/build-desktop.yml?style=flat-square&label=build" alt="Build Status" />
    </a>
    <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows-3a72d6?style=flat-square" alt="Platforms: macOS and Windows" />
    <img src="https://img.shields.io/badge/built%20with-Rust%20%2B%20Tauri%20v2-9642c8?style=flat-square" alt="Built with Rust and Tauri v2" />
    <a href="./LICENSE">
      <img src="https://img.shields.io/badge/license-MIT-2e9c74?style=flat-square" alt="MIT License" />
    </a>
  </p>

  <p>
    <a href="https://git-trident.vercel.app">Website</a> •
    <a href="#-quick-install">Quick Install</a> •
    <a href="#-features">Features</a> •
    <a href="#-github-multi-account-sign-in">GitHub Integration</a> •
    <a href="#-keyboard-shortcuts">Shortcuts</a> •
    <a href="#-architecture">Architecture</a> •
    <a href="#-development">Development</a>
  </p>
</div>

---

## ⚡ Quick Install

Install **Git Trident** in one click or a single command — no cloning, no Node.js, no Rust toolchain required.

### Direct Download (Recommended)

Visit [**git-trident.vercel.app**](https://git-trident.vercel.app) — it automatically detects **macOS (Apple Silicon / Intel)** or **Windows (10 / 11)** and downloads the matching ~5 MB native installer directly from the latest GitHub Release.

### macOS (Apple Silicon & Intel — 1-Line CLI)

```bash
curl -fsSL https://raw.githubusercontent.com/zackdu35/GitTrident/main/scripts/install.sh | bash
```

> Automatically detects Apple Silicon (`arm64`) or Intel (`x86_64`), downloads the latest `.dmg`, installs **Git Trident.app** to `/Applications`, and cleans up temporary files.

### Windows (10 / 11 — PowerShell)

```powershell
irm https://raw.githubusercontent.com/zackdu35/GitTrident/main/scripts/install.ps1 | iex
```

> Downloads and launches the latest native Windows installer (`-setup.exe` / `.msi`) powered by built-in Edge WebView2.

### All Release Assets

Prefer browsing archives manually? Grab `.dmg` (macOS), `-setup.exe`, or `.msi` (Windows) from [**GitHub Releases**](https://github.com/zackdu35/GitTrident/releases).

---

## ✨ Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🗂️ Workspace Tab Groups</h3>
      Organize repositories into color-coded groups (<code>Personal</code>, <code>Work</code>, <code>Open Source</code>, or custom). Switch contexts instantaneously, move tabs across groups via right-click, and optionally pin a default GitHub account per group.
    </td>
    <td width="50%" valign="top">
      <h3>🌿 3-Column Commit Graph</h3>
      Rust-computed topological multi-rail graph with dedicated <code>BRANCH / TAG</code>, <code>GRAPH</code> (author avatars ringed in rail color), and <code>COMMIT MESSAGE</code> columns, live <code>// WIP</code> node, smooth Bézier curves, and virtualized scrolling.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>📝 Hunk-Level Staging &amp; Diff Viewer</h3>
      Stage or unstage whole files or individual hunks, toggle between <strong>Path</strong> and collapsible <strong>Tree</strong> views, inspect syntax-highlighted <strong>Inline</strong> or <strong>Split</strong> diffs, amend commits, and access a safe file context menu (<code>Stage</code>, <code>Ignore</code>, <code>Stash file</code>, <code>Reveal in Finder/Explorer</code>, <code>Discard</code>).
    </td>
    <td width="50%" valign="top">
      <h3>🐙 1-Click GitHub Multi-Account</h3>
      Sign in via your browser in one click — code auto-copied, browser auto-opened. Connect multiple accounts (e.g. Personal + Work), clone repos straight into any tab group, view/create Pull Requests, and push/pull using the matching account automatically.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>↩️ Action Toolbar &amp; Undo / Redo</h3>
      Dedicated top toolbar for quick <code>repository &gt; branch</code> switching, stateful <strong>Undo / Redo</strong>, <strong>Pull / Fetch / Rebase</strong>, <strong>Push</strong> (auto <code>--set-upstream</code>), <strong>Branch</strong>, <strong>Stash / Pop</strong>, native <strong>Terminal</strong> launcher, Command Palette, and live Graph Search.
    </td>
    <td width="50%" valign="top">
      <h3>🦀 Lightweight Native Rust Engine</h3>
      Built with <strong>Tauri v2</strong>, <strong><code>git2</code> (libgit2)</strong>, <strong><code>tokio</code></strong>, and <strong><code>notify</code></strong>. Uses the OS native WebView (~5 MB native installer instead of a 400 MB bundled browser), live trailing-edge file watching, and zero flashing console windows on Windows.
    </td>
  </tr>
</table>

---

## 🐙 GitHub Multi-Account Sign-In

Connecting GitHub takes less than 15 seconds:

1. Click the **GitHub** menu in the top-right corner of the tab bar → **Sign in with GitHub (Browser)...**
2. Click **Sign in with GitHub** (or **Add GitHub Account** to link additional accounts).
3. Git Trident copies your one-time verification code to your clipboard and opens `github.com/login/device` in your browser.
4. Paste (`⌘V` / `Ctrl+V`) and authorize — Git Trident automatically detects your account, avatar, and repositories.

> **Smart Per-Repo Authentication:** When pushing, pulling, fetching, or cloning an HTTPS GitHub repository, Git Trident matches the repository owner against your connected accounts (falling back to the workspace group's pinned account or active account) and injects ephemeral per-command credentials scoped strictly to `https://github.com/` — never modifying `.git/config` and keeping SSH remotes untouched.

---

## ⌨️ Keyboard Shortcuts

| Action | macOS | Windows |
| :--- | :---: | :---: |
| Open Quick Actions Palette | <kbd>⌘</kbd> + <kbd>K</kbd> | <kbd>Ctrl</kbd> + <kbd>K</kbd> |
| Search Commits / Authors / SHA | <kbd>⌘</kbd> + <kbd>F</kbd> | <kbd>Ctrl</kbd> + <kbd>F</kbd> |
| Undo Last Git Action | <kbd>⌘</kbd> + <kbd>Z</kbd> | <kbd>Ctrl</kbd> + <kbd>Z</kbd> |
| Redo Git Action | <kbd>⌘</kbd> + <kbd>⇧</kbd> + <kbd>Z</kbd> | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd> |
| Commit Staged Changes | <kbd>⌘</kbd> + <kbd>Enter</kbd> | <kbd>Ctrl</kbd> + <kbd>Enter</kbd> |
| Close Diff Viewer / Modal / Search | <kbd>Esc</kbd> | <kbd>Esc</kbd> |

---

## 🏗️ Architecture

Git Trident combines a **hybrid Rust Git engine** (`git2` for zero-spawn high-speed reads + system `git` CLI for SSH/hooks/signing compatibility) with a thin, virtualized **React + TypeScript + SVG** frontend over typed Tauri v2 IPC commands.

```mermaid
flowchart LR
    subgraph Frontend["UI Layer (React 19 · TypeScript · Tailwind v4 · SVG)"]
        Tabs["Workspace Tab Groups"]
        Toolbar["Action Toolbar & Command Palette"]
        Sidebar["Collapsible Branch / PR / Stash Sidebar"]
        Graph["Virtualized 3-Column Commit Graph"]
        Staging["WIP Staging, Commit & Syntax Diff Viewer"]
    end

    subgraph RustCore["Native Core (100% Rust · Tauri v2)"]
        Workspaces["Workspace & Multi-Account Store"]
        Layout["Topological DAG Rail Layout"]
        GitRead["git2 Engine (Status, Commits, Hunks)"]
        GitOps["Async git CLI + Undo/Redo + Terminal"]
        Watcher["Trailing-Edge FS Watcher (notify)"]
        GitHub["GitHub API & Browser OAuth Flow"]
    end

    Frontend <-->|"Typed Tauri IPC"| RustCore
    Watcher -->|"Live repo-fs-changed events"| Frontend
```

---

## 🛠️ Development

<details>
<summary><strong>Build from source, run unit/integration tests, and package releases</strong></summary>

### Prerequisites

- **Rust** (`rustup`, stable toolchain)
- **Node.js** 20+ & `npm`
- **Git** installed in `PATH`
- *(Optional)* **GitHub CLI (`gh`)** for zero-config browser OAuth sign-in

### Local Development

```bash
git clone https://github.com/zackdu35/GitTrident.git
cd GitTrident
npm install
npm run tauri dev
```

### Run Test Suites

```bash
# Frontend unit tests (Vitest)
npm test

# Rust unit & real-repository integration tests (graph, git2, diffs/hunks, undo/redo, watcher)
cargo test --manifest-path src-tauri/Cargo.toml
```

### Build Native Installers Locally

```bash
# macOS (.app + .dmg) or Windows (-setup.exe + .msi)
npm run tauri build
```

### Automated Releases (GitHub Actions)

Pushing a version tag triggers [`.github/workflows/build-desktop.yml`](.github/workflows/build-desktop.yml), which runs all frontend and Rust tests and publishes native installers for **macOS (Apple Silicon & Intel `.dmg`)** and **Windows (`-setup.exe` & `.msi`)**:

```bash
git tag v0.1.0
git push origin v0.1.0
```

</details>

---

## 📄 License

Distributed under the [**MIT License**](./LICENSE). Free and open source forever.
