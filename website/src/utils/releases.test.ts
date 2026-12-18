import { describe, expect, it } from "vitest";
import {
  detectPlatformFromStrings,
  formatBytes,
  resolveReleaseDownloads,
  type GitHubReleasePayload,
} from "./releases";

describe("detectPlatformFromStrings", () => {
  it("detects Windows 10/11", () => {
    expect(
      detectPlatformFromStrings(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Win32"
      )
    ).toBe("windows-x64");
  });

  it("distinguishes macOS Apple Silicon vs Intel using arch or GPU hint", () => {
    expect(
      detectPlatformFromStrings(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
        "macOS",
        "arm"
      )
    ).toBe("macos-arm64");

    expect(
      detectPlatformFromStrings(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
        "MacIntel",
        "",
        "Apple M3 Pro"
      )
    ).toBe("macos-arm64");

    expect(
      detectPlatformFromStrings(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
        "MacIntel",
        "x86"
      )
    ).toBe("macos-x64");

    expect(
      detectPlatformFromStrings(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
        "MacIntel",
        "",
        "Intel Iris Plus Graphics"
      )
    ).toBe("macos-x64");
  });

  it("returns other on Linux or mobile Linux", () => {
    expect(
      detectPlatformFromStrings("Mozilla/5.0 (X11; Linux x86_64)", "Linux x86_64")
    ).toBe("other");
  });
});

describe("resolveReleaseDownloads", () => {
  it("maps macOS aarch64/x64 DMG and Windows setup.exe/msi assets accurately", () => {
    const payload: GitHubReleasePayload = {
      tag_name: "v0.1.0",
      html_url: "https://github.com/zackdu35/GitTrident/releases/tag/v0.1.0",
      assets: [
        {
          name: "Git Trident_0.1.0_aarch64.dmg",
          browser_download_url: "https://example.com/arm.dmg",
          size: 14 * 1024 * 1024,
        },
        {
          name: "Git Trident_0.1.0_x64.dmg",
          browser_download_url: "https://example.com/intel.dmg",
          size: 15 * 1024 * 1024,
        },
        {
          name: "Git Trident_0.1.0_x64-setup.exe",
          browser_download_url: "https://example.com/setup.exe",
          size: 11 * 1024 * 1024,
        },
        {
          name: "Git Trident_0.1.0_x64_en-US.msi",
          browser_download_url: "https://example.com/setup.msi",
          size: 12 * 1024 * 1024,
        },
      ],
    };

    const resolved = resolveReleaseDownloads(payload);
    expect(resolved.version).toBe("v0.1.0");
    expect(resolved.assets["macos-arm64"].url).toBe("https://example.com/arm.dmg");
    expect(resolved.assets["macos-arm64"].direct).toBe(true);
    expect(resolved.assets["macos-x64"].url).toBe("https://example.com/intel.dmg");
    expect(resolved.assets["windows-x64"].url).toBe("https://example.com/setup.exe");
    expect(resolved.assets["windows-msi"].url).toBe("https://example.com/setup.msi");
    expect(formatBytes(14 * 1024 * 1024)).toBe("14.0 MB");
  });

  it("falls back cleanly to releases page when release payload is null", () => {
    const resolved = resolveReleaseDownloads(null);
    expect(resolved.assets["macos-arm64"].direct).toBe(false);
    expect(resolved.assets["windows-x64"].direct).toBe(false);
  });
});
