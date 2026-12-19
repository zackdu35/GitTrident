use std::cmp::Ordering;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::Deserialize;
use tauri::AppHandle;
use uuid::Uuid;

use crate::models::AppUpdateInfo;

const GITHUB_LATEST_RELEASE_URL: &str =
    "https://api.github.com/repos/zackdu35/GitTrident/releases/latest";
const GITHUB_RELEASES_PAGE: &str = "https://github.com/zackdu35/GitTrident/releases";

#[derive(Debug, Clone, Deserialize)]
pub struct ReleaseAsset {
    pub name: String,
    pub browser_download_url: String,
    pub size: u64,
}

#[derive(Debug, Clone, Deserialize)]
struct GitHubReleaseResponse {
    tag_name: String,
    name: Option<String>,
    body: Option<String>,
    html_url: String,
    assets: Vec<ReleaseAsset>,
}

/// Parses a SemVer string like `"v0.2.1"` or `"0.2.1-beta.1"` into `(major, minor, patch)`.
pub fn parse_semver_tuple(version: &str) -> (u64, u64, u64) {
    let cleaned = version
        .trim()
        .trim_start_matches(['v', 'V'])
        .split(['-', '+'])
        .next()
        .unwrap_or("0.0.0");
    let mut parts = cleaned.split('.').map(|p| p.parse::<u64>().unwrap_or(0));
    let major = parts.next().unwrap_or(0);
    let minor = parts.next().unwrap_or(0);
    let patch = parts.next().unwrap_or(0);
    (major, minor, patch)
}

pub fn compare_semver(current: &str, latest: &str) -> Ordering {
    parse_semver_tuple(current).cmp(&parse_semver_tuple(latest))
}

pub fn current_platform_label(os: &str, arch: &str) -> &'static str {
    match (os, arch) {
        ("macos", "aarch64") => "macOS (Apple Silicon)",
        ("macos", _) => "macOS (Intel)",
        ("windows", _) => "Windows (x64)",
        _ => "Desktop",
    }
}

pub fn select_asset_for_platform<'a>(
    assets: &'a [ReleaseAsset],
    os: &str,
    arch: &str,
) -> Option<&'a ReleaseAsset> {
    let find = |pred: &dyn Fn(&str) -> bool| {
        assets.iter().find(|a| pred(&a.name.to_lowercase()))
    };

    match os {
        "macos" => {
            if arch == "aarch64" {
                find(&|n| n.ends_with(".dmg") && (n.contains("aarch64") || n.contains("arm64")))
                    .or_else(|| {
                        find(&|n| {
                            n.ends_with(".dmg") && !n.contains("x64") && !n.contains("x86_64")
                        })
                    })
            } else {
                find(&|n| {
                    n.ends_with(".dmg")
                        && (n.contains("x64") || n.contains("x86_64") || n.contains("intel"))
                })
                .or_else(|| find(&|n| n.ends_with(".dmg")))
            }
        }
        "windows" => find(&|n| n.ends_with("-setup.exe") || n.ends_with(".exe"))
            .or_else(|| find(&|n| n.ends_with(".msi"))),
        _ => None,
    }
}

pub fn current_app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

pub async fn check_for_app_update() -> Result<AppUpdateInfo, String> {
    let current = current_app_version();
    let os = std::env::consts::OS;
    let arch = std::env::consts::ARCH;

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .user_agent(format!("GitTrident/{current}"))
        .build()
        .map_err(|e| format!("Failed to create HTTP client: {e}"))?;

    let resp = client
        .get(GITHUB_LATEST_RELEASE_URL)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| format!("Could not check GitHub Releases: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!(
            "GitHub Releases check failed with HTTP {}",
            resp.status()
        ));
    }

    let payload: GitHubReleaseResponse = resp
        .json()
        .await
        .map_err(|e| format!("Invalid GitHub Releases payload: {e}"))?;

    let latest_clean = payload
        .tag_name
        .trim()
        .trim_start_matches(['v', 'V'])
        .to_string();
    let has_update = compare_semver(&current, &latest_clean) == Ordering::Less;
    let matched = select_asset_for_platform(&payload.assets, os, arch);

    Ok(AppUpdateInfo {
        current_version: current,
        latest_version: latest_clean,
        has_update,
        release_name: payload.name.unwrap_or_else(|| payload.tag_name.clone()),
        release_notes: payload.body.unwrap_or_default(),
        release_url: if payload.html_url.is_empty() {
            GITHUB_RELEASES_PAGE.to_string()
        } else {
            payload.html_url
        },
        download_url: matched.map(|a| a.browser_download_url.clone()),
        asset_name: matched.map(|a| a.name.clone()),
        asset_size: matched.map(|a| a.size),
        platform_label: current_platform_label(os, arch).to_string(),
    })
}

