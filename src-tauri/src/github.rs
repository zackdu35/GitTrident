use std::path::Path;

use reqwest::header::{ACCEPT, AUTHORIZATION, USER_AGENT};
use serde::Deserialize;
use tokio::process::Command;

use crate::git_ops::{configure_cli_command, run_git};
use crate::models::{GitHubAuthStatus, GitHubPullRequest, GitHubRepoItem};

pub async fn resolve_github_token(saved_pat: Option<&str>) -> Option<(String, &'static str)> {
    if let Some(pat) = saved_pat {
        let trimmed = pat.trim();
        if !trimmed.is_empty() {
            return Some((trimmed.to_string(), "pat"));
        }
    }

    // Try automatic detection via installed GitHub CLI (`gh auth token`) on macOS & Windows
    let mut cmd = Command::new("gh");
    cmd.args(["auth", "token"]);
    configure_cli_command(&mut cmd);
    let out = cmd.output().await.ok()?;

    if out.status.success() {
        let tok = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if !tok.is_empty() {
            return Some((tok, "gh_cli"));
        }
    }
    None
}

fn github_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .build()
        .map_err(|e| format!("Erreur client HTTP : {e}"))
}

#[derive(Deserialize)]
struct GhUserResponse {
    login: String,
    avatar_url: Option<String>,
    name: Option<String>,
}

pub async fn check_github_auth(saved_pat: Option<&str>) -> Result<GitHubAuthStatus, String> {
    let Some((token, source)) = resolve_github_token(saved_pat).await else {
        return Ok(GitHubAuthStatus {
            connected: false,
            source: "none".to_string(),
            username: None,
            avatar_url: None,
            name: None,
        });
    };

    let client = github_client()?;
    let resp = client
        .get("https://api.github.com/user")
        .header(USER_AGENT, "GitTrident/0.1.0")
        .header(ACCEPT, "application/vnd.github+json")
        .header(AUTHORIZATION, format!("Bearer {token}"))
        .send()
        .await
        .map_err(|e| format!("Impossible de joindre GitHub : {e}"))?;

    if !resp.status().is_success() {
        return Ok(GitHubAuthStatus {
            connected: false,
            source: "none".to_string(),
            username: None,
            avatar_url: None,
            name: None,
        });
    }

    let user: GhUserResponse = resp.json().await.map_err(|e| e.to_string())?;
    Ok(GitHubAuthStatus {
        connected: true,
        source: source.to_string(),
        username: Some(user.login),
        avatar_url: user.avatar_url,
        name: user.name,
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

pub async fn fetch_user_repos(saved_pat: Option<&str>) -> Result<Vec<GitHubRepoItem>, String> {
    let (token, _) = resolve_github_token(saved_pat)
        .await
        .ok_or_else(|| "Non connecté à GitHub (connecte `gh auth login` ou ajoute un Token GitHub).".to_string())?;

    let client = github_client()?;
    let resp = client
        .get("https://api.github.com/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member")
        .header(USER_AGENT, "GitTrident/0.1.0")
        .header(ACCEPT, "application/vnd.github+json")
        .header(AUTHORIZATION, format!("Bearer {token}"))
        .send()
        .await
        .map_err(|e| format!("Erreur réseau GitHub : {e}"))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("Erreur API GitHub : {txt}"));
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
    saved_pat: Option<&str>,
) -> Result<Vec<GitHubPullRequest>, String> {
    let token_opt = resolve_github_token(saved_pat).await;
    let client = github_client()?;
    let url = format!("https://api.github.com/repos/{slug}/pulls?state=open&per_page=40");

    let mut req = client
        .get(&url)
        .header(USER_AGENT, "GitTrident/0.1.0")
        .header(ACCEPT, "application/vnd.github+json");

    if let Some((token, _)) = token_opt {
        req = req.header(AUTHORIZATION, format!("Bearer {token}"));
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("Erreur réseau GitHub PRs : {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("GitHub PRs ({status}) : {txt}"));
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
    saved_pat: Option<&str>,
) -> Result<GitHubPullRequest, String> {
    let (token, _) = resolve_github_token(saved_pat)
        .await
        .ok_or_else(|| "Authentification GitHub requise pour créer une Pull Request.".to_string())?;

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
        .map_err(|e| format!("Échec création PR : {e}"))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("Impossible de créer la PR : {txt}"));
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
) -> Result<String, String> {
    let parent = Path::new(destination_parent);
    if !parent.exists() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| format!("Impossible de créer le dossier parent : {e}"))?;
    }
    let target = parent.join(folder_name);
    if target.exists() {
        return Err(format!(
            "Le dossier '{}' existe déjà.",
            target.to_string_lossy()
        ));
    }
    let target_str = target.to_string_lossy().to_string();
    run_git(destination_parent, &["clone", clone_url, &target_str]).await?;
    Ok(target_str)
}
