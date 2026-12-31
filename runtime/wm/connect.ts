import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  EMPTY_WINDOW_MANAGER_STATE,
  type WindowLayout,
  type WindowManagerConnector,
  type WindowManagerState,
  type WindowTab,
  type WorkspaceWindow,
} from "./types";

const DEFAULT_BIN_DIRS = ["/opt/homebrew/bin", "/usr/local/bin"];
const DEFAULT_POLL_MS = 1000;
const SCROLL_THROTTLE_MS = 240;
const COMMAND_TIMEOUT_MS = 5000;

export type CycleDirection = "prev" | "next";

export interface WorkspaceInput {
  name: string;
  label?: string;
  focused?: boolean;
  visible?: boolean;
  urgent?: boolean;
  output?: string;
  agent?: boolean;
  windows?: WorkspaceWindow[];
}

export interface WindowManagerStateInput {
  workspaces?: WorkspaceInput[];
  tabs?: WindowTab[];
  mode?: string | null;
  fullscreen?: boolean;
  layout?: WindowLayout;
  shortcuts?: Partial<Record<WindowLayout | "fullscreen", string>>;
}

export interface WindowManagerInfo {
  name: string;
  id?: string;
  binary?: string | string[];
  isAvailable?: () => boolean;
  pollMs?: number;
  watch?: (refresh: () => void) => (() => void) | void;
}

export type WindowManagerReader = () => Promise<WindowManagerStateInput | null | undefined>;

export interface WindowManagerActionHandlers {
  focusWorkspace: (name: string) => unknown;
  cycleWorkspace?: (direction: CycleDirection) => unknown;
  setSpace?: (top: number, bottom: number, left: number, right: number) => unknown;
  leaveMode?: () => unknown;
  focusTab?: (id: number) => unknown;
  cycleTab?: (direction: CycleDirection) => unknown;
  focusWindow?: (id: number) => unknown;
  moveWindowToWorkspace?: (windowId: number, workspaceName: string) => unknown;
  setLayout?: (layout: WindowLayout) => unknown;
  toggleFullscreen?: () => unknown;
}

function resolveBinary(candidates: string | string[]): string | null {
  const list = Array.isArray(candidates) ? candidates : [candidates];
  const dirs = (process.env.PATH ?? "").split(":").filter(Boolean);
  for (const dir of DEFAULT_BIN_DIRS) {
    if (!dirs.includes(dir)) dirs.push(dir);
  }
  for (const candidate of list) {
    if (candidate.includes("/")) {
      if (existsSync(candidate)) return candidate;
      continue;
    }
    for (const dir of dirs) {
      const fullPath = join(dir, candidate);
      if (existsSync(fullPath)) return fullPath;
    }
  }
  return null;
}

export async function run(binary: string | string[], ...args: string[]): Promise<string> {
  const resolved = resolveBinary(binary);
  if (!resolved) {
    const label = Array.isArray(binary) ? binary[0] ?? "command" : binary;
    throw new Error(`${label} not found`);
  }
  const proc = Bun.spawn([resolved, ...args], { stdout: "pipe", stderr: "ignore" });
  const timer = setTimeout(() => {
    try {
      proc.kill();
    } catch {}
  }, COMMAND_TIMEOUT_MS);
  try {
    const [stdout, exitCode] = await Promise.all([new Response(proc.stdout).text(), proc.exited]);
    if (exitCode !== 0) {
      throw new Error(`${resolved} exited with ${exitCode}`);
    }
    return stdout.trim();
  } finally {
    clearTimeout(timer);
  }
}

export async function json<T = any>(binary: string | string[], ...args: string[]): Promise<T> {
  return JSON.parse(await run(binary, ...args));
}

function normalizeState(input: WindowManagerStateInput): WindowManagerState {
  return {
    connected: true,
    workspaces: (input.workspaces ?? []).map((workspace) => ({
      name: workspace.name,
      label: workspace.label ?? workspace.name,
      focused: Boolean(workspace.focused),
      visible: workspace.visible ?? Boolean(workspace.focused),
      urgent: Boolean(workspace.urgent),
      ...(workspace.output ? { output: workspace.output } : {}),
      ...(workspace.agent ? { agent: true } : {}),
      ...(workspace.windows ? { windows: workspace.windows } : {}),
    })),
    tabs: input.tabs ?? [],
    mode: input.mode ?? null,
    fullscreen: Boolean(input.fullscreen),
    ...(input.layout ? { layout: input.layout } : {}),
    ...(input.shortcuts ? { shortcuts: input.shortcuts } : {}),
  };
}

