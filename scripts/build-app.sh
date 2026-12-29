#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: ./scripts/build-app.sh <path/to/QuickZsh.app> [swift build flags]" >&2
  exit 1
fi

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_STAGE="$1"
shift

cd "$ROOT_DIR"
swift build -c release "$@"
BIN_PATH="$(swift build -c release "$@" --show-bin-path)"

mkdir -p "${APP_STAGE}/Contents/MacOS" "${APP_STAGE}/Contents/Resources/runtime" "${APP_STAGE}/Contents/Resources/examples"

cp "${BIN_PATH}/quickzsh" "${APP_STAGE}/Contents/MacOS/quickzsh"
strip -S "${APP_STAGE}/Contents/MacOS/quickzsh"
chmod 755 "${APP_STAGE}/Contents/MacOS/quickzsh"

rsync -a --exclude '*.test.ts' "${ROOT_DIR}/runtime/" "${APP_STAGE}/Contents/Resources/runtime/"
rsync -a "${ROOT_DIR}/examples/" "${APP_STAGE}/Contents/Resources/examples/"
rsync -a "${ROOT_DIR}/skills/" "${APP_STAGE}/Contents/Resources/skills/"
rsync -a --exclude images "${ROOT_DIR}/docs/" "${APP_STAGE}/Contents/Resources/docs/"
"${ROOT_DIR}/scripts/build-media-helper.sh" "$APP_STAGE"
cp "${ROOT_DIR}/assets/QuickZsh.icns" "${ROOT_DIR}/LICENSE" "${APP_STAGE}/Contents/Resources/"

cat > "${APP_STAGE}/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleDisplayName</key>
  <string>QuickZsh</string>
  <key>CFBundleExecutable</key>
  <string>quickzsh</string>
  <key>CFBundleIconFile</key>
  <string>QuickZsh</string>
  <key>CFBundleIdentifier</key>
  <string>com.quickzsh.app</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>QuickZsh</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>0.5.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSMinimumSystemVersion</key>
  <string>14.0</string>
  <key>LSUIElement</key>
  <true/>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSBluetoothAlwaysUsageDescription</key>
  <string>Your widgets use Bluetooth to show and connect your devices.</string>
  <key>NSAppleEventsUsageDescription</key>
  <string>Your widgets control apps such as Spotify and Music.</string>
</dict>
</plist>
PLIST

SIGN_IDENTITY="${QUICKZSH_SIGN_IDENTITY:-}"
if [[ -z "$SIGN_IDENTITY" ]] && security find-identity -p codesigning 2>/dev/null | grep -q '"QuickZsh Local Signing"'; then
  SIGN_IDENTITY="QuickZsh Local Signing"
fi
if [[ -z "$SIGN_IDENTITY" ]]; then
  SIGN_IDENTITY="-"
fi

xattr -cr "$APP_STAGE" 2>/dev/null || true
if [[ -f "${APP_STAGE}/Contents/MacOS/bun" ]]; then
  codesign --force --sign "$SIGN_IDENTITY" "${APP_STAGE}/Contents/MacOS/bun"
fi
codesign --force --sign "$SIGN_IDENTITY" "${APP_STAGE}/Contents/Frameworks/MediaRemoteAdapter.framework"
codesign --force --sign "$SIGN_IDENTITY" "$APP_STAGE"
codesign --verify --deep --strict "$APP_STAGE"
echo "Built ${APP_STAGE} (signed: ${SIGN_IDENTITY})"
