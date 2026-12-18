#!/usr/bin/env bash
set -euo pipefail

REPO="zackdu35/GitTrident"
APP_NAME="Git Trident.app"
INSTALL_DIR="/Applications"

info()  { printf "\033[1;36m==>\033[0m %s\n" "$1"; }
ok()    { printf "\033[1;32m✔\033[0m %s\n" "$1"; }
error() { printf "\033[1;31m✖\033[0m %s\n" "$1" >&2; exit 1; }

if [[ "$(uname -s)" != "Darwin" ]]; then
  error "This script is for macOS. On Windows, run: irm https://raw.githubusercontent.com/${REPO}/main/scripts/install.ps1 | iex"
fi

ARCH="$(uname -m)"
case "$ARCH" in
  arm64|aarch64) ARCH_PATTERN="aarch64" ;;
  x86_64)        ARCH_PATTERN="x64" ;;
  *)             error "Unsupported macOS architecture: $ARCH" ;;
esac

info "Fetching latest Git Trident release for macOS (${ARCH_PATTERN})..."
RELEASE_JSON="$(curl -fsSL "https://api.github.com/repos/${REPO}/releases/latest" 2>/dev/null || true)"

if [[ -z "$RELEASE_JSON" ]] || ! echo "$RELEASE_JSON" | grep -q '"browser_download_url"'; then
  error "No published release found yet at https://github.com/${REPO}/releases. Trigger the 'Build Desktop' GitHub Action or push a tag (e.g. v0.1.0) first."
fi

DMG_URL="$(echo "$RELEASE_JSON" \
  | grep -oE '"browser_download_url": *"[^"]+\.dmg"' \
  | cut -d'"' -f4 \
  | grep -i "$ARCH_PATTERN" \
  | head -n 1 || true)"

# Fallback to any .dmg if arch-specific naming wasn't matched
if [[ -z "$DMG_URL" ]]; then
  DMG_URL="$(echo "$RELEASE_JSON" \
    | grep -oE '"browser_download_url": *"[^"]+\.dmg"' \
    | cut -d'"' -f4 \
    | head -n 1 || true)"
fi

if [[ -z "$DMG_URL" ]]; then
  error "No macOS .dmg asset found in the latest release."
fi

TMP_DIR="$(mktemp -d)"
MOUNT_DIR="${TMP_DIR}/mount"
DMG_PATH="${TMP_DIR}/GitTrident.dmg"

cleanup() {
  if mount | grep -q "$MOUNT_DIR"; then
    hdiutil detach "$MOUNT_DIR" -quiet || true
  fi
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

info "Downloading $(basename "$DMG_URL")..."
curl -fL --progress-bar "$DMG_URL" -o "$DMG_PATH"

info "Mounting disk image..."
mkdir -p "$MOUNT_DIR"
hdiutil attach "$DMG_PATH" -nobrowse -quiet -mountpoint "$MOUNT_DIR"

if [[ ! -d "${MOUNT_DIR}/${APP_NAME}" ]]; then
  error "Could not find '${APP_NAME}' inside downloaded disk image."
fi

if [[ ! -w "$INSTALL_DIR" ]]; then
  INSTALL_DIR="$HOME/Applications"
  mkdir -p "$INSTALL_DIR"
fi

info "Installing ${APP_NAME} to ${INSTALL_DIR}..."
rm -rf "${INSTALL_DIR:?}/${APP_NAME}"
ditto "${MOUNT_DIR}/${APP_NAME}" "${INSTALL_DIR}/${APP_NAME}"

# Remove macOS quarantine attribute for unsigned community builds
xattr -dr com.apple.quarantine "${INSTALL_DIR}/${APP_NAME}" 2>/dev/null || true

ok "Git Trident installed to ${INSTALL_DIR}/${APP_NAME}!"
printf "\nLaunch it anytime with:\n  \033[1mopen -a \"Git Trident\"\033[0m\n\n"
