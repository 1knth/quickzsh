import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { useEffect, useFrontApp, useState } from "quickzsh";
import { AGENT_WORKSPACE, ring, useRing, type RingWindow } from "./ring";

const STATE_DIR = join(homedir(), "Library", "Application Support", "quickzsh");
const PINNED_FILE = join(STATE_DIR, "pinned-apps.json");
const DEFAULT_PINNED = ["Finder", "Safari", "Messages", "Notes", "Music", "Terminal"];
const RUNNING_POLL_MS = 2500;
const LIST_FOREGROUND_APPS = `
/usr/bin/lsappinfo list | awk '
  /^[[:space:]]*[0-9]+\\)/ {
    if (match($0, /"[^"]+"/)) name = substr($0, RSTART+1, RLENGTH-2)
    else name = ""
  }
  /type="Foreground"/ && name != "" { print name }
'`;

interface AppWindow extends RingWindow {
  onScreen: boolean;
}

export interface TaskbarApp {
  name: string;
  pinned: boolean;
  running: boolean;
  windows: AppWindow[];
  onScreen: boolean;
  focused: boolean;
  urgent: boolean;
}

export function loadPinnedApps(filePath = PINNED_FILE): string[] {
  if (!existsSync(filePath)) return DEFAULT_PINNED;
  try {
    const parsed: unknown = JSON.parse(readFileSync(filePath, "utf8"));
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string")) {
      return parsed;
    }
  } catch {}
  return DEFAULT_PINNED;
}

export function savePinnedApps(names: string[], filePath = PINNED_FILE) {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, JSON.stringify(names));
}

async function listForegroundApps(): Promise<string[]> {
  try {
    const proc = Bun.spawn(["bash", "-c", LIST_FOREGROUND_APPS], { stdout: "pipe", stderr: "ignore" });
    const text = await new Response(proc.stdout).text();
    await proc.exited;
    const names: string[] = [];
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (trimmed && !names.includes(trimmed)) names.push(trimmed);
    }
    return names;
  } catch {
    return [];
  }
}

function useRunningApps(enabled: boolean, frontAppName: string): string[] {
  const [running, setRunning] = useState<string[]>([]);

  useEffect(() => {
    if (!enabled) {
      setRunning((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    let active = true;
    let inFlight = false;
    const refresh = async () => {
      if (inFlight) return;
      inFlight = true;
      const next = await listForegroundApps();
      inFlight = false;
      if (active) {
        setRunning((prev) =>
          prev.length === next.length && prev.every((item, index) => item === next[index]) ? prev : next,
        );
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), RUNNING_POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [enabled, frontAppName]);

  return running;
}

export function useTaskbarApps() {
  const { connected, windows, workspaces } = useRing();
  const { name: frontAppName } = useFrontApp();
  const runningApps = useRunningApps(!connected, frontAppName);
  const [pinned, setPinned] = useState(() => loadPinnedApps());

  let apps: TaskbarApp[];
  if (connected) {
    const visible = workspaces.filter((workspace) => workspace.visible).map(({ name }) => name);
    const open: AppWindow[] = windows
      .map((window) => ({ ...window, onScreen: visible.includes(window.workspace) }))
      .filter((window) => Boolean(window.appName) && (window.onScreen || window.workspace !== AGENT_WORKSPACE))
      .sort((a, b) => a.conId - b.conId);

    const names = new Set([...pinned, ...open.map((window) => window.appName)]);
    apps = [...names].map((name) => {
      const own = open.filter((window) => window.appName === name);
      return {
        name,
        pinned: pinned.includes(name),
        running: own.length > 0,
        windows: own,
        onScreen: own.some((window) => window.onScreen),
        focused: own.some((window) => window.focused),
        urgent: own.some((window) => window.urgent),
      };
    });
  } else {
    const runningSet = new Set(runningApps);
    const names = new Set([...pinned, ...runningApps]);
    apps = [...names].map((name) => {
      const running = runningSet.has(name);
      return {
        name,
        pinned: pinned.includes(name),
        running,
        windows: [],
        onScreen: running,
        focused: running && name === frontAppName,
        urgent: false,
      };
    });
  }

  const togglePin = (name: string) => {
    const next = pinned.includes(name)
      ? pinned.filter((other) => other !== name)
      : [...pinned, name];
    setPinned(next);
    savePinnedApps(next);
  };

  return { apps, togglePin };
}

export function activate({ name, windows }: TaskbarApp) {
  if (windows.length === 0) {
    openApp(name);
    return;
  }
  const focused = windows.findIndex((window) => window.focused);
  const next =
    focused === -1
      ? (windows.find((window) => window.onScreen) ?? windows[0])
      : windows[(focused + 1) % windows.length];
  ring.focusWindow(next.conId);
}

export function openApp(name: string) {
  Bun.spawn(["open", "-a", name]);
}

export function openSettings(pane: string) {
  Bun.spawn(["open", `x-apple.systempreferences:${pane}`]);
}
