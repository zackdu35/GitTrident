use std::collections::HashMap;
use std::path::Path;

use git2::{BranchType, Delta, DiffFormat, DiffOptions, Oid, Repository, RepositoryState, Sort, Status, StatusOptions};

use crate::graph_layout::build_commit_graph;
use crate::models::{
    BranchInfo, CommitDetail, DiffHunk, DiffLine, FileDiff, GraphRefBadge, RawCommitInput,
    RemoteBranchInfo, RepoSnapshot, StashInfo, TagInfo, WorkingFile,
};

pub fn parse_github_slug(url: &str) -> Option<String> {
    let trimmed = url.trim().trim_end_matches('/').trim_end_matches(".git");
    if let Some(rest) = trimmed.strip_prefix("git@github.com:") {
        if rest.split('/').count() == 2 {
            return Some(rest.to_string());
        }
    }
    if let Some(idx) = trimmed.find("github.com/") {
        let rest = &trimmed[idx + "github.com/".len()..];
        let parts: Vec<&str> = rest.split('/').filter(|s| !s.is_empty()).collect();
        if parts.len() >= 2 {
            return Some(format!("{}/{}", parts[0], parts[1]));
        }
    }
    None
}

fn md5_hex(input: &str) -> String {
    let digest = md5::compute(input.trim().to_lowercase().as_bytes());
    format!("{:x}", digest)
}

fn delta_to_status_code(delta: Delta) -> &'static str {
    match delta {
        Delta::Added => "A",
        Delta::Deleted => "D",
        Delta::Modified => "M",
        Delta::Renamed => "R",
        Delta::Copied => "C",
        Delta::Untracked => "?",
        Delta::Conflicted => "U",
        _ => "M",
    }
}

