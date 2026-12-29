#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 ]]; then
  echo "Usage: ./scripts/build-media-helper.sh <path/to/QuickZsh.app>" >&2
  exit 1
fi

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONTENTS="$1/Contents"
COMMIT="ca788dc4375c50433e64c7891a8002eda2018a3d"
CHECKSUM="bccf5d8b06592c55385f804e9a55b36d45feffdc801f7e4733f40a9e571d3e26"
SOURCE_DIR="${ROOT_DIR}/build/mediaremote-adapter-${COMMIT}"
ARCHIVE="${SOURCE_DIR}.tar.gz"

mkdir -p "${ROOT_DIR}/build"
if [[ ! -f "$ARCHIVE" ]]; then
  curl -fL --progress-bar -o "${ARCHIVE}.tmp" "https://github.com/ungive/mediaremote-adapter/archive/${COMMIT}.tar.gz"
  mv "${ARCHIVE}.tmp" "$ARCHIVE"
fi
echo "${CHECKSUM}  ${ARCHIVE}" | shasum -a 256 -c -
tar -xzf "$ARCHIVE" -C "${ROOT_DIR}/build"

FRAMEWORK="${CONTENTS}/Frameworks/MediaRemoteAdapter.framework"
mkdir -p "${FRAMEWORK}/Versions/A/Resources" "${CONTENTS}/Resources"
xcrun clang -dynamiclib -O2 -fobjc-arc -fvisibility=default -mmacosx-version-min=14.0 -arch arm64 -arch x86_64 \
  -I"${SOURCE_DIR}/include" -I"${SOURCE_DIR}/src" \
  "${SOURCE_DIR}"/src/adapter/*.m "${SOURCE_DIR}"/src/private/*.m "${SOURCE_DIR}"/src/utility/*.m \
  -framework Foundation -framework AppKit -framework UniformTypeIdentifiers \
  -install_name @rpath/MediaRemoteAdapter.framework/Versions/A/MediaRemoteAdapter \
  -o "${FRAMEWORK}/Versions/A/MediaRemoteAdapter"
strip -x "${FRAMEWORK}/Versions/A/MediaRemoteAdapter"

ln -sfn A "${FRAMEWORK}/Versions/Current"
ln -sfn Versions/Current/MediaRemoteAdapter "${FRAMEWORK}/MediaRemoteAdapter"
ln -sfn Versions/Current/Resources "${FRAMEWORK}/Resources"
cat > "${FRAMEWORK}/Versions/A/Resources/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key>
  <string>MediaRemoteAdapter</string>
  <key>CFBundleIdentifier</key>
  <string>com.vandenbe.MediaRemoteAdapter</string>
  <key>CFBundleName</key>
  <string>MediaRemoteAdapter</string>
  <key>CFBundlePackageType</key>
  <string>FMWK</string>
  <key>CFBundleShortVersionString</key>
  <string>0.9.1</string>
  <key>CFBundleVersion</key>
  <string>0.9.1</string>
</dict>
</plist>
PLIST

cp "${SOURCE_DIR}/bin/mediaremote-adapter.pl" "${CONTENTS}/Resources/"
cp "${SOURCE_DIR}/LICENSE" "${CONTENTS}/Resources/MEDIAREMOTE-ADAPTER-LICENSE.txt"
