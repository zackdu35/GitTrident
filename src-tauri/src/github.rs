use std::collections::HashMap;
use std::path::Path;
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use reqwest::header::{ACCEPT, AUTHORIZATION, USER_AGENT};
use serde::Deserialize;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::Command;
use uuid::Uuid;

use crate::git_ops::{configure_cli_command, run_git_with_github_token};
use crate::models::{
    GitHubAccountInfo, GitHubAuthStatus, GitHubBrowserAuthPoll, GitHubBrowserAuthStart,
    GitHubPullRequest, GitHubRepoItem, SavedGitHubAccount, WorkspaceState,
};
use crate::workspaces::save_workspace_state;

#[derive(Debug, Clone)]
struct FlowStatusEntry {
    status: String, // "pending" | "completed" | "error"
    username: Option<String>,
    message: Option<String>,
}

#[derive(Default)]
pub struct BrowserAuthManager {
    flows: Arc<Mutex<HashMap<String, FlowStatusEntry>>>,
}

impl BrowserAuthManager {
    fn set_flow(&self, id: &str, entry: FlowStatusEntry) {
        if let Ok(mut map) = self.flows.lock() {
            map.insert(id.to_string(), entry);
        }
    }

    pub fn poll(&self, flow_id: &str) -> GitHubBrowserAuthPoll {
        if let Ok(map) = self.flows.lock() {
            if let Some(e) = map.get(flow_id) {
                return GitHubBrowserAuthPoll {
                    status: e.status.clone(),
                    username: e.username.clone(),
                    message: e.message.clone(),
                };
            }
        }
        GitHubBrowserAuthPoll {
            status: "error".to_string(),
            username: None,
            message: Some("Authentication session expired or not found.".to_string()),
        }
    }
}

/// Extract an 8-character GitHub OAuth device code (`XXXX-XXXX`) from CLI output lines.
pub fn extract_device_code(text: &str) -> Option<String> {
    for raw_tok in text.split_whitespace() {
        let tok = raw_tok.trim_matches(|c: char| !c.is_ascii_alphanumeric() && c != '-');
        if tok.len() == 9 && tok.as_bytes()[4] == b'-' {
            let left = &tok[..4];
            let right = &tok[5..];
            let valid_chars = |s: &str| {
                s.bytes()
                    .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit())
            };
            if valid_chars(left) && valid_chars(right) {
                return Some(tok.to_string());
            }
        }
    }
    None
}

pub fn effective_oauth_client_id(workspace: &WorkspaceState) -> Option<String> {
    if let Some(cid) = workspace
        .github_oauth_client_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        return Some(cid.to_string());
    }
    if let Ok(env_cid) = std::env::var("GIT_TRIDENT_GITHUB_CLIENT_ID") {
        let t = env_cid.trim();
        if !t.is_empty() {
            return Some(t.to_string());
        }
    }
    option_env!("GIT_TRIDENT_GITHUB_CLIENT_ID")
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
}

pub async fn is_gh_cli_available() -> bool {
    let mut cmd = Command::new("gh");
    cmd.arg("--version");
    configure_cli_command(&mut cmd);
    cmd.output()
        .await
        .map(|o| o.status.success())
        .unwrap_or(false)
}

#[derive(Deserialize)]
struct GhHostsStatus {
    hosts: HashMap<String, Vec<GhHostEntry>>,
}

#[derive(Deserialize)]
struct GhHostEntry {
    state: String,
    active: bool,
    login: String,
}

/// List all GitHub accounts currently logged in via local `gh` CLI (macOS Keychain / Windows Credential Manager).
pub async fn list_gh_cli_accounts() -> Vec<(String, bool)> {
    let mut cmd = Command::new("gh");
    cmd.args(["auth", "status", "--json", "hosts"]);
    configure_cli_command(&mut cmd);

    let Ok(out) = cmd.output().await else {
        return Vec::new();
    };
    if !out.status.success() {
        return Vec::new();
    }
    let Ok(parsed) = serde_json::from_slice::<GhHostsStatus>(&out.stdout) else {
        return Vec::new();
    };
    let Some(entries) = parsed.hosts.get("github.com") else {
        return Vec::new();
    };

    entries
        .iter()
        .filter(|e| e.state == "success" && !e.login.is_empty())
        .map(|e| (e.login.clone(), e.active))
        .collect()
}

