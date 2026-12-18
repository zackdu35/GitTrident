use std::fs;
use std::path::{Path, PathBuf};

use git2::Repository;
use uuid::Uuid;

use crate::models::{RepoTab, TabGroup, WorkspaceState};

fn config_file_path() -> PathBuf {
    let base = dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("com.zacchariebouvy.gittrident");
    let _ = fs::create_dir_all(&base);
    base.join("workspaces.json")
}

pub fn discover_git_root(raw_path: &str) -> Result<String, String> {
    let repo = Repository::discover(raw_path)
        .map_err(|e| format!("Aucun dépôt Git trouvé dans '{raw_path}' : {e}"))?;
    let workdir = repo
        .workdir()
        .unwrap_or_else(|| repo.path())
        .canonicalize()
        .map_err(|e| e.to_string())?;

    let mut clean = workdir.to_string_lossy().to_string();
    // Strip Windows extended-length path prefix (`\\?\C:\...`) returned by std::fs::canonicalize
    if let Some(stripped) = clean.strip_prefix(r"\\?\UNC\") {
        clean = format!(r"\\{stripped}");
    } else if let Some(stripped) = clean.strip_prefix(r"\\?\") {
        clean = stripped.to_string();
    }
    clean = clean
        .trim_end_matches('/')
        .trim_end_matches('\\')
        .to_string();
    Ok(clean)
}

pub fn default_clone_directory() -> String {
    dirs::document_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("."))
        .to_string_lossy()
        .to_string()
}

pub fn repo_display_name(path: &str) -> String {
    Path::new(path)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("repo")
        .to_string()
}

fn default_workspace_state() -> WorkspaceState {
    let perso_id = "group-perso".to_string();
    let pro_id = "group-pro".to_string();
    let labo_id = "group-labo".to_string();

    let groups = vec![
        TabGroup {
            id: perso_id.clone(),
            name: "Perso".to_string(),
            color: "#00d8ff".to_string(),
            icon: Some("user".to_string()),
        },
        TabGroup {
            id: pro_id,
            name: "Pro".to_string(),
            color: "#d965ff".to_string(),
            icon: Some("briefcase".to_string()),
        },
        TabGroup {
            id: labo_id,
            name: "Open Source".to_string(),
            color: "#2ecc71".to_string(),
            icon: Some("sparkles".to_string()),
        },
    ];

    let mut tabs = Vec::new();
    let mut active_tab_id = None;
    let mut recent_repos = Vec::new();

    // Auto-open current directory or ~/Documents/GitTrident on first launch if valid
    let candidates = [
        std::env::current_dir()
            .ok()
            .map(|p| p.to_string_lossy().to_string()),
        dirs::home_dir().map(|h| {
            h.join("Documents")
                .join("GitTrident")
                .to_string_lossy()
                .to_string()
        }),
    ];

    for cand in candidates.into_iter().flatten() {
        if let Ok(root) = discover_git_root(&cand) {
            let tab_id = Uuid::new_v4().to_string();
            tabs.push(RepoTab {
                id: tab_id.clone(),
                group_id: perso_id.clone(),
                name: repo_display_name(&root),
                path: root.clone(),
            });
            active_tab_id = Some(tab_id);
            recent_repos.push(root);
            break;
        }
    }

    WorkspaceState {
        groups,
        tabs,
        active_group_id: perso_id,
        active_tab_id,
        recent_repos,
        github_pat: None,
    }
}

pub fn load_workspace_state() -> WorkspaceState {
    let path = config_file_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(mut parsed) = serde_json::from_str::<WorkspaceState>(&raw) {
            if parsed.groups.is_empty() {
                return default_workspace_state();
            }
            if !parsed
                .groups
                .iter()
                .any(|g| g.id == parsed.active_group_id)
            {
                parsed.active_group_id = parsed.groups[0].id.clone();
            }
            return parsed;
        }
    }
    let state = default_workspace_state();
    let _ = save_workspace_state(&state);
    state
}

pub fn save_workspace_state(state: &WorkspaceState) -> Result<(), String> {
    let path = config_file_path();
    let json = serde_json::to_string_pretty(state).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| e.to_string())
}