fn is_trusted_release_url(url: &str) -> bool {
    url.starts_with("https://github.com/zackdu35/GitTrident/releases/download/")
        || url.starts_with("https://objects.githubusercontent.com/")
}

#[cfg(target_os = "macos")]
fn resolve_macos_target_app() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        for ancestor in exe.ancestors() {
            if ancestor
                .extension()
                .and_then(|e| e.to_str())
                .is_some_and(|e| e.eq_ignore_ascii_case("app"))
            {
                return ancestor.to_path_buf();
            }
        }
    }
    PathBuf::from("/Applications/Git Trident.app")
}

pub async fn download_and_install_update(
    download_url: &str,
    asset_name: &str,
    app: AppHandle,
) -> Result<String, String> {
    if !is_trusted_release_url(download_url) {
        return Err("Refusing to download update from an untrusted URL.".to_string());
    }

    let safe_name = Path::new(asset_name)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("GitTridentUpdate");

    let work_dir =
        std::env::temp_dir().join(format!("git_trident_update_{}", Uuid::new_v4()));
    tokio::fs::create_dir_all(&work_dir)
        .await
        .map_err(|e| format!("Failed to create temporary update directory: {e}"))?;

    let downloaded_path = work_dir.join(safe_name);

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(180))
        .user_agent(format!("GitTrident/{}", current_app_version()))
        .build()
        .map_err(|e| format!("Failed to create download client: {e}"))?;

    let resp = client
        .get(download_url)
        .send()
        .await
        .map_err(|e| format!("Failed to download update: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!(
            "Update download failed with HTTP {}",
            resp.status()
        ));
    }

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Failed while reading update download: {e}"))?;

    tokio::fs::write(&downloaded_path, &bytes)
        .await
        .map_err(|e| format!("Failed to save update installer: {e}"))?;

    #[cfg(target_os = "macos")]
    {
        install_macos_dmg(&work_dir, &downloaded_path).await?;
        let target_app = resolve_macos_target_app();
        let target_str = target_app.to_string_lossy().to_string();

        // Spawn detached relaunch after short delay, then exit cleanly
        let _ = std::process::Command::new("sh")
            .args(["-c", "sleep 1; open -n \"$1\"", "_", &target_str])
            .spawn();

        app.exit(0);
        return Ok("Update installed. Restarting Git Trident...".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        let lower = safe_name.to_lowercase();
        let spawn_res = if lower.ends_with(".msi") {
            std::process::Command::new("msiexec")
                .args(["/i", &downloaded_path.to_string_lossy()])
                .spawn()
        } else {
            std::process::Command::new(&downloaded_path).spawn()
        };

        spawn_res.map_err(|e| format!("Failed to launch Windows installer: {e}"))?;
        app.exit(0);
        return Ok("Installer launched. Closing Git Trident to finish update...".to_string());
    }

    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    {
        let _ = app;
        Err(format!(
            "Downloaded to {}, please install manually on this platform.",
            downloaded_path.display()
        ))
    }
}

