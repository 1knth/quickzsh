#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_NAME="QuickZsh.app"
APP_DEST="/Applications/${APP_NAME}"
BIN_LINK="${HOME}/.local/bin/quickzsh"
TMP_ROOT="${TMPDIR:-/tmp}"
TMP_ROOT="${TMP_ROOT%/}"
STAGE_DIR="$(mktemp -d "${TMP_ROOT}/quickzsh-bundle.XXXXXX")"
BACKUP_DIR=""
INSTALL_SERVICE=1

for arg in "$@"; do
  case "$arg" in
    --no-service) INSTALL_SERVICE=0 ;;
    *)
      echo "Unknown flag: $arg" >&2
      exit 1
      ;;
  esac
done

cleanup() {
  rm -rf "$STAGE_DIR"
  if [[ -n "$BACKUP_DIR" && -d "$BACKUP_DIR" ]]; then
    rm -rf "$BACKUP_DIR"
  fi
}
trap cleanup EXIT

cd "$ROOT_DIR"
swift build -c release

APP_STAGE="${STAGE_DIR}/${APP_NAME}"
mkdir -p "${APP_STAGE}/Contents/MacOS" "${APP_STAGE}/Contents/Resources/runtime" "${APP_STAGE}/Contents/Resources/examples"

cp ".build/release/quickzsh" "${APP_STAGE}/Contents/MacOS/quickzsh"
chmod 755 "${APP_STAGE}/Contents/MacOS/quickzsh"

rsync -a --exclude '*.test.ts' "${ROOT_DIR}/runtime/" "${APP_STAGE}/Contents/Resources/runtime/"
rsync -a "${ROOT_DIR}/examples/" "${APP_STAGE}/Contents/Resources/examples/"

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
  <key>CFBundleIdentifier</key>
  <string>com.quickzsh.app</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>QuickZsh</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>0.2.0</string>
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
codesign --force --sign "$SIGN_IDENTITY" "$APP_STAGE"
codesign --verify --deep --strict "$APP_STAGE"

if [[ -x "${APP_DEST}/Contents/MacOS/quickzsh" ]]; then
  "${APP_DEST}/Contents/MacOS/quickzsh" stop >/dev/null 2>&1 || true
fi

if [[ -d "$APP_DEST" ]]; then
  BACKUP_DIR="$(mktemp -d "${TMP_ROOT}/quickzsh-backup.XXXXXX")"
  mv "$APP_DEST" "${BACKUP_DIR}/${APP_NAME}"
fi

if ! ditto "$APP_STAGE" "$APP_DEST"; then
  if [[ -n "$BACKUP_DIR" && -d "${BACKUP_DIR}/${APP_NAME}" ]]; then
    mv "${BACKUP_DIR}/${APP_NAME}" "$APP_DEST"
  fi
  exit 1
fi

mkdir -p "$(dirname "$BIN_LINK")"
ln -sf "${APP_DEST}/Contents/MacOS/quickzsh" "$BIN_LINK"

echo "Installed ${APP_DEST} (signed: ${SIGN_IDENTITY})"
echo "Linked CLI: ${BIN_LINK}"

if [[ "$INSTALL_SERVICE" -eq 1 ]]; then
  "${APP_DEST}/Contents/MacOS/quickzsh" service install
fi