export function createWindowManager(
  wm: WindowManagerInfo,
  read: WindowManagerReader,
  actions: WindowManagerActionHandlers,
): WindowManagerConnector {
  const id = wm.id ?? wm.name.toLowerCase().replace(/\s+/g, "-");
  const binary = wm.binary ?? (wm.isAvailable ? undefined : id);
  const pollMs = wm.pollMs ?? DEFAULT_POLL_MS;
  const listeners = new Set<(state: WindowManagerState) => void>();
  let state: WindowManagerState = EMPTY_WINDOW_MANAGER_STATE;
  let lastSerialized = JSON.stringify(EMPTY_WINDOW_MANAGER_STATE);
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  let stopWatch: (() => void) | undefined;
  let started = false;
  let refreshing = false;
  let refreshQueued = false;
  let generation = 0;
  let lastScrollMs = 0;
  let desiredSpace: { top: number; bottom: number; left: number; right: number } | null = null;
  let appliedSpaceKey = "";
  let pendingSpace: Promise<void> = Promise.resolve();

  const isAvailable = (): boolean => {
    if (wm.isAvailable) return wm.isAvailable();
    if (binary) return resolveBinary(binary) !== null;
    return true;
  };

  const emit = (next: WindowManagerState) => {
    const serialized = JSON.stringify(next);
    if (serialized === lastSerialized) return;
    const wasConnected = state.connected;
    lastSerialized = serialized;
    state = next;
    if (!wasConnected && next.connected) {
      flushSpace();
    } else if (wasConnected && !next.connected) {
      appliedSpaceKey = "";
    }
    for (const listener of listeners) {
      listener(state);
    }
  };

  const invoke = (action: () => unknown, refreshAfter: boolean, onError?: () => void) => {
    if (!isAvailable()) return;
    void (async () => {
      try {
        await action();
      } catch {
        onError?.();
        return;
      }
      if (refreshAfter) refresh();
    })();
  };

  const flushSpace = (): Promise<void> => {
    const setSpace = actions.setSpace;
    if (!setSpace || !desiredSpace || !isAvailable()) return pendingSpace;
    const { top, bottom, left, right } = desiredSpace;
    const nextKey = top === 0 && bottom === 0 && left === 0 && right === 0 ? "" : `${top}:${bottom}:${left}:${right}`;
    if (nextKey === appliedSpaceKey) return pendingSpace;
    if (!state.connected && nextKey !== "") return pendingSpace;
    const previousKey = appliedSpaceKey;
    appliedSpaceKey = nextKey;
    pendingSpace = pendingSpace
      .then(() => setSpace(top, bottom, left, right))
      .catch(() => {
        if (appliedSpaceKey === nextKey) appliedSpaceKey = previousKey;
      });
    return pendingSpace;
  };

  const refresh = () => {
    if (!started || !isAvailable()) return;
    if (refreshing) {
      refreshQueued = true;
      return;
    }
    refreshing = true;
    const gen = generation;
    void (async () => {
      try {
        const result = await read();
        if (gen !== generation) return;
        emit(result ? normalizeState(result) : EMPTY_WINDOW_MANAGER_STATE);
      } catch {
        if (gen !== generation) return;
        emit(EMPTY_WINDOW_MANAGER_STATE);
      } finally {
        if (gen !== generation) return;
        refreshing = false;
        if (refreshQueued && started) {
          refreshQueued = false;
          refresh();
        }
      }
    })();
  };

  const stop = () => {
    started = false;
    generation += 1;
    refreshing = false;
    refreshQueued = false;
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = undefined;
    }
    stopWatch?.();
    stopWatch = undefined;
    state = EMPTY_WINDOW_MANAGER_STATE;
    lastSerialized = JSON.stringify(EMPTY_WINDOW_MANAGER_STATE);
  };

  const acceptScroll = (deltaY: number): CycleDirection | null => {
    const now = Date.now();
    if (deltaY === 0 || now - lastScrollMs < SCROLL_THROTTLE_MS) return null;
    lastScrollMs = now;
    return deltaY > 0 ? "prev" : "next";
  };

  const connector: WindowManagerConnector = {
    id,
    name: wm.name,
    isAvailable,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      if (!started) {
        started = true;
        if (isAvailable()) {
          if (wm.watch) {
            const cleanup = wm.watch(refresh);
            if (typeof cleanup === "function") stopWatch = cleanup;
          }
          refresh();
          if (pollMs > 0) {
            pollTimer = setInterval(refresh, pollMs);
          }
        }
      }
      listener(state);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) stop();
      };
    },
    refresh,
    focusWorkspace(name) {
      invoke(() => actions.focusWorkspace(name), true);
    },
  };

  if (actions.cycleWorkspace) {
    const handler = actions.cycleWorkspace;
    connector.cycleWorkspace = (deltaY) => {
      const direction = acceptScroll(deltaY);
      if (!direction) return;
      invoke(() => handler(direction), true);
    };
  }
  if (actions.setSpace) {
    connector.setSpace = (top, bottom, left = 0, right = 0) => {
      desiredSpace = { top, bottom, left, right };
      void flushSpace();
    };
    connector.flushSpace = () => flushSpace();
  }
  if (actions.leaveMode) {
    const handler = actions.leaveMode;
    connector.leaveMode = () => invoke(() => handler(), true);
  }
  if (actions.focusTab) {
    const handler = actions.focusTab;
    connector.focusTab = (tabId) => invoke(() => handler(tabId), true);
  }
  if (actions.cycleTab) {
    const handler = actions.cycleTab;
    connector.cycleTab = (deltaY) => {
      const direction = acceptScroll(deltaY);
      if (!direction) return;
      invoke(() => handler(direction), true);
    };
  }
  if (actions.focusWindow) {
    const handler = actions.focusWindow;
    connector.focusWindow = (windowId) => invoke(() => handler(windowId), true);
  }
  if (actions.moveWindowToWorkspace) {
    const handler = actions.moveWindowToWorkspace;
    connector.moveWindowToWorkspace = (windowId, workspaceName) => invoke(() => handler(windowId, workspaceName), true);
  }
  if (actions.setLayout) {
    const handler = actions.setLayout;
    connector.setLayout = (layout) => invoke(() => handler(layout), true);
  }
  if (actions.toggleFullscreen) {
    const handler = actions.toggleFullscreen;
    connector.toggleFullscreen = () => invoke(() => handler(), true);
  }

  return connector;
}