#[cfg(target_os = "macos")]
async fn install_macos_dmg(work_dir: &Path, dmg_path: &Path) -> Result<(), String> {
    use tokio::process::Command;

    let mount_dir = work_dir.join("mount");
    tokio::fs::create_dir_all(&mount_dir)
        .await
        .map_err(|e| format!("Failed to create DMG mount dir: {e}"))?;

    let attach = Command::new("hdiutil")
        .args([
            "attach",
            &dmg_path.to_string_lossy(),
            "-nobrowse",
            "-readonly",
            "-mountpoint",
            &mount_dir.to_string_lossy(),
        ])
        .output()
        .await
        .map_err(|e| format!("Failed to run hdiutil attach: {e}"))?;

    if !attach.status.success() {
        return Err(format!(
            "Failed to mount update DMG: {}",
            String::from_utf8_lossy(&attach.stderr).trim()
        ));
    }

    // Ensure unmount happens even on failure
    let install_result = async {
        let mut found_app: Option<PathBuf> = None;
        let mut entries = tokio::fs::read_dir(&mount_dir)
            .await
            .map_err(|e| format!("Failed to read mounted DMG: {e}"))?;
        while let Some(entry) = entries
            .next_entry()
            .await
            .map_err(|e| format!("Failed scanning mounted DMG: {e}"))?
        {
            let p = entry.path();
            if p.extension()
                .and_then(|e| e.to_str())
                .is_some_and(|e| e.eq_ignore_ascii_case("app"))
            {
                found_app = Some(p);
                break;
            }
        }

        let source_app =
            found_app.ok_or_else(|| "No .app bundle found inside update DMG.".to_string())?;
        let target_app = resolve_macos_target_app();
        let staged_app = work_dir.join("Git Trident.app");

        let stage_out = Command::new("ditto")
            .args([
                &source_app.to_string_lossy().to_string(),
                &staged_app.to_string_lossy().to_string(),
            ])
            .output()
            .await
            .map_err(|e| format!("Failed to run ditto staging: {e}"))?;

        if !stage_out.status.success() {
            return Err(format!(
                "Failed to extract update app: {}",
                String::from_utf8_lossy(&stage_out.stderr).trim()
            ));
        }

        // Replace installed app atomically if possible, otherwise via ditto
        if target_app.exists() {
            tokio::fs::remove_dir_all(&target_app).await.map_err(|e| {
                format!(
                    "Unable to replace {} ({e}). You may need to install from GitHub Releases.",
                    target_app.display()
                )
            })?;
        }

        if let Some(parent) = target_app.parent() {
            let _ = tokio::fs::create_dir_all(parent).await;
        }

        if tokio::fs::rename(&staged_app, &target_app).await.is_err() {
            let copy_out = Command::new("ditto")
                .args([
                    &staged_app.to_string_lossy().to_string(),
                    &target_app.to_string_lossy().to_string(),
                ])
                .output()
                .await
                .map_err(|e| format!("Failed to copy update to Applications: {e}"))?;
            if !copy_out.status.success() {
                return Err(format!(
                    "Failed to install update into {}: {}",
                    target_app.display(),
                    String::from_utf8_lossy(&copy_out.stderr).trim()
                ));
            }
        }

        // Remove Gatekeeper quarantine attribute so relaunch works seamlessly
        let _ = Command::new("xattr")
            .args([
                "-dr",
                "com.apple.quarantine",
                &target_app.to_string_lossy(),
            ])
            .output()
            .await;

        Ok(())
    }
    .await;

    let _ = Command::new("hdiutil")
        .args(["detach", &mount_dir.to_string_lossy(), "-quiet"])
        .output()
        .await;
    let _ = tokio::fs::remove_dir_all(work_dir).await;

    install_result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_compare_semver_ordering() {
        assert_eq!(compare_semver("0.1.2", "v0.2.0"), Ordering::Less);
        assert_eq!(compare_semver("0.1.2", "0.1.10"), Ordering::Less);
        assert_eq!(compare_semver("0.2.0", "v0.2.0"), Ordering::Equal);
        assert_eq!(compare_semver("1.0.0", "0.9.9"), Ordering::Greater);
        assert_eq!(compare_semver("0.2.0", "v0.2.0-beta.1"), Ordering::Equal);
    }

    #[test]
    fn test_select_asset_for_platform_matches_mac_and_windows() {
        let assets = vec![
            ReleaseAsset {
                name: "Git.Trident_0.2.0_aarch64.dmg".to_string(),
                browser_download_url: "https://github.com/zackdu35/GitTrident/releases/download/v0.2.0/Git.Trident_0.2.0_aarch64.dmg".to_string(),
                size: 5_500_000,
            },
            ReleaseAsset {
                name: "Git.Trident_0.2.0_x64.dmg".to_string(),
                browser_download_url: "https://github.com/zackdu35/GitTrident/releases/download/v0.2.0/Git.Trident_0.2.0_x64.dmg".to_string(),
                size: 5_600_000,
            },
            ReleaseAsset {
                name: "Git.Trident_0.2.0_x64-setup.exe".to_string(),
                browser_download_url: "https://github.com/zackdu35/GitTrident/releases/download/v0.2.0/Git.Trident_0.2.0_x64-setup.exe".to_string(),
                size: 4_100_000,
            },
            ReleaseAsset {
                name: "Git.Trident_0.2.0_x64_en-US.msi".to_string(),
                browser_download_url: "https://github.com/zackdu35/GitTrident/releases/download/v0.2.0/Git.Trident_0.2.0_x64_en-US.msi".to_string(),
                size: 5_800_000,
            },
        ];

        assert_eq!(
            select_asset_for_platform(&assets, "macos", "aarch64").map(|a| a.name.as_str()),
            Some("Git.Trident_0.2.0_aarch64.dmg")
        );
        assert_eq!(
            select_asset_for_platform(&assets, "macos", "x86_64").map(|a| a.name.as_str()),
            Some("Git.Trident_0.2.0_x64.dmg")
        );
        assert_eq!(
            select_asset_for_platform(&assets, "windows", "x86_64").map(|a| a.name.as_str()),
            Some("Git.Trident_0.2.0_x64-setup.exe")
        );
        assert!(is_trusted_release_url(
            "https://github.com/zackdu35/GitTrident/releases/download/v0.2.0/Git.Trident_0.2.0_x64.dmg"
        ));
        assert!(!is_trusted_release_url("https://evil.example.com/app.dmg"));
    }
}