pub async fn get_gh_cli_token_for_user(username: Option<&str>) -> Option<String> {
    let mut cmd = Command::new("gh");
    cmd.args(["auth", "token", "--hostname", "github.com"]);
    if let Some(u) = username {
        cmd.args(["--user", u]);
    }
    configure_cli_command(&mut cmd);
    let out = cmd.output().await.ok()?;
    if out.status.success() {
        let tok = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if !tok.is_empty() {
            return Some(tok);
        }
    }
    None
}

fn github_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))
}

#[derive(Debug, Clone, Deserialize)]
pub struct GhUserProfile {
    pub login: String,
    pub avatar_url: Option<String>,
    pub name: Option<String>,
}

pub async fn fetch_github_profile(token: &str) -> Result<GhUserProfile, String> {
    let client = github_client()?;
    let resp = client
        .get("https://api.github.com/user")
        .header(USER_AGENT, "GitTrident/0.1.0")
        .header(ACCEPT, "application/vnd.github+json")
        .header(AUTHORIZATION, format!("Bearer {token}"))
        .send()
        .await
        .map_err(|e| format!("Failed to reach GitHub: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        return Err(format!("GitHub rejected credentials ({status})."));
    }

    resp.json::<GhUserProfile>()
        .await
        .map_err(|e| format!("Invalid GitHub user response: {e}"))
}

/// Resolve the best GitHub token for an operation:
/// 1. If `preferred_owner` (e.g. repository owner `zackdu35`) matches a connected account, use it automatically!
/// 2. Else use active workspace group's bound account (if set).
/// 3. Else use globally active GitHub username.
/// 4. Else fall back to legacy saved PAT or active `gh` CLI token.
pub async fn resolve_github_token_for_context(
    workspace: &WorkspaceState,
    preferred_owner: Option<&str>,
) -> Option<(String, String, String)> {
    // Returns (token, source, username)
    let group_bound = workspace
        .groups
        .iter()
        .find(|g| g.id == workspace.active_group_id)
        .and_then(|g| g.github_account.as_deref());

    let gh_accounts = list_gh_cli_accounts().await;

    let find_by_username = |target: &str| -> Option<(String, String, String)> {
        let target_lc = target.to_lowercase();
        if let Some(acc) = workspace
            .github_accounts
            .iter()
            .find(|a| a.username.to_lowercase() == target_lc)
        {
            return Some((acc.token.clone(), acc.source.clone(), acc.username.clone()));
        }
        None
    };

    let priority_targets: Vec<&str> = [
        preferred_owner,
        group_bound,
        workspace.active_github_username.as_deref(),
    ]
    .into_iter()
    .flatten()
    .collect();

    for target in priority_targets {
        if let Some(found) = find_by_username(target) {
            return Some(found);
        }
        if let Some((gh_login, _)) = gh_accounts
            .iter()
            .find(|(u, _)| u.eq_ignore_ascii_case(target))
        {
            if let Some(tok) = get_gh_cli_token_for_user(Some(gh_login)).await {
                return Some((tok, "gh_cli".to_string(), gh_login.clone()));
            }
        }
    }

    // Fallback: first saved account
    if let Some(first) = workspace.github_accounts.first() {
        return Some((
            first.token.clone(),
            first.source.clone(),
            first.username.clone(),
        ));
    }

    // Fallback: legacy single PAT
    if let Some(pat) = workspace
        .github_pat
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        return Some((pat.to_string(), "pat".to_string(), String::new()));
    }

    // Fallback: active gh CLI account
    if let Some((login, _)) = gh_accounts
        .iter()
        .find(|(_, active)| *active)
        .or_else(|| gh_accounts.first())
    {
        if let Some(tok) = get_gh_cli_token_for_user(Some(login)).await {
            return Some((tok, "gh_cli".to_string(), login.clone()));
        }
    }

    if let Some(tok) = get_gh_cli_token_for_user(None).await {
        return Some((tok, "gh_cli".to_string(), String::new()));
    }

    None
}