pub fn load_repo_snapshot(
    repo_path: &str,
    max_commits: usize,
    can_undo: bool,
    can_redo: bool,
    undo_label: Option<String>,
    redo_label: Option<String>,
) -> Result<RepoSnapshot, String> {
    let mut repo = Repository::open(repo_path)
        .map_err(|e| format!("Impossible d'ouvrir le dépôt Git ({repo_path}) : {e}"))?;

    let name = Path::new(repo_path)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("repository")
        .to_string();

    let state_label = match repo.state() {
        RepositoryState::Clean => None,
        RepositoryState::Merge => Some("MERGE EN COURS".to_string()),
        RepositoryState::Revert | RepositoryState::RevertSequence => Some("REVERT EN COURS".to_string()),
        RepositoryState::CherryPick | RepositoryState::CherryPickSequence => {
            Some("CHERRY-PICK EN COURS".to_string())
        }
        RepositoryState::Bisect => Some("BISECT".to_string()),
        RepositoryState::Rebase
        | RepositoryState::RebaseInteractive
        | RepositoryState::RebaseMerge => Some("REBASE EN COURS".to_string()),
        _ => Some("OPÉRATION EN COURS".to_string()),
    };

    // Determine HEAD state (handle unborn branch gracefully)
    let is_detached = repo.head_detached().unwrap_or(false);
    let mut head_branch: Option<String> = None;
    let mut head_sha: Option<String> = None;

    match repo.head() {
        Ok(head_ref) => {
            if !is_detached {
                head_branch = head_ref.shorthand().map(|s| s.to_string());
            }
            if let Some(oid) = head_ref.target() {
                head_sha = Some(oid.to_string());
            } else if let Ok(peeled) = head_ref.peel_to_commit() {
                head_sha = Some(peeled.id().to_string());
            }
        }
        Err(_) => {
            // Unborn HEAD: read symbolic target of HEAD if available
            if let Ok(sym) = repo.find_reference("HEAD") {
                if let Some(sym_target) = sym.symbolic_target() {
                    head_branch = Some(
                        sym_target
                            .strip_prefix("refs/heads/")
                            .unwrap_or(sym_target)
                            .to_string(),
                    );
                }
            }
        }
    }

    // Remotes & GitHub slug detection
    let mut remotes_list: Vec<String> = Vec::new();
    let mut github_slug: Option<String> = None;
    if let Ok(remotes) = repo.remotes() {
        for r_name in remotes.iter().flatten() {
            remotes_list.push(r_name.to_string());
            if let Ok(remote) = repo.find_remote(r_name) {
                if let Some(url) = remote.url() {
                    if github_slug.is_none() || r_name == "origin" {
                        if let Some(slug) = parse_github_slug(url) {
                            github_slug = Some(slug);
                        }
                    }
                }
            }
        }
    }

    // Map commit SHA -> ref badges for the graph
    let mut ref_badges_by_sha: HashMap<String, Vec<GraphRefBadge>> = HashMap::new();

    // Local branches
    let mut local_branches: Vec<BranchInfo> = Vec::new();
    let mut head_ahead: usize = 0;
    let mut head_behind: usize = 0;

    if let Ok(branches) = repo.branches(Some(BranchType::Local)) {
        for branch_res in branches {
            if let Ok((branch, _)) = branch_res {
                let b_name = match branch.name() {
                    Ok(Some(n)) => n.to_string(),
                    _ => continue,
                };
                let is_head_branch = branch.is_head();
                let target_oid = branch
                    .get()
                    .peel_to_commit()
                    .map(|c| c.id())
                    .ok();
                let target_sha = target_oid.map(|o| o.to_string()).unwrap_or_default();

                let mut upstream_name: Option<String> = None;
                let mut ahead = 0usize;
                let mut behind = 0usize;

                if let Ok(up) = branch.upstream() {
                    if let Ok(Some(un)) = up.name() {
                        upstream_name = Some(un.to_string());
                    }
                    if let (Some(local_oid), Ok(up_commit)) = (target_oid, up.get().peel_to_commit()) {
                        if let Ok((a, b)) = repo.graph_ahead_behind(local_oid, up_commit.id()) {
                            ahead = a;
                            behind = b;
                        }
                    }
                }

                if is_head_branch {
                    head_ahead = ahead;
                    head_behind = behind;
                }

                if !target_sha.is_empty() {
                    ref_badges_by_sha
                        .entry(target_sha.clone())
                        .or_default()
                        .push(GraphRefBadge {
                            name: b_name.clone(),
                            full_name: format!("refs/heads/{b_name}"),
                            kind: if is_head_branch {
                                "head".to_string()
                            } else {
                                "local".to_string()
                            },
                            is_head: is_head_branch,
                            color: String::new(),
                        });
                }

                local_branches.push(BranchInfo {
                    name: b_name,
                    is_head: is_head_branch,
                    upstream: upstream_name,
                    ahead,
                    behind,
                    target_sha,
                });
            }
        }
    }
    local_branches.sort_by(|a, b| b.is_head.cmp(&a.is_head).then_with(|| a.name.cmp(&b.name)));

    // Remote branches
    let mut remote_branches: Vec<RemoteBranchInfo> = Vec::new();
    if let Ok(branches) = repo.branches(Some(BranchType::Remote)) {
        for branch_res in branches {
            if let Ok((branch, _)) = branch_res {
                let full = match branch.name() {
                    Ok(Some(n)) => n.to_string(),
                    _ => continue,
                };
                if full.ends_with("/HEAD") {
                    continue;
                }
                let target_sha = branch
                    .get()
                    .peel_to_commit()
                    .map(|c| c.id().to_string())
                    .unwrap_or_default();

                let (remote, short_name) = match full.split_once('/') {
                    Some((r, s)) => (r.to_string(), s.to_string()),
                    None => ("origin".to_string(), full.clone()),
                };

                if !target_sha.is_empty() {
                    ref_badges_by_sha
                        .entry(target_sha.clone())
                        .or_default()
                        .push(GraphRefBadge {
                            name: full.clone(),
                            full_name: format!("refs/remotes/{full}"),
                            kind: "remote".to_string(),
                            is_head: false,
                            color: String::new(),
                        });
                }

                remote_branches.push(RemoteBranchInfo {
                    name: full,
                    remote,
                    short_name,
                    target_sha,
                });
            }
        }
    }
    remote_branches.sort_by(|a, b| a.name.cmp(&b.name));

    // Tags
    let mut tags: Vec<TagInfo> = Vec::new();
    let _ = repo.tag_foreach(|oid, name_bytes| {
        let raw_name = String::from_utf8_lossy(name_bytes).to_string();
        let clean_name = raw_name
            .strip_prefix("refs/tags/")
            .unwrap_or(&raw_name)
            .to_string();
        let commit_sha = repo
            .find_object(oid, None)
            .and_then(|obj| obj.peel_to_commit())
            .map(|c| c.id().to_string())
            .unwrap_or_else(|_| oid.to_string());

        ref_badges_by_sha
            .entry(commit_sha.clone())
            .or_default()
            .push(GraphRefBadge {
                name: clean_name.clone(),
                full_name: raw_name,
                kind: "tag".to_string(),
                is_head: false,
                color: String::new(),
            });

        tags.push(TagInfo {
            name: clean_name,
            target_sha: commit_sha,
        });
        true
    });
    tags.sort_by(|a, b| a.name.cmp(&b.name));

    // Stashes (requires &mut Repository)
    let mut stashes: Vec<StashInfo> = Vec::new();
    let _ = repo.stash_foreach(|index, message, oid| {
        stashes.push(StashInfo {
            index,
            message: message.to_string(),
            sha: oid.to_string(),
        });
        true
    });

    // Working Tree Status (Staged & Unstaged)
    let mut staged_files: Vec<WorkingFile> = Vec::new();
    let mut unstaged_files: Vec<WorkingFile> = Vec::new();

    let mut status_opts = StatusOptions::new();
    status_opts
        .include_untracked(true)
        .recurse_untracked_dirs(true)
        .renames_head_to_index(true)
        .renames_index_to_workdir(true);

    if let Ok(statuses) = repo.statuses(Some(&mut status_opts)) {
        for entry in statuses.iter() {
            let st = entry.status();
            let path = entry.path().unwrap_or("").to_string();
            if path.is_empty() {
                continue;
            }

            // Staged check
            if st.intersects(
                Status::INDEX_NEW
                    | Status::INDEX_MODIFIED
                    | Status::INDEX_DELETED
                    | Status::INDEX_RENAMED
                    | Status::INDEX_TYPECHANGE,
            ) {
                let code = if st.contains(Status::INDEX_NEW) {
                    "A"
                } else if st.contains(Status::INDEX_DELETED) {
                    "D"
                } else if st.contains(Status::INDEX_RENAMED) {
                    "R"
                } else {
                    "M"
                };
                let old_path = entry
                    .head_to_index()
                    .and_then(|d| d.old_file().path())
                    .map(|p| p.to_string_lossy().to_string());
                staged_files.push(WorkingFile {
                    path: path.clone(),
                    old_path,
                    status: code.to_string(),
                });
            }

            // Unstaged / Conflicted check
            if st.intersects(
                Status::WT_NEW
                    | Status::WT_MODIFIED
                    | Status::WT_DELETED
                    | Status::WT_RENAMED
                    | Status::WT_TYPECHANGE
                    | Status::CONFLICTED,
            ) {
                let code = if st.contains(Status::CONFLICTED) {
                    "U"
                } else if st.contains(Status::WT_NEW) {
                    "?"
                } else if st.contains(Status::WT_DELETED) {
                    "D"
                } else if st.contains(Status::WT_RENAMED) {
                    "R"
                } else {
                    "M"
                };
                let old_path = entry
                    .index_to_workdir()
                    .and_then(|d| d.old_file().path())
                    .map(|p| p.to_string_lossy().to_string());
                unstaged_files.push(WorkingFile {
                    path,
                    old_path,
                    status: code.to_string(),
                });
            }
        }
    }

    // Walk DAG commits across all branches
    let mut raw_commits: Vec<RawCommitInput> = Vec::new();
    if let Ok(mut revwalk) = repo.revwalk() {
        let _ = revwalk.set_sorting(Sort::TOPOLOGICAL | Sort::TIME);
        let _ = revwalk.push_head();
        let _ = revwalk.push_glob("refs/heads/*");
        let _ = revwalk.push_glob("refs/remotes/*");
        let _ = revwalk.push_glob("refs/tags/*");

        for oid_res in revwalk.take(max_commits) {
            let oid = match oid_res {
                Ok(o) => o,
                Err(_) => continue,
            };
            let commit = match repo.find_commit(oid) {
                Ok(c) => c,
                Err(_) => continue,
            };
            let sha = oid.to_string();
            let short_sha = sha.chars().take(7).collect();
            let summary = commit.summary().unwrap_or("(sans message)").to_string();
            let full_msg = commit.message().unwrap_or("");
            let body = full_msg
                .lines()
                .skip(1)
                .collect::<Vec<_>>()
                .join("\n")
                .trim()
                .to_string();

            let author = commit.author();
            let author_name = author.name().unwrap_or("Inconnu").to_string();
            let author_email = author.email().unwrap_or("").to_string();
            let avatar_hash = md5_hex(&author_email);
            let timestamp = commit.time().seconds();
            let parents: Vec<String> = commit.parent_ids().map(|p| p.to_string()).collect();

            let mut refs = ref_badges_by_sha.remove(&sha).unwrap_or_default();
            refs.sort_by_key(|b| match b.kind.as_str() {
                "head" => 0,
                "local" => 1,
                "remote" => 2,
                "tag" => 3,
                _ => 4,
            });

            raw_commits.push(RawCommitInput {
                sha,
                short_sha,
                summary,
                body,
                author_name,
                author_email,
                avatar_hash,
                timestamp,
                parents,
                refs,
            });
        }
    }

    let (commits, max_lanes) = build_commit_graph(raw_commits, head_sha.as_deref());

    Ok(RepoSnapshot {
        path: repo_path.to_string(),
        name,
        head_branch,
        head_sha,
        is_detached,
        ahead: head_ahead,
        behind: head_behind,
        state_label,
        local_branches,
        remote_branches,
        tags,
        stashes,
        unstaged_files,
        staged_files,
        commits,
        max_lanes,
        can_undo,
        can_redo,
        undo_label,
        redo_label,
        github_slug,
        remotes: remotes_list,
    })
}

