import type {
  DiffLine,
  GitHubAuthStatus,
  GraphRefBadge,
  WorkingFile,
} from "../types";

export interface SplitPair {
  left: DiffLine | null;
  right: DiffLine | null;
}

export function buildSplitRows(lines: DiffLine[]): SplitPair[] {
  const rows: SplitPair[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.origin === "\\") {
      i++;
      continue;
    }
    if (line.origin === " ") {
      rows.push({ left: line, right: line });
      i++;
    } else if (line.origin === "-") {
      const dels: DiffLine[] = [];
      while (i < lines.length && lines[i].origin === "-") {
        dels.push(lines[i]);
        i++;
      }
      const adds: DiffLine[] = [];
      while (i < lines.length && lines[i].origin === "+") {
        adds.push(lines[i]);
        i++;
      }
      const maxLen = Math.max(dels.length, adds.length);
      for (let k = 0; k < maxLen; k++) {
        rows.push({
          left: dels[k] || null,
          right: adds[k] || null,
        });
      }
    } else if (line.origin === "+") {
      rows.push({ left: null, right: line });
      i++;
    } else {
      i++;
    }
  }
  return rows;
}

export interface FileTreeNode {
  folders: Record<string, FileTreeNode>;
  files: { name: string; file: WorkingFile }[];
}

export function buildFileTree(files: WorkingFile[]): FileTreeNode {
  const root: FileTreeNode = { folders: {}, files: [] };
  for (const f of files) {
    const parts = f.path.split("/");
    let cur = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const seg = parts[i];
      if (!cur.folders[seg]) cur.folders[seg] = { folders: {}, files: [] };
      cur = cur.folders[seg];
    }
    cur.files.push({ name: parts[parts.length - 1], file: f });
  }
  return root;
}

export function elideDirPath(dir: string): string {
  if (!dir) return "";
  if (dir.length <= 22) return `${dir}/`;
  return `${dir.slice(0, 18)}.../`;
}

export function authorInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return (parts[0] || "??").slice(0, 2).toUpperCase();
}

/**
 * Returns ordered candidate avatar URLs for a commit author:
 * 1. GitHub noreply email -> https://github.com/<username>.png?size=64
 * 2. Connected GitHub user avatar when author name/email matches connected account
 * 3. Gravatar by MD5 hash (?d=404 so missing avatars fail cleanly instead of default silhouette)
 */
export function resolveAuthorAvatarCandidates(
  authorName: string,
  authorEmail: string,
  avatarHash: string,
  githubStatus?: GitHubAuthStatus
): string[] {
  const urls: string[] = [];
  const email = authorEmail.trim().toLowerCase();
  const nameNorm = authorName.trim().toLowerCase();

  // 1. GitHub noreply address: 12345+user@users.noreply.github.com or user@users.noreply.github.com
  const noreplyMatch = email.match(/^(?:\d+\+)?([^@]+)@users\.noreply\.github\.com$/);
  if (noreplyMatch && noreplyMatch[1]) {
    urls.push(`https://github.com/${encodeURIComponent(noreplyMatch[1])}.png?size=64`);
  }

  // 2. Connected GitHub account match
  if (githubStatus?.connected && githubStatus.avatarUrl) {
    const ghUser = (githubStatus.username || "").trim().toLowerCase();
    const ghName = (githubStatus.name || "").trim().toLowerCase();
    if (
      (ghUser && (nameNorm === ghUser || email.startsWith(`${ghUser}@`))) ||
      (ghName && nameNorm === ghName)
    ) {
      if (!urls.includes(githubStatus.avatarUrl)) {
        urls.push(githubStatus.avatarUrl);
      }
    }
  }

  // 3. Gravatar fallback
  if (avatarHash) {
    urls.push(`https://www.gravatar.com/avatar/${avatarHash}?s=64&d=404`);
  }

  return urls;
}

export function selectPrimaryBadge(refs: GraphRefBadge[]): {
  primary: GraphRefBadge;
  hasBoth: boolean;
  extraCount: number;
} | null {
  if (!refs.length) return null;
  const primary = refs[0];
  const hasLocal = refs.some((r) => r.kind === "head" || r.kind === "local");
  const hasRemote = refs.some((r) => r.kind === "remote");
  const primaryShort =
    primary.kind === "remote"
      ? primary.name.split("/").slice(1).join("/")
      : primary.name;
  const paired =
    hasLocal &&
    hasRemote &&
    refs.some(
      (r) => r.kind === "remote" && r.name.endsWith(`/${primaryShort}`)
    );
  const shown = paired ? 2 : 1;
  return {
    primary,
    hasBoth: paired,
    extraCount: Math.max(0, refs.length - shown),
  };
}
