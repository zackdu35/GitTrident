use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use notify::{Config, Event, RecommendedWatcher, RecursiveMode, Watcher};
use tauri::{AppHandle, Emitter};

pub struct RepoWatcherManager {
    active: Mutex<Option<(String, RecommendedWatcher)>>,
}

impl Default for RepoWatcherManager {
    fn default() -> Self {
        Self {
            active: Mutex::new(None),
        }
    }
}

impl RepoWatcherManager {
    pub fn watch_repo(&self, app: AppHandle, repo_path: &str) {
        let Ok(mut guard) = self.active.lock() else {
            return;
        };

        if let Some((current_path, _)) = guard.as_ref() {
            if current_path == repo_path {
                return;
            }
        }

        let target = Path::new(repo_path).to_path_buf();
        if !target.exists() {
            return;
        }

        let repo_str = repo_path.to_string();
        let generation = Arc::new(AtomicU64::new(0));

        let watcher_res = RecommendedWatcher::new(
            move |res: Result<Event, notify::Error>| {
                if let Ok(event) = res {
                    // Normalize Windows `\` separators to `/` so filters work identically on macOS & Windows
                    let relevant = event.paths.iter().any(|p| {
                        let s = p.to_string_lossy().replace('\\', "/");
                        if s.ends_with(".lock") {
                            return false;
                        }
                        if s.ends_with("/.git") || s.contains("/.git/") {
                            return s.ends_with("/.git")
                                || s.ends_with("/HEAD")
                                || s.ends_with("/index")
                                || s.contains("/.git/refs")
                                || s.contains("/.git/logs");
                        }
                        !s.contains("/node_modules/") && !s.contains("/target/")
                    });

                    if !relevant {
                        return;
                    }

                    // Trailing-edge debounce: wait 280ms after the LAST burst event so
                    // multi-step git commands (e.g. git add + git commit) never drop the final state.
                    let gen = generation.fetch_add(1, Ordering::SeqCst) + 1;
                    let gen_clone = Arc::clone(&generation);
                    let app_clone = app.clone();
                    let repo_clone = repo_str.clone();

                    tauri::async_runtime::spawn(async move {
                        tokio::time::sleep(Duration::from_millis(280)).await;
                        if gen_clone.load(Ordering::SeqCst) == gen {
                            let _ = app_clone.emit("repo-fs-changed", repo_clone);
                        }
                    });
                }
            },
            Config::default(),
        );

        if let Ok(mut watcher) = watcher_res {
            if watcher.watch(&target, RecursiveMode::Recursive).is_ok() {
                *guard = Some((repo_path.to_string(), watcher));
            }
        }
    }
}
