use std::path::Path;
use std::sync::Mutex;
use std::time::{Duration, Instant};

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
        let last_emit = Mutex::new(Instant::now() - Duration::from_secs(2));

        let watcher_res = RecommendedWatcher::new(
            move |res: Result<Event, notify::Error>| {
                if let Ok(event) = res {
                    // Normalize Windows `\` separators to `/` so `.git` & build folder filters work on both OSes
                    let relevant = event.paths.iter().any(|p| {
                        let s = p.to_string_lossy().replace('\\', "/");
                        if s.ends_with(".lock") {
                            return false;
                        }
                        if s.contains("/.git/") {
                            return s.ends_with("/HEAD")
                                || s.ends_with("/index")
                                || s.contains("/.git/refs/");
                        }
                        !s.contains("/node_modules/") && !s.contains("/target/")
                    });

                    if !relevant {
                        return;
                    }

                    if let Ok(mut ts) = last_emit.lock() {
                        if ts.elapsed() >= Duration::from_millis(450) {
                            *ts = Instant::now();
                            let _ = app.emit("repo-fs-changed", repo_str.clone());
                        }
                    }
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