pub async fn check_github_auth(workspace: &WorkspaceState) -> Result<GitHubAuthStatus, String> {
    let gh_available = is_gh_cli_available().await;
    let oauth_configured = effective_oauth_client_id(workspace).is_some();
    let gh_accounts = if gh_available {
        list_gh_cli_accounts().await
    } else {
        Vec::new()
    };

    // Merge saved Git Trident accounts + gh CLI accounts (dedup by lowercase username)
    let mut merged: Vec<GitHubAccountInfo> = Vec::new();
    let mut seen: Vec<String> = Vec::new();

    for acc in &workspace.github_accounts {
        let lc = acc.username.to_lowercase();
        if !seen.contains(&lc) {
            seen.push(lc);
            merged.push(GitHubAccountInfo {
                username: acc.username.clone(),
                name: acc.name.clone(),
                avatar_url: acc.avatar_url.clone(),
                source: acc.source.clone(),
                is_active: false,
            });
        }
    }

    for (login, _) in &gh_accounts {
        let lc = login.to_lowercase();
        if !seen.contains(&lc) {
            seen.push(lc);
            merged.push(GitHubAccountInfo {
                username: login.clone(),
                name: None,
                avatar_url: Some(format!("https://github.com/{login}.png?size=80")),
                source: "gh_cli".to_string(),
                is_active: false,
            });
        }
    }

    // Resolve active token & live profile
    let active_resolved = resolve_github_token_for_context(workspace, None).await;
    let Some((token, source, resolved_user)) = active_resolved else {
        return Ok(GitHubAuthStatus {
            connected: false,
            source: "none".to_string(),
            username: None,
            avatar_url: None,
            name: None,
            accounts: merged,
            gh_cli_available: gh_available,
            oauth_client_id_configured: oauth_configured,
        });
    };

    let profile = fetch_github_profile(&token).await.ok();
    let active_login = profile
        .as_ref()
        .map(|p| p.login.clone())
        .or_else(|| {
            if resolved_user.is_empty() {
                None
            } else {
                Some(resolved_user)
            }
        });

    if let Some(ref login) = active_login {
        let lc = login.to_lowercase();
        if let Some(existing) = merged.iter_mut().find(|a| a.username.to_lowercase() == lc) {
            existing.is_active = true;
            if let Some(ref p) = profile {
                existing.name = p.name.clone().or(existing.name.clone());
                existing.avatar_url = p.avatar_url.clone().or(existing.avatar_url.clone());
            }
        } else {
            merged.insert(
                0,
                GitHubAccountInfo {
                    username: login.clone(),
                    name: profile.as_ref().and_then(|p| p.name.clone()),
                    avatar_url: profile.as_ref().and_then(|p| p.avatar_url.clone()),
                    source: source.clone(),
                    is_active: true,
                },
            );
        }
    }

    Ok(GitHubAuthStatus {
        connected: active_login.is_some(),
        source,
        username: active_login,
        avatar_url: profile.as_ref().and_then(|p| p.avatar_url.clone()),
        name: profile.as_ref().and_then(|p| p.name.clone()),
        accounts: merged,
        gh_cli_available: gh_available,
        oauth_client_id_configured: oauth_configured,
    })
}

#[derive(Deserialize)]
struct DeviceCodeResponse {
    device_code: String,
    user_code: String,
    verification_uri: String,
    expires_in: u64,
    interval: Option<u64>,
}

#[derive(Deserialize)]
struct DeviceTokenResponse {
    access_token: Option<String>,
    error: Option<String>,
    error_description: Option<String>,
    interval: Option<u64>,
}

/// Starts a 1-click browser GitHub login session:
/// - Prefers native GitHub OAuth Device Flow if a Client ID is configured.
/// - Otherwise uses local official `gh auth login --web` (zero configuration required!).
pub async fn start_browser_login(
    workspace_mutex: Arc<Mutex<WorkspaceState>>,
    auth_manager: &BrowserAuthManager,
) -> Result<GitHubBrowserAuthStart, String> {
    let ws_snapshot = workspace_mutex
        .lock()
        .map_err(|e| e.to_string())?
        .clone();

    if let Some(client_id) = effective_oauth_client_id(&ws_snapshot) {
        return start_native_device_flow(client_id, workspace_mutex, auth_manager).await;
    }

    if is_gh_cli_available().await {
        return start_gh_cli_browser_flow(workspace_mutex, auth_manager).await;
    }

    Err(
        "Install GitHub CLI (`gh`) or configure a GitHub OAuth App Client ID to enable 1-click browser sign-in."
            .to_string(),
    )
}

