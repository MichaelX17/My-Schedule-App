#!/usr/bin/env bash
set -euo pipefail

# Builds a signed-ready Linux .AppImage release artifact into release-artifacts/v<version>/.
#
# Usage:
#   ./scripts/linux/build-release.sh
#   ./scripts/linux/build-release.sh --sign --notes "Added features and fixed bugs."
#   ./scripts/linux/build-release.sh --skip-checks --sign

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"

SKIP_CHECKS=0
SIGN_MANIFEST=0
NOTES=""
PRIVATE_KEY=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-checks)
      SKIP_CHECKS=1
      shift
      ;;
    --sign)
      SIGN_MANIFEST=1
      shift
      ;;
    --notes)
      if [[ $# -lt 2 ]]; then
        echo "Error: --notes requires a text value." >&2
        exit 1
      fi
      NOTES="$2"
      shift 2
      ;;
    --private-key)
      if [[ $# -lt 2 ]]; then
        echo "Error: --private-key requires a path." >&2
        exit 1
      fi
      PRIVATE_KEY="$2"
      SIGN_MANIFEST=1
      shift 2
      ;;
    -h|--help)
      echo "Usage: $0 [--skip-checks] [--sign] [--notes <text>] [--private-key <pem-path>]"
      echo ""
      echo "Builds the Linux .AppImage and stages it in release-artifacts/v<version>/."
      echo "If MY_SCHEDULE_UPDATE_PUBKEY is not set, loads ~/.my-schedule-release/public.b64 if present."
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

cd "$ROOT_DIR"

# Auto-load public key from default key directory if not already exported
DEFAULT_PUBKEY_FILE="${HOME}/.my-schedule-release/public.b64"
if [[ -z "${MY_SCHEDULE_UPDATE_PUBKEY:-}" && -f "$DEFAULT_PUBKEY_FILE" ]]; then
  export MY_SCHEDULE_UPDATE_PUBKEY="$(tr -d '\r\n' < "$DEFAULT_PUBKEY_FILE")"
  echo "==> Loaded MY_SCHEDULE_UPDATE_PUBKEY from ${DEFAULT_PUBKEY_FILE}"
fi

if [[ -z "${MY_SCHEDULE_UPDATE_PUBKEY:-}" ]]; then
  echo "Warning: MY_SCHEDULE_UPDATE_PUBKEY is not set. This build will NOT be able to verify self-updates." >&2
  echo "         Run 'npm run release:keygen' first to generate your signing keypair." >&2
fi

VERSION="$(node -e 'console.log(JSON.parse(require("fs").readFileSync("src-tauri/tauri.conf.json","utf8")).version)')"
RELEASE_DIR="${ROOT_DIR}/release-artifacts/v${VERSION}"
mkdir -p "$RELEASE_DIR"

BUILD_ARGS=()
if [[ "$SKIP_CHECKS" -eq 1 ]]; then
  BUILD_ARGS+=("--skip-checks")
fi

"${SCRIPT_DIR}/AppImage_Compilation.sh" "${BUILD_ARGS[@]}"

BUNDLE_DIR="${ROOT_DIR}/src-tauri/target/release/bundle/appimage"
RAW_APPIMAGE="$(find "$BUNDLE_DIR" -maxdepth 1 -type f -name '*.AppImage' -printf '%T@ %p\n' 2>/dev/null | sort -n | tail -n 1 | cut -d' ' -f2-)"

if [[ -z "$RAW_APPIMAGE" || ! -f "$RAW_APPIMAGE" ]]; then
  echo "Error: No .AppImage artifact found in ${BUNDLE_DIR}" >&2
  exit 1
fi

FINAL_APPIMAGE="${RELEASE_DIR}/MyScheduleApp-v${VERSION}-linux-x86_64.AppImage"
cp -f "$RAW_APPIMAGE" "$FINAL_APPIMAGE"
chmod +x "$FINAL_APPIMAGE"

echo ""
echo "==> Staged Linux release artifact: ${FINAL_APPIMAGE}"

if [[ "$SIGN_MANIFEST" -eq 1 ]]; then
  MANIFEST_ARGS=("manifest" "--dir" "$RELEASE_DIR" "--version" "$VERSION")
  if [[ -n "$NOTES" ]]; then
    MANIFEST_ARGS+=("--notes" "$NOTES")
  fi
  if [[ -n "$PRIVATE_KEY" ]]; then
    MANIFEST_ARGS+=("--private-key" "$PRIVATE_KEY")
  fi
  node "${ROOT_DIR}/scripts/release/release-tool.mjs" "${MANIFEST_ARGS[@]}"
else
  echo ""
  echo "Next step: once you also place the Windows .zip/.exe in ${RELEASE_DIR}, run:"
  echo "  npm run release:manifest -- --dir \"${RELEASE_DIR}\" --notes \"Your release notes\""
fi