pub fn load_commit_detail(repo_path: &str, sha: &str) -> Result<CommitDetail, String> {
    let repo = Repository::open(repo_path).map_err(|e| e.to_string())?;
    let oid = Oid::from_str(sha).map_err(|e| format!("SHA invalide : {e}"))?;
    let commit = repo.find_commit(oid).map_err(|e| e.to_string())?;

    let commit_tree = commit.tree().map_err(|e| e.to_string())?;
    let parent_tree = if commit.parent_count() > 0 {
        commit.parent(0).ok().and_then(|p| p.tree().ok())
    } else {
        None
    };

    let mut diff_opts = DiffOptions::new();
    let diff = repo
        .diff_tree_to_tree(parent_tree.as_ref(), Some(&commit_tree), Some(&mut diff_opts))
        .map_err(|e| e.to_string())?;

    let mut files: Vec<WorkingFile> = Vec::new();
    for delta in diff.deltas() {
        let new_path = delta
            .new_file()
            .path()
            .or_else(|| delta.old_file().path())
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default();
        let old_path = delta
            .old_file()
            .path()
            .map(|p| p.to_string_lossy().to_string())
            .filter(|old| old != &new_path);

        files.push(WorkingFile {
            path: new_path,
            old_path,
            status: delta_to_status_code(delta.status()).to_string(),
        });
    }

    let author = commit.author();
    let author_name = author.name().unwrap_or("Inconnu").to_string();
    let author_email = author.email().unwrap_or("").to_string();
    let full_msg = commit.message().unwrap_or("");
    let body = full_msg
        .lines()
        .skip(1)
        .collect::<Vec<_>>()
        .join("\n")
        .trim()
        .to_string();

    Ok(CommitDetail {
        sha: sha.to_string(),
        short_sha: sha.chars().take(7).collect(),
        summary: commit.summary().unwrap_or("").to_string(),
        body,
        author_name,
        author_email: author_email.clone(),
        avatar_hash: md5_hex(&author_email),
        timestamp: commit.time().seconds(),
        parents: commit.parent_ids().map(|p| p.to_string()).collect(),
        files,
    })
}

