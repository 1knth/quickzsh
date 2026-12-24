/** @jsxImportSource quickzsh */
import { homedir } from "node:os";
import { join } from "node:path";
import { Icon, Image, useEffect, useState } from "quickzsh";

const DIM = "#aebfbb";
const ICON_CACHE = join(homedir(), "Library", "Caches", "quickzsh", "app-icons");
const EXTRACT_ICON = `
png="$2/\${1//\\//-}.png"
if [ ! -s "$png" ]; then
  app=""
  for folder in /Applications ~/Applications /System/Applications /System/Applications/Utilities /System/Library/CoreServices; do
    if [ -d "$folder/$1.app" ]; then
      app="$folder/$1.app"
      break
    fi
  done
  [ -n "$app" ] || exit 1
  icon=$(plutil -extract CFBundleIconFile raw "$app/Contents/Info.plist") || exit 1
  mkdir -p "$2"
  sips -s format png -Z 64 "$app/Contents/Resources/\${icon%.icns}.icns" --out "$png" >/dev/null || exit 1
fi
printf %s "$png"`;

const iconFiles = new Map<string, Promise<string>>();

function iconFile(appName: string): Promise<string> {
  if (!appName) return Promise.resolve("");
  let file = iconFiles.get(appName);
  if (!file) {
    const child = Bun.spawn(["bash", "-c", EXTRACT_ICON, "bash", appName, ICON_CACHE], { stderr: "ignore" });
    file = new Response(child.stdout).text();
    iconFiles.set(appName, file);
  }
  return file;
}

export function AppIcon({ appName, size, opacity = 1 }: { appName: string; size: number; opacity?: number }) {
  const [file, setFile] = useState("");
  useEffect(() => {
    let current = true;
    iconFile(appName).then((path) => {
      if (current) setFile(path);
    });
    return () => {
      current = false;
    };
  }, [appName]);
  if (!file) return <Icon name="macwindow" size={size * 0.8} color={DIM} />;
  return <Image src={file} width={size} height={size} opacity={opacity} />;
}
