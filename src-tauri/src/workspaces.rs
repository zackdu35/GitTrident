use std::fs;
use std::path::PathBuf;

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

pub fn normalize_canonical_path(raw: &str) -> String {
    let mut clean = raw.to_string();
    // Strip Windows extended-length path prefix (`\\?\C:\...`) returned by std::fs::canonicalize
    if let Some(stripped) = clean.strip_prefix(r"\\?\UNC\") {
        clean = format!(r"\\{stripped}");
    } else if let Some(stripped) = clean.strip_prefix(r"\\?\") {
        clean = stripped.to_string();
    }
    clean
        .trim_end_matches('/')
        .trim_end_matches('\\')
        .to_string()
}

pub fn discover_git_root(raw_path: &str) -> Result<String, String> {
    let repo = Repository::discover(raw_path)
        .map_err(|e| format!("No Git repository found in '{raw_path}': {e}"))?;
    let workdir = repo
        .workdir()
        .unwrap_or_else(|| repo.path())
        .canonicalize()
        .map_err(|e| e.to_string())?;

    Ok(normalize_canonical_path(&workdir.to_string_lossy()))
}

pub fn default_clone_directory() -> String {
    dirs::document_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("."))
        .to_string_lossy()
        .to_string()
}

pub fn repo_display_name(path: &str) -> String {
    path.split(['/', '\\'])
        .filter(|s| !s.is_empty())
        .next_back()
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
            name: "Personal".to_string(),
            color: "#15a0bf".to_string(),
            icon: Some("user".to_string()),
            github_account: None,
        },
        TabGroup {
            id: pro_id,
            name: "Work".to_string(),
            color: "#9642c8".to_string(),
            icon: Some("briefcase".to_string()),
            github_account: None,
        },
        TabGroup {
            id: labo_id,
            name: "Open Source".to_string(),
            color: "#2e9c74".to_string(),
            icon: Some("sparkles".to_string()),
            github_account: None,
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
        github_accounts: Vec::new(),
        active_github_username: None,
        github_oauth_client_id: None,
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_canonical_path_strips_windows_unc_prefixes() {
        assert_eq!(
            normalize_canonical_path(r"\\?\C:\Users\Zack\Projects\GitTrident\"),
            r"C:\Users\Zack\Projects\GitTrident"
        );
        assert_eq!(
            normalize_canonical_path(r"\\?\UNC\server\share\repo\"),
            r"\\server\share\repo"
        );
        assert_eq!(
            normalize_canonical_path("/Users/zack/Documents/GitTrident/"),
            "/Users/zack/Documents/GitTrident"
        );
    }

    #[test]
    fn test_repo_display_name_cross_platform() {
        assert_eq!(repo_display_name("/Users/zack/Documents/GitTrident"), "GitTrident");
        assert_eq!(repo_display_name("/Users/zack/Documents/GitTrident/"), "GitTrident");
        assert_eq!(repo_display_name(r"C:\Users\Zack\Repos\MyApp"), "MyApp");
        assert_eq!(repo_display_name(r"C:\Users\Zack\Repos\MyApp\"), "MyApp");
    }

    #[test]
    fn test_discover_git_root_from_nested_subdir() {
        let manifest_dir = env!("CARGO_MANIFEST_DIR");
        let root = discover_git_root(manifest_dir).expect("should discover repo root from src-tauri");
        assert_eq!(repo_display_name(&root), "GitTrident");
    }
}
