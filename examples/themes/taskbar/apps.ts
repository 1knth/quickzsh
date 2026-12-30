import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { useFile, useMemo, useWindows, type RunningAppSnapshot } from "quickzsh";

const PINS_FILE = join(homedir(), "Library", "Application Support", "quickzsh", "taskbar-pins.json");
const FINDER = "/System/Library/CoreServices/Finder.app";

export interface TaskbarApp {
  path: string;
  name: string;
  pinned: boolean;
  running?: RunningAppSnapshot;
}

function decodePath(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

function readDockApps(): string[] {
  const dock = Bun.spawnSync(["defaults", "read", "com.apple.dock", "persistent-apps"]).stdout.toString();
  const urls = [...dock.matchAll(/"_CFURLString" = "file:\/\/([^"]+?)\/?";/g)];
  const decoded = urls.map(([, path]) => decodePath(path!)).filter((path): path is string => path !== null);
  return [...new Set([FINDER, ...decoded])].filter((path) => existsSync(path));
}

function readPins(content: string | null): string[] {
  if (!content) return readDockApps();
  try {
    const parsed = JSON.parse(content);
    if (Array.isArray(parsed) && parsed.every((item): item is string => typeof item === "string")) return parsed;
  } catch {}
  return readDockApps();
}

function savePins(paths: string[]) {
  mkdirSync(dirname(PINS_FILE), { recursive: true });
  writeFileSync(PINS_FILE, JSON.stringify(paths, null, 2));
}

export function mergeApps(pins: string[], running: RunningAppSnapshot[]): TaskbarApp[] {
  const unpinned = [...running];
  const apps: TaskbarApp[] = pins.map((path) => {
    const index = unpinned.findIndex((app) => basename(app.path) === basename(path));
    const [match] = index >= 0 ? unpinned.splice(index, 1) : [];
    return { path, name: match?.name ?? basename(path, ".app"), pinned: true, running: match };
  });
  for (const app of unpinned) {
    apps.push({ path: app.path, name: app.name, pinned: false, running: app });
  }
  return apps;
}

export function useTaskbarApps() {
  const { trusted, apps } = useWindows();
  const { content } = useFile(PINS_FILE);
  const pins = useMemo<string[]>(() => readPins(content), [content]);

  const togglePin = ({ path, pinned }: TaskbarApp) => {
    savePins(pinned ? pins.filter((pin) => pin !== path) : [...pins, path]);
  };

  return { trusted, apps: mergeApps(pins, apps), togglePin };
}

export function openPath(...paths: string[]) {
  Bun.spawn(["open", ...paths]);
}
