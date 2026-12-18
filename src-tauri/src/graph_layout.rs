use crate::models::{CommitNode, RawCommitInput, RowSegment};

/// Dark theme 10-color harmonious jewel-tone commit graph palette
pub const RAIL_PALETTE: &[&str] = &[
    "#15a0bf", // 0: Teal Cyan (reserved for primary lane 0)
    "#3a72d6", // 1: Royal Cobalt Blue
    "#9642c8", // 2: Rich Violet / Purple
    "#c24692", // 3: Deep Orchid Magenta
    "#c85258", // 4: Muted Crimson
    "#cf7538", // 5: Burnt Orange
    "#bfa035", // 6: Warm Ochre Gold
    "#5ba356", // 7: Muted Leaf Green
    "#2e9c74", // 8: Deep Emerald
    "#288fa3", // 9: Deep Ocean Teal
];

fn next_branch_color(next_color_idx: &mut usize, lane: usize) -> String {
    if lane == 0 && *next_color_idx == 0 {
        *next_color_idx = 1;
        return RAIL_PALETTE[0].to_string();
    }
    let side_count = RAIL_PALETTE.len() - 1;
    let idx = 1 + ((*next_color_idx).saturating_sub(1) % side_count);
    *next_color_idx += 1;
    RAIL_PALETTE[idx].to_string()
}

#[derive(Debug, Clone)]
struct ActiveSlot {
    expected_sha: String,
    color: String,
}