async fn start_native_device_flow(
    client_id: String,
    workspace_mutex: Arc<Mutex<WorkspaceState>>,
    auth_manager: &BrowserAuthManager,
) -> Result<GitHubBrowserAuthStart, String> {
    let client = github_client()?;
    let resp = client
        .post("https://github.com/login/device/code")
        .header(ACCEPT, "application/json")
        .header(USER_AGENT, "GitTrident/0.1.0")
        .form(&[
            ("client_id", client_id.as_str()),
            ("scope", "repo read:user workflow"),
        ])
        .send()
        .await
        .map_err(|e| format!("Failed to start GitHub Device Flow: {e}"))?;

    if !resp.status().is_success() {
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("GitHub Device Flow error: {body}"));
    }

    let dc: DeviceCodeResponse = resp
        .json()
        .await
        .map_err(|e| format!("Invalid GitHub Device Flow response: {e}"))?;

    let flow_id = Uuid::new_v4().to_string();
    auth_manager.set_flow(
        &flow_id,
        FlowStatusEntry {
            status: "pending".to_string(),
            username: None,
            message: Some("Waiting for browser authorization...".to_string()),
        },
    );

    let flows_arc = Arc::clone(&auth_manager.flows);
    let fid = flow_id.clone();
    let device_code = dc.device_code.clone();
    let mut poll_secs = dc.interval.unwrap_or(5).max(5);
    let deadline = tokio::time::Instant::now() + Duration::from_secs(dc.expires_in.min(600));

    tokio::spawn(async move {
        while tokio::time::Instant::now() < deadline {
            tokio::time::sleep(Duration::from_secs(poll_secs)).await;
            let poll_res = client
                .post("https://github.com/login/oauth/access_token")
                .header(ACCEPT, "application/json")
                .header(USER_AGENT, "GitTrident/0.1.0")
                .form(&[
                    ("client_id", client_id.as_str()),
                    ("device_code", device_code.as_str()),
                    ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
                ])
                .send()
                .await;

            let Ok(resp) = poll_res else { continue };
            let Ok(parsed) = resp.json::<DeviceTokenResponse>().await else {
                continue;
            };

            if let Some(token) = parsed.access_token {
                match fetch_github_profile(&token).await {
                    Ok(profile) => {
                        if let Ok(mut ws) = workspace_mutex.lock() {
                            ws.github_accounts.retain(|a| {
                                !a.username.eq_ignore_ascii_case(&profile.login)
                            });
                            ws.github_accounts.push(SavedGitHubAccount {
                                username: profile.login.clone(),
                                token,
                                name: profile.name.clone(),
                                avatar_url: profile.avatar_url.clone(),
                                source: "oauth".to_string(),
                            });
                            ws.active_github_username = Some(profile.login.clone());
                            let _ = save_workspace_state(&ws);
                        }
                        if let Ok(mut map) = flows_arc.lock() {
                            map.insert(
                                fid,
                                FlowStatusEntry {
                                    status: "completed".to_string(),
                                    username: Some(profile.login),
                                    message: None,
                                },
                            );
                        }
                    }
                    Err(e) => {
                        if let Ok(mut map) = flows_arc.lock() {
                            map.insert(
                                fid,
                                FlowStatusEntry {
                                    status: "error".to_string(),
                                    username: None,
                                    message: Some(e),
                                },
                            );
                        }
                    }
                }
                return;
            }

            match parsed.error.as_deref() {
                Some("authorization_pending") => continue,
                Some("slow_down") => {
                    poll_secs = parsed.interval.unwrap_or(poll_secs + 5);
                }
                Some(err_code) => {
                    let msg = parsed
                        .error_description
                        .unwrap_or_else(|| err_code.to_string());
                    if let Ok(mut map) = flows_arc.lock() {
                        map.insert(
                            fid,
                            FlowStatusEntry {
                                status: "error".to_string(),
                                username: None,
                                message: Some(msg),
                            },
                        );
                    }
                    return;
                }
                None => {}
            }
        }

        if let Ok(mut map) = flows_arc.lock() {
            map.insert(
                fid,
                FlowStatusEntry {
                    status: "error".to_string(),
                    username: None,
                    message: Some("Sign-in timed out. Please try again.".to_string()),
                },
            );
        }
    });

    Ok(GitHubBrowserAuthStart {
        flow_id,
        mode: "device_flow".to_string(),
        user_code: dc.user_code,
        verification_uri: dc.verification_uri,
    })
}

