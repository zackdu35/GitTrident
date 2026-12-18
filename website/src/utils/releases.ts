export type PlatformTarget =
  | "macos-arm64"
  | "macos-x64"
  | "windows-x64"
  | "other";

export interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

export interface GitHubReleasePayload {
  tag_name: string;
  name?: string;
  html_url: string;
  published_at?: string;
  assets: GitHubReleaseAsset[];
}

export interface ResolvedDownloadOption {
  id: PlatformTarget | "windows-msi";
  label: string;
  shortLabel: string;
  ext: string;
  url: string;
  sizeLabel: string | null;
  direct: boolean;
}

export interface ResolvedRelease {
  version: string;
  releaseUrl: string;
  publishedAt: string | null;
  assets: {
    "macos-arm64": ResolvedDownloadOption;
    "macos-x64": ResolvedDownloadOption;
    "windows-x64": ResolvedDownloadOption;
    "windows-msi": ResolvedDownloadOption;
  };
}

export const GITHUB_REPO = "zackdu35/GitTrident";
export const RELEASES_PAGE_URL = `https://github.com/${GITHUB_REPO}/releases`;
export const LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;

export const INSTALL_COMMANDS = {
  macos: `curl -fsSL https://raw.githubusercontent.com/${GITHUB_REPO}/main/scripts/install.sh | bash`,
  windows: `irm https://raw.githubusercontent.com/${GITHUB_REPO}/main/scripts/install.ps1 | iex`,
};

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function resolveReleaseDownloads(
  payload: GitHubReleasePayload | null
): ResolvedRelease {
  const version = payload?.tag_name || "v0.1.0";
  const releaseUrl = payload?.html_url || RELEASES_PAGE_URL;
  const list = payload?.assets || [];

  const findAsset = (pred: (name: string) => boolean) =>
    list.find((a) => pred(a.name.toLowerCase()));

  const macArm =
    findAsset((n) => n.endsWith(".dmg") && (n.includes("aarch64") || n.includes("arm64"))) ||
    findAsset((n) => n.endsWith(".dmg") && !n.includes("x64") && !n.includes("x86_64"));

  const macIntel =
    findAsset((n) => n.endsWith(".dmg") && (n.includes("x64") || n.includes("x86_64") || n.includes("intel"))) ||
    findAsset((n) => n.endsWith(".dmg") && n !== macArm?.name.toLowerCase());

  const winExe = findAsset((n) => n.endsWith("-setup.exe") || n.endsWith(".exe"));
  const winMsi = findAsset((n) => n.endsWith(".msi"));

  const makeOpt = (
    id: ResolvedDownloadOption["id"],
    label: string,
    shortLabel: string,
    ext: string,
    asset: GitHubReleaseAsset | undefined
  ): ResolvedDownloadOption => ({
    id,
    label,
    shortLabel,
    ext,
    url: asset?.browser_download_url || releaseUrl,
    sizeLabel: asset ? formatBytes(asset.size) : null,
    direct: !!asset,
  });

  return {
    version,
    releaseUrl,
    publishedAt: payload?.published_at || null,
    assets: {
      "macos-arm64": makeOpt(
        "macos-arm64",
        "macOS (Apple Silicon)",
        "macOS Apple Silicon",
        ".dmg",
        macArm
      ),
      "macos-x64": makeOpt(
        "macos-x64",
        "macOS (Intel)",
        "macOS Intel",
        ".dmg",
        macIntel
      ),
      "windows-x64": makeOpt(
        "windows-x64",
        "Windows 10 / 11 (64-bit)",
        "Windows x64",
        ".exe",
        winExe || winMsi
      ),
      "windows-msi": makeOpt(
        "windows-msi",
        "Windows MSI Installer",
        "Windows MSI",
        ".msi",
        winMsi
      ),
    },
  };
}

export function detectPlatformFromStrings(
  userAgent: string,
  platformHint?: string,
  archHint?: string,
  webglRenderer?: string
): PlatformTarget {
  const ua = userAgent.toLowerCase();
  const plat = (platformHint || "").toLowerCase();
  const arch = (archHint || "").toLowerCase();
  const gpu = (webglRenderer || "").toLowerCase();

  if (plat.includes("win") || ua.includes("windows")) {
    return "windows-x64";
  }

  if (plat.includes("mac") || ua.includes("macintosh") || ua.includes("mac os x")) {
    if (arch.includes("arm")) return "macos-arm64";
    if (arch.includes("x86") || arch.includes("intel")) return "macos-x64";
    if (gpu.includes("apple")) return "macos-arm64";
    if (gpu.includes("intel") || gpu.includes("amd") || gpu.includes("radeon")) {
      return "macos-x64";
    }
    // Modern Macs default to Apple Silicon if undetectable
    return "macos-arm64";
  }

  return "other";
}

export async function detectClientPlatform(): Promise<PlatformTarget> {
  if (typeof navigator === "undefined") return "macos-arm64";

  let archHint = "";
  let platformHint = navigator.platform || "";

  const navAny = navigator as Navigator & {
    userAgentData?: {
      platform?: string;
      getHighEntropyValues?: (
        hints: string[]
      ) => Promise<{ architecture?: string; platform?: string }>;
    };
  };

  if (navAny.userAgentData?.platform) {
    platformHint = navAny.userAgentData.platform;
  }

  if (navAny.userAgentData?.getHighEntropyValues) {
    try {
      const vals = await navAny.userAgentData.getHighEntropyValues([
        "architecture",
        "platform",
      ]);
      if (vals.architecture) archHint = vals.architecture;
      if (vals.platform) platformHint = vals.platform;
    } catch {
      // ignore privacy restrictions
    }
  }

  let gpuRenderer = "";
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    if (gl && "getExtension" in gl) {
      const webgl = gl as WebGLRenderingContext;
      const ext = webgl.getExtension("WEBGL_debug_renderer_info");
      if (ext) {
        gpuRenderer = String(
          webgl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || ""
        );
      }
    }
  } catch {
    // ignore WebGL unavailability
  }

  return detectPlatformFromStrings(
    navigator.userAgent,
    platformHint,
    archHint,
    gpuRenderer
  );
}