pub fn load_file_diff(
    repo_path: &str,
    file_path: &str,
    staged: bool,
    commit_sha: Option<&str>,
) -> Result<FileDiff, String> {
    let repo = Repository::open(repo_path).map_err(|e| e.to_string())?;
    let mut opts = DiffOptions::new();
    opts.pathspec(file_path)
        .context_lines(3)
        .include_untracked(true)
        .recurse_untracked_dirs(true)
        .show_untracked_content(true);

    let diff = if let Some(sha) = commit_sha {
        let oid = Oid::from_str(sha).map_err(|e| e.to_string())?;
        let commit = repo.find_commit(oid).map_err(|e| e.to_string())?;
        let commit_tree = commit.tree().map_err(|e| e.to_string())?;
        let parent_tree = if commit.parent_count() > 0 {
            commit.parent(0).ok().and_then(|p| p.tree().ok())
        } else {
            None
        };
        repo.diff_tree_to_tree(parent_tree.as_ref(), Some(&commit_tree), Some(&mut opts))
            .map_err(|e| e.to_string())?
    } else if staged {
        let head_tree = repo
            .head()
            .ok()
            .and_then(|h| h.peel_to_tree().ok());
        repo.diff_tree_to_index(head_tree.as_ref(), None, Some(&mut opts))
            .map_err(|e| e.to_string())?
    } else {
        repo.diff_index_to_workdir(None, Some(&mut opts))
            .map_err(|e| e.to_string())?
    };

    extract_file_diff(&diff, file_path)
}