async fn start_gh_cli_browser_flow(
    workspace_mutex: Arc<Mutex<WorkspaceState>>,
    auth_manager: &BrowserAuthManager,
) -> Result<GitHubBrowserAuthStart, String> {
    let mut cmd = Command::new("gh");
    cmd.args([
        "auth",
        "login",
        "--web",
        "--hostname",
        "github.com",
        "--git-protocol",
        "https",
        "--scopes",
        "repo,read:user,workflow",
    ])
    .stdin(Stdio::piped())
    .stdout(Stdio::piped())
    .stderr(Stdio::piped());
    configure_cli_command(&mut cmd);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to start GitHub CLI browser login: {e}"))?;

    let mut stdin = child.stdin.take();
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    let (code_tx, mut code_rx) = tokio::sync::mpsc::channel::<String>(4);

    let spawn_reader = |stream_tx: tokio::sync::mpsc::Sender<String>,
                        reader: Box<dyn tokio::io::AsyncRead + Unpin + Send>| {
        tokio::spawn(async move {
            let mut lines = BufReader::new(reader).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                if let Some(code) = extract_device_code(&line) {
                    let _ = stream_tx.send(code).await;
                }
            }
        });
    };

    if let Some(out) = stdout {
        spawn_reader(code_tx.clone(), Box::new(out));
    }
    if let Some(err) = stderr {
        spawn_reader(code_tx.clone(), Box::new(err));
    }
    drop(code_tx);

    // Wait up to 12s for GitHub CLI to emit the one-time device code
    let user_code = tokio::time::timeout(Duration::from_secs(12), code_rx.recv())
        .await
        .map_err(|_| "Timed out waiting for GitHub one-time login code.".to_string())?
        .ok_or_else(|| "GitHub CLI exited before returning a login code.".to_string())?;

    // Send Enter so `gh auth login --web` proceeds to open the browser & begin polling
    if let Some(ref mut writer) = stdin {
        let _ = writer.write_all(b"\n").await;
        let _ = writer.flush().await;
    }

    let flow_id = Uuid::new_v4().to_string();
    auth_manager.set_flow(
        &flow_id,
        FlowStatusEntry {
            status: "pending".to_string(),
            username: None,
            message: Some("Complete sign-in in your browser...".to_string()),
        },
    );

    let flows_arc = Arc::clone(&auth_manager.flows);
    let fid = flow_id.clone();

    tokio::spawn(async move {
        // Keep stdin alive until gh finishes
        let _keep_stdin = stdin;
        match child.wait().await {
            Ok(status) if status.success() => {
                let accounts = list_gh_cli_accounts().await;
                let active_login = accounts
                    .iter()
                    .find(|(_, active)| *active)
                    .or_else(|| accounts.last())
                    .map(|(u, _)| u.clone());

                if let Some(ref login) = active_login {
                    if let Ok(mut ws) = workspace_mutex.lock() {
                        ws.active_github_username = Some(login.clone());
                        let _ = save_workspace_state(&ws);
                    }
                }

                if let Ok(mut map) = flows_arc.lock() {
                    map.insert(
                        fid,
                        FlowStatusEntry {
                            status: "completed".to_string(),
                            username: active_login,
                            message: None,
                        },
                    );
                }
            }
            Ok(_) => {
                if let Ok(mut map) = flows_arc.lock() {
                    map.insert(
                        fid,
                        FlowStatusEntry {
                            status: "error".to_string(),
                            username: None,
                            message: Some(
                                "GitHub browser sign-in was cancelled or failed.".to_string(),
                            ),
                        },
                    );
                }
            }
            Err(e) => {
                if let Ok(mut map) = flows_arc.lock() {
                    map.insert(
                        fid,
                        FlowStatusEntry {
                            status: "error".to_string(),
                            username: None,
                            message: Some(e.to_string()),
                        },
                    );
                }
            }
        }
    });

    Ok(GitHubBrowserAuthStart {
        flow_id,
        mode: "gh_cli".to_string(),
        user_code,
        verification_uri: "https://github.com/login/device".to_string(),
    })
}

