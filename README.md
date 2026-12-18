# Git Trident

Client Git desktop rapide, léger et gratuit écrit en **Rust (Tauri v2 + `git2` + `tokio`)** et **React / TypeScript**, conçu pour **macOS** et **Windows** avec une interface sombre moderne orientée productivité.

## Compatibilité Desktop (macOS & Windows)

- **macOS** : utilise le `WKWebView` natif (`.app` / `.dmg`), détecte `iTerm` ou `Terminal.app`, et résout les outils installés via Homebrew / `/usr/local/bin`.
- **Windows 10 / 11** : utilise `WebView2` natif (`-setup.exe` NSIS et `.msi`), lance **Windows Terminal (`wt.exe`)** ou **PowerShell**, détecte automatiquement *Git for Windows* et *GitHub CLI*, et exécute tous les sous-processus Git avec `CREATE_NO_WINDOW` (aucun flash de console noire).
- **Icônes natives incluses** : `icon.icns` (macOS) et `icon.ico` (Windows) déjà générés dans `src-tauri/icons/`.

## Fonctionnalités v1

- **Groupes d'onglets (Workspaces)** : organise tes dépôts par univers (`Perso`, `Pro`, `Open Source`, etc.) avec pastilles colorées, bascule en 1 clic et persistance locale automatique (`~/Library/Application Support` sur Mac, `%APPDATA%` sur Windows).
- **Barre d'actions supérieure** : sélecteurs rapides `repository > branch`, **Undo / Redo**, **Pull / Fetch / Pull --rebase**, **Push** (avec auto `set-upstream`), **Branch**, **Stash / Pop**, **Terminal**, **Actions (`⌘K` / `Ctrl+K`)** et **Search (`⌘F` / `Ctrl+F`)**.
- **Panneau gauche** : arborescence **LOCAL** & **REMOTE** par dossiers (`/`), **PULL REQUESTS** GitHub en direct, **TAGS** et **STASHES**.
- **Graphe central multi-rails coloré** : calcul topologique DAG en Rust + rendu SVG virtualisé en courbes de Bézier, ligne dynamique `// WIP` et menus contextuels complets (Checkout, Branch, Cherry-pick, Revert, Reset Soft/Mixed/Hard, Tag).
- **Staging & Diff Viewer** : panneau droit `Unstaged / Staged` + formulaire de commit (`Amend`, `⌘Entrée` / `Ctrl+Entrée`), et visualiseur de diff **Inline & Split (côte-à-côte)** avec **Stage / Unstage / Discard par Hunk**.
- **Intégration GitHub zéro friction** : détection automatique de `gh` CLI (`gh auth token`) ou Personal Access Token, explorateur & clonage de repos GitHub en 1 clic, et création de Pull Requests.

## Développement & Build Local

### Sur macOS
```bash
npm install
npm run tauri dev      # Mode développement live
npm run tauri build    # Génère .app et .dmg dans src-tauri/target/release/bundle/
```

### Sur Windows (avec Rust MSVC + Node.js + Git for Windows)
```powershell
npm install
npm run tauri dev      # Mode développement live
npm run tauri build    # Génère -setup.exe (NSIS) et .msi dans src-tauri\target\release\bundle\
```

## Build Automatique Multi-OS (GitHub Actions)

Le workflow [`.github/workflows/build-desktop.yml`](.github/workflows/build-desktop.yml) compile automatiquement les installeurs **Windows (`.exe` & `.msi`)** et **macOS Apple Silicon + Intel (`.dmg`)** dans le cloud GitHub (via l'onglet *Actions → Build Desktop → Run workflow* ou en poussant un tag `git tag v0.1.0 && git push --tags`).
