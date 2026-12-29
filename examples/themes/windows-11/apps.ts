import { existsSync } from "node:fs";
import { basename } from "node:path";
import { useMemo, useWindows } from "quickzsh";

const FINDER = "/System/Library/CoreServices/Finder.app";

export interface App {
  path: string;
  name: string;
  running: boolean;
  active: boolean;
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

export function useApps(): App[] {
  const { apps: running } = useWindows();
  const dockApps = useMemo(readDockApps, []);
  const pinned = dockApps.map((path) => {
    const match = running.find((app) => basename(app.path) === basename(path));
    return { path, name: match?.name ?? basename(path, ".app"), running: Boolean(match), active: match?.active ?? false };
  });
  const names = new Set(dockApps.map((path) => basename(path)));
  const unpinned = running
    .filter((app) => !names.has(basename(app.path)))
    .map(({ path, name, active }) => ({ path, name, running: true, active }));
  return [...pinned, ...unpinned];
}

export function openPath(path: string) {
  Bun.spawn(["open", path]);
}