#[derive(Deserialize)]
struct RawGhRepo {
    full_name: String,
    name: String,
    description: Option<String>,
    private: bool,
    clone_url: String,
    ssh_url: String,
    html_url: String,
    updated_at: Option<String>,
    default_branch: Option<String>,
}

pub async fn fetch_user_repos(workspace: &WorkspaceState) -> Result<Vec<GitHubRepoItem>, String> {
    let (token, _, _) = resolve_github_token_for_context(workspace, None)
        .await
        .ok_or_else(|| {
            "Not connected to GitHub. Click 'Sign in with GitHub' to connect your account."
                .to_string()
        })?;

    let client = github_client()?;
    let resp = client
        .get("https://api.github.com/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member")
        .header(USER_AGENT, "GitTrident/0.1.0")
        .header(ACCEPT, "application/vnd.github+json")
        .header(AUTHORIZATION, format!("Bearer {token}"))
        .send()
        .await
        .map_err(|e| format!("GitHub network error: {e}"))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("GitHub API error: {txt}"));
    }

    let raw_list: Vec<RawGhRepo> = resp.json().await.map_err(|e| e.to_string())?;
    Ok(raw_list
        .into_iter()
        .map(|r| GitHubRepoItem {
            full_name: r.full_name,
            name: r.name,
            description: r.description,
            private: r.private,
            clone_url: r.clone_url,
            ssh_url: r.ssh_url,
            html_url: r.html_url,
            updated_at: r.updated_at.unwrap_or_default(),
            default_branch: r.default_branch.unwrap_or_else(|| "main".to_string()),
        })
        .collect())
}

#[derive(Deserialize)]
struct RawGhUser {
    login: String,
    avatar_url: Option<String>,
}

#[derive(Deserialize)]
struct RawGhBranchRef {
    #[serde(rename = "ref")]
    ref_name: String,
}

#[derive(Deserialize)]
struct RawGhPr {
    number: u64,
    title: String,
    state: String,
    user: RawGhUser,
    head: RawGhBranchRef,
    base: RawGhBranchRef,
    html_url: String,
    draft: Option<bool>,
    created_at: String,
}

pub async fn fetch_repo_pull_requests(
    slug: &str,
    workspace: &WorkspaceState,
) -> Result<Vec<GitHubPullRequest>, String> {
    let owner = slug.split('/').next();
    let token_opt = resolve_github_token_for_context(workspace, owner).await;
    let client = github_client()?;
    let url = format!("https://api.github.com/repos/{slug}/pulls?state=open&per_page=40");

    let mut req = client
        .get(&url)
        .header(USER_AGENT, "GitTrident/0.1.0")
        .header(ACCEPT, "application/vnd.github+json");

    if let Some((token, _, _)) = token_opt {
        req = req.header(AUTHORIZATION, format!("Bearer {token}"));
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("GitHub PR network error: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("GitHub PRs ({status}): {txt}"));
    }

    let raw_prs: Vec<RawGhPr> = resp.json().await.map_err(|e| e.to_string())?;
    Ok(raw_prs
        .into_iter()
        .map(|pr| GitHubPullRequest {
            number: pr.number,
            title: pr.title,
            state: pr.state,
            author: pr.user.login,
            author_avatar: pr.user.avatar_url,
            head_ref: pr.head.ref_name,
            base_ref: pr.base.ref_name,
            html_url: pr.html_url,
            draft: pr.draft.unwrap_or(false),
            created_at: pr.created_at,
        })
        .collect())
}

pub async fn create_github_pull_request(
    slug: &str,
    title: &str,
    body: &str,
    head: &str,
    base: &str,
    draft: bool,
    workspace: &WorkspaceState,
) -> Result<GitHubPullRequest, String> {
    let owner = slug.split('/').next();
    let (token, _, _) = resolve_github_token_for_context(workspace, owner)
        .await
        .ok_or_else(|| "GitHub authentication is required to create a Pull Request.".to_string())?;

    let client = github_client()?;
    let url = format!("https://api.github.com/repos/{slug}/pulls");
    let payload = serde_json::json!({
        "title": title,
        "body": body,
        "head": head,
        "base": base,
        "draft": draft,
    });

    let resp = client
        .post(&url)
        .header(USER_AGENT, "GitTrident/0.1.0")
        .header(ACCEPT, "application/vnd.github+json")
        .header(AUTHORIZATION, format!("Bearer {token}"))
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Failed to create PR: {e}"))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("Unable to create PR: {txt}"));
    }

    let pr: RawGhPr = resp.json().await.map_err(|e| e.to_string())?;
    Ok(GitHubPullRequest {
        number: pr.number,
        title: pr.title,
        state: pr.state,
        author: pr.user.login,
        author_avatar: pr.user.avatar_url,
        head_ref: pr.head.ref_name,
        base_ref: pr.base.ref_name,
        html_url: pr.html_url,
        draft: pr.draft.unwrap_or(false),
        created_at: pr.created_at,
    })
}