fn extract_file_diff(diff: &git2::Diff<'_>, fallback_path: &str) -> Result<FileDiff, String> {
    let mut status = "M".to_string();
    let mut old_path: Option<String> = None;
    let mut path = fallback_path.to_string();
    let mut is_binary = false;
    let mut file_header_lines: Vec<String> = Vec::new();

    if let Some(delta) = diff.deltas().next() {
        status = delta_to_status_code(delta.status()).to_string();
        is_binary = delta.flags().is_binary();
        if let Some(np) = delta.new_file().path() {
            path = np.to_string_lossy().to_string();
        }
        if let Some(op) = delta.old_file().path() {
            let op_str = op.to_string_lossy().to_string();
            if op_str != path {
                old_path = Some(op_str);
            }
        }
    }

    let mut hunks: Vec<DiffHunk> = Vec::new();
    let mut additions = 0usize;
    let mut deletions = 0usize;

    let _ = diff.print(DiffFormat::Patch, |_delta, maybe_hunk, line| {
        let origin_char = line.origin();
        let content = String::from_utf8_lossy(line.content()).to_string();

        match origin_char {
            'F' => {
                // File header lines (diff --git, index, --- a/..., +++ b/...)
                file_header_lines.push(content);
            }
            'H' => {
                if let Some(h) = maybe_hunk {
                    let idx = hunks.len();
                    hunks.push(DiffHunk {
                        index: idx,
                        header: content.trim_end().to_string(),
                        old_start: h.old_start(),
                        old_lines: h.old_lines(),
                        new_start: h.new_start(),
                        new_lines: h.new_lines(),
                        lines: Vec::new(),
                        patch: String::new(),
                    });
                }
            }
            '+' | '-' | ' ' => {
                if origin_char == '+' {
                    additions += 1;
                } else if origin_char == '-' {
                    deletions += 1;
                }
                if let Some(current_hunk) = hunks.last_mut() {
                    current_hunk.lines.push(DiffLine {
                        origin: origin_char.to_string(),
                        old_lineno: line.old_lineno(),
                        new_lineno: line.new_lineno(),
                        content,
                    });
                }
            }
            '\\' => {
                // "\ No newline at end of file" — preserve inside patch via special marker line if needed
                if let Some(current_hunk) = hunks.last_mut() {
                    current_hunk.lines.push(DiffLine {
                        origin: "\\".to_string(),
                        old_lineno: None,
                        new_lineno: None,
                        content,
                    });
                }
            }
            _ => {}
        }
        true
    });

    // Assemble standalone valid unified patch for each hunk so Hunk Stage / Unstage works via `git apply`
    let base_old = old_path.as_deref().unwrap_or(&path);
    let fallback_header = if status == "?" || status == "A" {
        format!("diff --git a/{path} b/{path}\nnew file mode 100644\n--- /dev/null\n+++ b/{path}\n")
    } else if status == "D" {
        format!("diff --git a/{base_old} b/{base_old}\ndeleted file mode 100644\n--- a/{base_old}\n+++ /dev/null\n")
    } else {
        format!("diff --git a/{base_old} b/{path}\n--- a/{base_old}\n+++ b/{path}\n")
    };

    let header_block = if file_header_lines.is_empty() {
        fallback_header
    } else {
        let joined = file_header_lines.join("");
        if joined.contains("--- ") && joined.contains("+++ ") {
            joined
        } else {
            fallback_header
        }
    };

    for hunk in &mut hunks {
        let mut patch = String::with_capacity(header_block.len() + 512);
        patch.push_str(&header_block);
        if !patch.ends_with('\n') {
            patch.push('\n');
        }
        patch.push_str(&hunk.header);
        patch.push('\n');
        for l in &hunk.lines {
            if l.origin == "\\" {
                patch.push('\\');
                patch.push_str(&l.content);
            } else {
                patch.push_str(&l.origin);
                patch.push_str(&l.content);
            }
            if !patch.ends_with('\n') {
                patch.push('\n');
            }
        }
        hunk.patch = patch;
    }

    Ok(FileDiff {
        path,
        old_path,
        status,
        is_binary,
        additions,
        deletions,
        hunks,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_github_slug() {
        assert_eq!(
            parse_github_slug("https://github.com/zackdu35/GitTrident.git"),
            Some("zackdu35/GitTrident".to_string())
        );
        assert_eq!(
            parse_github_slug("git@github.com:zackdu35/GitTrident.git"),
            Some("zackdu35/GitTrident".to_string())
        );
    }

    #[test]
    fn test_load_current_repo_snapshot() {
        let manifest_dir = env!("CARGO_MANIFEST_DIR");
        let root = Path::new(manifest_dir).parent().unwrap().to_str().unwrap();
        let snap = load_repo_snapshot(root, 100, false, false, None, None)
            .expect("should load GitTrident repository snapshot");
        assert_eq!(snap.name, "GitTrident");
        assert_eq!(snap.github_slug.as_deref(), Some("zackdu35/GitTrident"));
    }
}
