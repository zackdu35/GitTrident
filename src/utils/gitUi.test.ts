import { describe, expect, it } from "vitest";
import { pathBasename } from "../api";
import {
  authorInitials,
  buildFileTree,
  buildSplitRows,
  elideDirPath,
  resolveAuthorAvatarCandidates,
  selectPrimaryBadge,
} from "./gitUi";
import type {
  DiffLine,
  GitHubAuthStatus,
  GraphRefBadge,
  WorkingFile,
} from "../types";

describe("pathBasename (cross-platform)", () => {
  it("extracts folder name from macOS/Linux and Windows paths", () => {
    expect(pathBasename("/Users/zack/Documents/GitTrident")).toBe("GitTrident");
    expect(pathBasename("/Users/zack/Documents/GitTrident/")).toBe("GitTrident");
    expect(pathBasename("C:\\Users\\Zack\\Repos\\MyProject")).toBe("MyProject");
    expect(pathBasename("C:\\Users\\Zack\\Repos\\MyProject\\")).toBe("MyProject");
    expect(pathBasename("single-name")).toBe("single-name");
  });
});

describe("buildSplitRows (Diff Split alignment)", () => {
  it("aligns context, paired deletions+additions, unequal hunks, and ignores no-newline markers", () => {
    const lines: DiffLine[] = [
      { origin: " ", oldLineno: 1, newLineno: 1, content: "const a = 1;\n" },
      { origin: "-", oldLineno: 2, newLineno: null, content: "const b = 2;\n" },
      { origin: "-", oldLineno: 3, newLineno: null, content: "const c = 3;\n" },
      { origin: "+", oldLineno: null, newLineno: 2, content: "const b = 20;\n" },
      { origin: "\\", oldLineno: null, newLineno: null, content: " No newline at end of file\n" },
      { origin: "+", oldLineno: null, newLineno: 3, content: "const d = 4;\n" },
    ];

    const rows = buildSplitRows(lines);
    expect(rows).toHaveLength(4);
    // Row 0: shared context
    expect(rows[0].left?.oldLineno).toBe(1);
    expect(rows[0].right?.newLineno).toBe(1);
    // Row 1: first deletion paired with first addition
    expect(rows[1].left?.oldLineno).toBe(2);
    expect(rows[1].right?.newLineno).toBe(2);
    // Row 2: second deletion with empty right slot
    expect(rows[2].left?.oldLineno).toBe(3);
    expect(rows[2].right).toBeNull();
    // Row 3: standalone addition after ignored no-newline marker
    expect(rows[3].left).toBeNull();
    expect(rows[3].right?.newLineno).toBe(3);
  });
});

describe("buildFileTree & elideDirPath", () => {
  it("builds nested folder hierarchy from flat Git paths", () => {
    const files: WorkingFile[] = [
      { path: "README.md", status: "M" },
      { path: "src/components/RightPanel.tsx", status: "M" },
      { path: "src/components/DiffViewer.tsx", status: "A" },
      { path: "src/App.tsx", status: "M" },
    ];

    const tree = buildFileTree(files);
    expect(tree.files.map((f) => f.name)).toEqual(["README.md"]);
    expect(Object.keys(tree.folders)).toEqual(["src"]);
    expect(tree.folders.src.files.map((f) => f.name)).toEqual(["App.tsx"]);
    expect(
      tree.folders.src.folders.components.files.map((f) => f.name)
    ).toEqual(["RightPanel.tsx", "DiffViewer.tsx"]);
  });

  it("elides long directory prefixes while preserving short ones", () => {
    expect(elideDirPath("")).toBe("");
    expect(elideDirPath("src/components")).toBe("src/components/");
    expect(
      elideDirPath("device-management/device-management-kit/src/common")
    ).toBe("device-management/.../");
  });
});

describe("selectPrimaryBadge & authorInitials", () => {
  it("pairs local and matching origin remote badges and counts extras", () => {
    const refs: GraphRefBadge[] = [
      {
        name: "main",
        fullName: "refs/heads/main",
        kind: "head",
        isHead: true,
        color: "#15a0bf",
      },
      {
        name: "origin/main",
        fullName: "refs/remotes/origin/main",
        kind: "remote",
        isHead: false,
        color: "#15a0bf",
      },
      {
        name: "v1.0.0",
        fullName: "refs/tags/v1.0.0",
        kind: "tag",
        isHead: false,
        color: "#15a0bf",
      },
    ];

    const res = selectPrimaryBadge(refs);
    expect(res).not.toBeNull();
    expect(res?.primary.name).toBe("main");
    expect(res?.hasBoth).toBe(true);
    expect(res?.extraCount).toBe(1);
    expect(selectPrimaryBadge([])).toBeNull();
  });

  it("computes two-letter author initials safely", () => {
    expect(authorInitials("Zaccharie Bouvy")).toBe("ZB");
    expect(authorInitials("Ada")).toBe("AD");
    expect(authorInitials("   ")).toBe("??");
  });
});

describe("resolveAuthorAvatarCandidates", () => {
  it("resolves GitHub noreply email, connected GitHub account match, and Gravatar fallback", () => {
    const gh: GitHubAuthStatus = {
      connected: true,
      source: "gh_cli",
      username: "zchbouvy",
      name: "Zaccharie Bouvy",
      avatarUrl: "https://avatars.githubusercontent.com/u/12345?v=4",
      accounts: [],
      ghCliAvailable: true,
      oauthClientIdConfigured: false,
    };

    const noreplyUrls = resolveAuthorAvatarCandidates(
      "Someone",
      "99999+octocat@users.noreply.github.com",
      "abc123",
      gh
    );
    expect(noreplyUrls[0]).toBe("https://github.com/octocat.png?size=64");
    expect(noreplyUrls[1]).toContain("gravatar.com/avatar/abc123");

    const matchedGhUrls = resolveAuthorAvatarCandidates(
      "Zaccharie BOUVY",
      "work@company.com",
      "def456",
      gh
    );
    expect(matchedGhUrls[0]).toBe("https://avatars.githubusercontent.com/u/12345?v=4");
    expect(matchedGhUrls[1]).toContain("gravatar.com/avatar/def456");
  });
});