pub async fn clone_repository(
    clone_url: &str,
    destination_parent: &str,
    folder_name: &str,
    github_token: Option<&str>,
) -> Result<String, String> {
    let parent = Path::new(destination_parent);
    if !parent.exists() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| format!("Failed to create destination folder: {e}"))?;
    }
    let target = parent.join(folder_name);
    if target.exists() {
        return Err(format!(
            "Folder '{}' already exists.",
            target.to_string_lossy()
        ));
    }
    let target_str = target.to_string_lossy().to_string();
    run_git_with_github_token(
        destination_parent,
        &["clone", clone_url, &target_str],
        github_token,
    )
    .await?;
    Ok(target_str)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::TabGroup;

    #[test]
    fn test_extract_device_code_from_cli_output() {
        assert_eq!(
            extract_device_code("! First copy your one-time code: A1B2-C3D4"),
            Some("A1B2-C3D4".to_string())
        );
        assert_eq!(
            extract_device_code("Enter code: 9F4E-2B1C."),
            Some("9F4E-2B1C".to_string())
        );
        assert_eq!(
            extract_device_code("Press Enter to open https://github.com/login/device"),
            None
        );
        assert_eq!(extract_device_code("lower-case"), None);
    }

    #[tokio::test]
    async fn test_multi_account_resolution_prefers_repo_owner_then_group_then_active() {
        let ws = WorkspaceState {
            groups: vec![
                TabGroup {
                    id: "g-personal".to_string(),
                    name: "Personal".to_string(),
                    color: "#15a0bf".to_string(),
                    icon: None,
                    github_account: Some("personal_dev".to_string()),
                },
                TabGroup {
                    id: "g-work".to_string(),
                    name: "Work".to_string(),
                    color: "#9642c8".to_string(),
                    icon: None,
                    github_account: None,
                },
            ],
            tabs: Vec::new(),
            active_group_id: "g-personal".to_string(),
            active_tab_id: None,
            recent_repos: Vec::new(),
            github_pat: None,
            github_accounts: vec![
                SavedGitHubAccount {
                    username: "work_dev".to_string(),
                    token: "tok_work".to_string(),
                    name: None,
                    avatar_url: None,
                    source: "oauth".to_string(),
                },
                SavedGitHubAccount {
                    username: "personal_dev".to_string(),
                    token: "tok_personal".to_string(),
                    name: None,
                    avatar_url: None,
                    source: "oauth".to_string(),
                },
            ],
            active_github_username: Some("work_dev".to_string()),
            github_oauth_client_id: None,
        };

        // 1. Explicit repo owner match overrides group & active account
        let (tok1, _, user1) = resolve_github_token_for_context(&ws, Some("work_dev"))
            .await
            .expect("should match repo owner");
        assert_eq!(tok1, "tok_work");
        assert_eq!(user1, "work_dev");

        // 2. Non-matching owner falls back to active workspace group's pinned account
        let (tok2, _, user2) = resolve_github_token_for_context(&ws, Some("some-org"))
            .await
            .expect("should match group pinned account");
        assert_eq!(tok2, "tok_personal");
        assert_eq!(user2, "personal_dev");

        // 3. Group without pinned account falls back to globally active GitHub account
        let mut ws_work = ws.clone();
        ws_work.active_group_id = "g-work".to_string();
        let (tok3, _, user3) = resolve_github_token_for_context(&ws_work, Some("other-org"))
            .await
            .expect("should match globally active account");
        assert_eq!(tok3, "tok_work");
        assert_eq!(user3, "work_dev");
    }
}
