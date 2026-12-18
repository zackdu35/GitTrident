# Git Trident

A fast, lightweight, free desktop Git client built with **Rust (Tauri v2 + `git2` + `tokio`)** and **React / TypeScript** for **macOS** and **Windows**.

## Desktop Support (macOS & Windows)

- **macOS**: Uses native `WKWebView` (`.app` / `.dmg`) with overlay titlebar integration, detects `iTerm` or `Terminal.app`, and resolves Homebrew / `/usr/local/bin` binaries automatically.
- **Windows 10 / 11**: Uses native `WebView2` (`-setup.exe` NSIS and `.msi`), launches **Windows Terminal (`wt.exe`)** or **PowerShell**, detects *Git for Windows* and *GitHub CLI* automatically, and spawns all Git subprocesses with `CREATE_NO_WINDOW` (no flashing console windows).
- **Native App Icons**: Both `icon.icns` (macOS) and `icon.ico` (Windows) are bundled in `src-tauri/icons/`.

## Core Features

- **Workspace Tab Groups**: Organize repositories into color-coded groups (`Personal`, `Work`, `Open Source`, etc.) with 1-click switching, tab relocation, and automatic local persistence.
- **Top Action Toolbar**: Quick `repository > branch` selectors, **Undo / Redo**, **Pull / Fetch / Pull --rebase**, **Push** (with automatic `--set-upstream`), **Branch**, **Stash / Pop**, **Terminal**, **Actions (`⌘K` / `Ctrl+K`)**, and **Search (`⌘F` / `Ctrl+F`)**.
- **Collapsible Left Sidebar**: Folder-grouped **LOCAL** & **REMOTE** branch trees, live GitHub **PULL REQUESTS**, **TAGS**, and **STASHES**, auto-collapsing into a compact icon rail when inspecting diffs.
- **3-Column Commit Graph**: Rust-computed topological multi-rail layout with dedicated `BRANCH / TAG`, `GRAPH` (circular author avatars ringed in branch color), and `COMMIT MESSAGE` columns, live `// WIP` indicator, and full commit context menus.
- **Staging & Diff Viewer**: Right-side `Unstaged / Staged` lists (`Path` & `Tree` views), commit/amend card, file right-click menu (`Stage`, `Ignore`, `Stash file`, `Open`, `Show in Finder / Explorer`, `Discard / Delete`), and syntax-highlighted **Inline / Split** diff viewer with **Stage / Unstage / Discard Hunk**.
- **Zero-Friction GitHub Integration**: Auto-detects local `gh` CLI credentials (`gh auth token`) or supports Personal Access Tokens to browse/clone repositories and view/create Pull Requests.

## Local Development, Tests & Builds

### Run Tests
```bash
npm test                                       # Frontend unit tests (Vitest)
cargo test --manifest-path src-tauri/Cargo.toml # Rust unit & real-repo integration tests
```

### Build on macOS
```bash
npm install
npm run tauri dev      # Live development mode
npm run tauri build    # Builds .app and .dmg in src-tauri/target/release/bundle/
```

### Build on Windows (Rust MSVC + Node.js + Git for Windows)
```powershell
npm install
npm run tauri dev      # Live development mode
npm run tauri build    # Builds -setup.exe (NSIS) and .msi in src-tauri\target\release\bundle\
```

## Automated Cross-Platform CI (GitHub Actions)

[`.github/workflows/build-desktop.yml`](.github/workflows/build-desktop.yml) runs `npm test` and `cargo test`, then builds native **Windows (`.exe` & `.msi`)** and **macOS Apple Silicon + Intel (`.dmg`)** installers automatically on tag pushes (`v*`) or manual dispatch.
