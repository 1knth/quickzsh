#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STAGE_DIR="$(mktemp -d "${TMPDIR:-/tmp}/quickzsh-dmg.XXXXXX")"
trap 'rm -rf "$STAGE_DIR"' EXIT

"${ROOT_DIR}/scripts/build-app.sh" "${STAGE_DIR}/QuickZsh.app" --arch arm64 --arch x86_64
ln -s /Applications "${STAGE_DIR}/Applications"
cp "${ROOT_DIR}/assets/dmg-layout" "${STAGE_DIR}/.DS_Store"

VERSION="$(plutil -extract CFBundleShortVersionString raw "${STAGE_DIR}/QuickZsh.app/Contents/Info.plist")"
DMG_PATH="${ROOT_DIR}/build/QuickZsh-${VERSION}.dmg"
mkdir -p "${ROOT_DIR}/build"
hdiutil create -quiet -ov -volname QuickZsh -srcfolder "$STAGE_DIR" -format UDZO "$DMG_PATH"
echo "Created ${DMG_PATH}"