pub fn build_commit_graph(raw_commits: Vec<RawCommitInput>, head_sha: Option<&str>) -> (Vec<CommitNode>, usize) {
    let mut active_lanes: Vec<Option<ActiveSlot>> = Vec::new();
    let mut next_color_idx: usize = 0;
    let mut max_lanes: usize = 1;
    let mut result: Vec<CommitNode> = Vec::with_capacity(raw_commits.len());

    for raw in raw_commits {
        // 1. Identify which active lanes from the row above expect this commit
        let mut matching_lanes: Vec<usize> = Vec::new();
        for (idx, slot) in active_lanes.iter().enumerate() {
            if let Some(s) = slot {
                if s.expected_sha == raw.sha {
                    matching_lanes.push(idx);
                }
            }
        }

        // 2. Determine this commit's lane & color
        let (commit_lane, commit_color) = if !matching_lanes.is_empty() {
            let primary = matching_lanes[0];
            let color = active_lanes[primary]
                .as_ref()
                .map(|s| s.color.clone())
                .unwrap_or_else(|| RAIL_PALETTE[0].to_string());
            (primary, color)
        } else {
            let free_idx = active_lanes.iter().position(|s| s.is_none());
            let lane = match free_idx {
                Some(idx) => idx,
                None => {
                    active_lanes.push(None);
                    active_lanes.len() - 1
                }
            };
            let color = next_branch_color(&mut next_color_idx, lane);
            (lane, color)
        };

        // 3. Build top_segments (y: 0 -> row center) from active_lanes entering this row
        let mut top_segments: Vec<RowSegment> = Vec::new();
        for (idx, slot) in active_lanes.iter().enumerate() {
            if let Some(s) = slot {
                if s.expected_sha == raw.sha {
                    top_segments.push(RowSegment {
                        from_lane: idx,
                        to_lane: commit_lane,
                        color: s.color.clone(),
                    });
                } else {
                    top_segments.push(RowSegment {
                        from_lane: idx,
                        to_lane: idx,
                        color: s.color.clone(),
                    });
                }
            }
        }

        // 4. Clear all slots that terminated into this commit
        for idx in &matching_lanes {
            active_lanes[*idx] = None;
        }

        // Snapshot which lanes continue straight through the bottom half untouched
        let mut passthrough_bottom: Vec<RowSegment> = Vec::new();
        for (idx, slot) in active_lanes.iter().enumerate() {
            if let Some(s) = slot {
                passthrough_bottom.push(RowSegment {
                    from_lane: idx,
                    to_lane: idx,
                    color: s.color.clone(),
                });
            }
        }

        // 5. Connect this commit to its parents in the bottom half (y: row center -> row bottom)
        let mut bottom_segments = passthrough_bottom;

        for (p_idx, parent_sha) in raw.parents.iter().enumerate() {
            if p_idx == 0 {
                // First parent stays on commit_lane with commit_color so branches maintain clean vertical rails
                if commit_lane >= active_lanes.len() {
                    active_lanes.resize(commit_lane + 1, None);
                }
                active_lanes[commit_lane] = Some(ActiveSlot {
                    expected_sha: parent_sha.clone(),
                    color: commit_color.clone(),
                });
                bottom_segments.push(RowSegment {
                    from_lane: commit_lane,
                    to_lane: commit_lane,
                    color: commit_color.clone(),
                });
            } else {
                // Merge parent: reuse an existing lane already expecting parent_sha if available, else allocate a new lane
                let existing = active_lanes
                    .iter()
                    .enumerate()
                    .find_map(|(idx, slot)| {
                        slot.as_ref().and_then(|s| {
                            if &s.expected_sha == parent_sha {
                                Some((idx, s.color.clone()))
                            } else {
                                None
                            }
                        })
                    });

                let (target_lane, merge_color) = match existing {
                    Some((idx, col)) => (idx, col),
                    None => {
                        let free_idx = active_lanes.iter().position(|s| s.is_none());
                        let idx = match free_idx {
                            Some(i) => i,
                            None => {
                                active_lanes.push(None);
                                active_lanes.len() - 1
                            }
                        };
                        let col = next_branch_color(&mut next_color_idx, idx);
                        active_lanes[idx] = Some(ActiveSlot {
                            expected_sha: parent_sha.clone(),
                            color: col.clone(),
                        });
                        (idx, col)
                    }
                };

                bottom_segments.push(RowSegment {
                    from_lane: commit_lane,
                    to_lane: target_lane,
                    color: merge_color,
                });
            }
        }

        // Trim trailing None lanes to keep active_lanes compact
        while active_lanes.last().is_some_and(|s| s.is_none()) {
            active_lanes.pop();
        }

        max_lanes = max_lanes.max(commit_lane + 1).max(active_lanes.len());

        // Color ref badges consistently with the commit's rail color
        let mut refs = raw.refs;
        for badge in &mut refs {
            if badge.color.is_empty() {
                badge.color = commit_color.clone();
            }
        }

        let is_merge = raw.parents.len() > 1;
        let is_head = head_sha.is_some_and(|h| h == raw.sha);

        result.push(CommitNode {
            sha: raw.sha,
            short_sha: raw.short_sha,
            summary: raw.summary,
            body: raw.body,
            author_name: raw.author_name,
            author_email: raw.author_email,
            avatar_hash: raw.avatar_hash,
            timestamp: raw.timestamp,
            parents: raw.parents,
            lane: commit_lane,
            color: commit_color,
            is_merge,
            is_head,
            top_segments,
            bottom_segments,
            refs,
        });
    }

    (result, max_lanes)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dummy_commit(sha: &str, parents: &[&str]) -> RawCommitInput {
        RawCommitInput {
            sha: sha.to_string(),
            short_sha: sha.to_string(),
            summary: format!("Commit {sha}"),
            body: String::new(),
            author_name: "Zack".to_string(),
            author_email: "zack@example.com".to_string(),
            avatar_hash: String::new(),
            timestamp: 0,
            parents: parents.iter().map(|s| (*s).to_string()).collect(),
            refs: Vec::new(),
        }
    }

    #[test]
    fn test_fork_and_merge_diamond_graph() {
        // M2 (merges M1 and F1) -> F1 (parent C1) -> M1 (parent C1) -> C1 (root)
        let commits = vec![
            dummy_commit("M2", &["M1", "F1"]),
            dummy_commit("F1", &["C1"]),
            dummy_commit("M1", &["C1"]),
            dummy_commit("C1", &[]),
        ];

        let (nodes, max_lanes) = build_commit_graph(commits, Some("M2"));
        assert_eq!(nodes.len(), 4);
        assert_eq!(max_lanes, 2);

        // M2 is on lane 0, head & merge
        assert_eq!(nodes[0].lane, 0);
        assert!(nodes[0].is_merge);
        assert!(nodes[0].is_head);
        assert_eq!(nodes[0].bottom_segments.len(), 2);

        // F1 is on lane 1 while lane 0 passes through
        assert_eq!(nodes[1].lane, 1);
        assert_eq!(nodes[1].top_segments.len(), 2);

        // M1 is on lane 0 while lane 1 passes through
        assert_eq!(nodes[2].lane, 0);

        // C1 converges both lane 0 and lane 1 into lane 0, and has no bottom segments
        assert_eq!(nodes[3].lane, 0);
        assert_eq!(nodes[3].top_segments.len(), 2);
        assert!(nodes[3].top_segments.iter().any(|s| s.from_lane == 1 && s.to_lane == 0));
        assert!(nodes[3].bottom_segments.is_empty());
    }

    #[test]
    fn test_empty_and_single_commit_graph() {
        let (empty, max_empty) = build_commit_graph(vec![], None);
        assert!(empty.is_empty());
        assert_eq!(max_empty, 1);

        let (single, max_single) = build_commit_graph(vec![dummy_commit("R1", &[])], Some("R1"));
        assert_eq!(single.len(), 1);
        assert_eq!(max_single, 1);
        assert_eq!(single[0].lane, 0);
        assert_eq!(single[0].color, RAIL_PALETTE[0]);
        assert!(single[0].is_head);
        assert!(!single[0].is_merge);
        assert!(single[0].top_segments.is_empty());
        assert!(single[0].bottom_segments.is_empty());
    }

    #[test]
    fn test_linear_history_has_no_dangling_rails() {
        let commits = vec![
            dummy_commit("C3", &["C2"]),
            dummy_commit("C2", &["C1"]),
            dummy_commit("C1", &[]),
        ];
        let (nodes, max_lanes) = build_commit_graph(commits, Some("C3"));
        assert_eq!(max_lanes, 1);
        assert!(nodes[0].top_segments.is_empty());
        assert_eq!(nodes[0].bottom_segments.len(), 1);
        assert_eq!(nodes[1].top_segments.len(), 1);
        assert_eq!(nodes[1].bottom_segments.len(), 1);
        assert_eq!(nodes[2].top_segments.len(), 1);
        assert!(nodes[2].bottom_segments.is_empty());
        // All commits remain on lane 0 with primary cyan color
        assert!(nodes.iter().all(|n| n.lane == 0 && n.color == RAIL_PALETTE[0]));
    }

    #[test]
    fn test_parallel_unmerged_branches_reserve_lane0_color() {
        // Three independent branch tips converging on common ancestor Base
        let commits = vec![
            dummy_commit("A1", &["Base"]),
            dummy_commit("B1", &["Base"]),
            dummy_commit("C1", &["Base"]),
            dummy_commit("Base", &[]),
        ];
        let (nodes, max_lanes) = build_commit_graph(commits, Some("A1"));
        assert_eq!(max_lanes, 3);
        assert_eq!(nodes[0].lane, 0);
        assert_eq!(nodes[1].lane, 1);
        assert_eq!(nodes[2].lane, 2);
        assert_eq!(nodes[0].color, RAIL_PALETTE[0]);
        assert_ne!(nodes[1].color, RAIL_PALETTE[0]);
        assert_ne!(nodes[2].color, RAIL_PALETTE[0]);
        assert_ne!(nodes[1].color, nodes[2].color);

        // At Base (lane 0), all 3 incoming lanes converge into lane 0
        assert_eq!(nodes[3].lane, 0);
        assert_eq!(nodes[3].top_segments.len(), 3);
        assert!(nodes[3].top_segments.iter().all(|s| s.to_lane == 0));
    }

    #[test]
    fn test_octopus_merge_three_parents() {
        let commits = vec![
            dummy_commit("Octo", &["P1", "P2", "P3"]),
            dummy_commit("P3", &["Root"]),
            dummy_commit("P2", &["Root"]),
            dummy_commit("P1", &["Root"]),
            dummy_commit("Root", &[]),
        ];
        let (nodes, max_lanes) = build_commit_graph(commits, Some("Octo"));
        assert!(nodes[0].is_merge);
        assert_eq!(nodes[0].bottom_segments.len(), 3);
        assert_eq!(max_lanes, 3);
        assert_eq!(nodes[4].top_segments.len(), 3);
        assert!(nodes[4].bottom_segments.is_empty());
    }

    #[test]
    fn test_side_branch_color_wraparound_never_collides_with_primary_lane() {
        let mut idx = 0usize;
        let primary = next_branch_color(&mut idx, 0);
        assert_eq!(primary, RAIL_PALETTE[0]);
        for i in 0..30 {
            let side = next_branch_color(&mut idx, (i % 4) + 1);
            assert_ne!(
                side, RAIL_PALETTE[0],
                "Side branch color at iteration {i} should never collide with lane 0 primary color"
            );
        }
    }
}
