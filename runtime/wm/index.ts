import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { MenuBarTheme } from "../protocol";
import { setMenuBar, setWindowManagerFullscreen, useControl, useEffect, useRef, useState } from "../reconciler";
import { aerospaceConnector } from "./aerospace";
import {
  createWindowManager,
  type WindowManagerActionHandlers,
  type WindowManagerInfo,
  type WindowManagerReader,
} from "./connect";
import { ringConnector } from "./ring";
import {
  EMPTY_WINDOW_MANAGER_STATE,
  type WindowManagerConnector,
  type WindowManagerSnapshot,
  type WindowManagerState,
} from "./types";
import { yabaiConnector } from "./yabai";

const STATE_DIR = join(homedir(), "Library", "Application Support", "quickzsh");
const ACTIVE_WM_FILE = join(STATE_DIR, "active-wm");
const connectors: WindowManagerConnector[] = [ringConnector, aerospaceConnector, yabaiConnector];
const registryListeners = new Set<() => void>();
const connectorSubs = new Map<
  WindowManagerConnector,
  { listeners: Set<(state: WindowManagerState) => void>; unsub: () => void }
>();
let preferredId: string | null = null;
let preferenceLoaded = false;

function subscribeConnector(
  connector: WindowManagerConnector,
  listener: (state: WindowManagerState) => void,
): () => void {
  let entry = connectorSubs.get(connector);
  if (!entry) {
    const listeners = new Set<(state: WindowManagerState) => void>();
    const unsub = connector.subscribe((state) => {
      if (connector === getWindowManager()) {
        setWindowManagerFullscreen(state.fullscreen);
      }
      for (const notify of listeners) notify(state);
    });
    entry = { listeners, unsub };
    connectorSubs.set(connector, entry);
  }
  entry.listeners.add(listener);
  const current = connector.getState();
  if (connector === getWindowManager()) {
    setWindowManagerFullscreen(current.fullscreen);
  }
  listener(current);
  return () => {
    entry.listeners.delete(listener);
    if (entry.listeners.size === 0 && connectorSubs.get(connector) === entry) {
      connectorSubs.delete(connector);
      entry.unsub();
      if (!getWindowManager() || connector === getWindowManager()) {
        setWindowManagerFullscreen(false);
      }
    }
  };
}

function notifyRegistry() {
  const active = getWindowManager();
  setWindowManagerFullscreen(active ? active.getState().fullscreen : false);
  for (const listener of registryListeners) {
    listener();
  }
}

export function registerWindowManager(connector: WindowManagerConnector) {
  const existing = connectors.findIndex((item) => item.id === connector.id);
  if (existing >= 0) {
    connectors[existing] = connector;
  } else {
    connectors.push(connector);
  }
  notifyRegistry();
}

export function unregisterWindowManager(id: string) {
  const index = connectors.findIndex((item) => item.id === id);
  if (index < 0) return;
  connectors.splice(index, 1);
  if (preferredId === id) preferredId = null;
  notifyRegistry();
}

export function setWindowManager(id: string | null) {
  preferenceLoaded = true;
  if (preferredId === id) return;
  preferredId = id;
  notifyRegistry();
}

export function loadWindowManagerPreference(stateFile = ACTIVE_WM_FILE): string | null {
  const saved = readWindowManagerPreference(stateFile);
  preferenceLoaded = true;
  if (preferredId !== saved) {
    preferredId = saved;
    notifyRegistry();
  }
  return saved;
}

export function refreshWindowManagerRegistry() {
  notifyRegistry();
}

export function getWindowManagerPreference(): string | null {
  return preferredId;
}

export function readWindowManagerPreference(stateFile = ACTIVE_WM_FILE): string | null {
  try {
    if (!existsSync(stateFile)) return null;
    const saved = readFileSync(stateFile, "utf8").trim();
    return saved && saved !== "auto" ? saved : null;
  } catch {
    return null;
  }
}

export function chooseWindowManager(id: string | null, stateFile = ACTIVE_WM_FILE) {
  const normalized = !id || id === "auto" ? null : id;
  try {
    if (normalized) {
      mkdirSync(dirname(stateFile), { recursive: true });
      writeFileSync(stateFile, `${normalized}\n`);
    } else if (existsSync(stateFile)) {
      rmSync(stateFile, { force: true });
    }
  } catch {}
  setWindowManager(normalized);
}

function menuBarWindowManagers(): MenuBarTheme[] {
  const available = connectors.filter((connector) => connector.isAvailable());
  if (available.length === 0) return [];
  const active = getWindowManager();
  return [
    ...available.map((connector) => ({
      id: connector.id,
      name: connector.name,
      active: active?.id === connector.id,
    })),
    { id: "none", name: "None", active: active === null },
  ];
}

export function listWindowManagers(): readonly WindowManagerConnector[] {
  return connectors;
}

export function subscribeWindowManagerRegistry(listener: () => void): () => void {
  registryListeners.add(listener);
  return () => {
    registryListeners.delete(listener);
  };
}

export function getWindowManager(id?: string): WindowManagerConnector | null {
  if (id === "none") return null;
  if (id) {
    return connectors.find((connector) => connector.id === id) ?? null;
  }
  if (preferredId === "none") return null;
  if (preferredId) {
    const preferred = connectors.find((connector) => connector.id === preferredId);
    if (preferred?.isAvailable()) return preferred;
  }
  return connectors.find((connector) => connector.isAvailable()) ?? null;
}

export function connectWindowManager(
  wm: WindowManagerInfo,
  read: WindowManagerReader,
  actions: WindowManagerActionHandlers,
): WindowManagerConnector {
  const connector = createWindowManager(wm, read, actions);
  registerWindowManager(connector);
  return connector;
}

export function refreshWindowManager(id?: string): boolean {
  const connector = getWindowManager(id);
  if (!connector) return false;
  connector.refresh?.();
  return true;
}

export function useFullscreenSync(stateFile = ACTIVE_WM_FILE) {
  if (!preferenceLoaded) {
    preferenceLoaded = true;
    const saved = readWindowManagerPreference(stateFile);
    if (saved) preferredId = saved;
  }

  useControl("wm", ([command = "status", target]) => {
    const connector = getWindowManager();
    if (command === "refresh") {
      connector?.refresh?.();
      return connector ? connector.id : "none";
    }
    if (command === "status") {
      return connector ? `${connector.id} (${connector.getState().connected ? "connected" : "disconnected"})` : "none";
    }
    if (command === "list") {
      const activeId = connector?.id ?? "none";
      const rows = connectors
        .filter((item) => item.isAvailable())
        .map((item) => `${item.id === activeId ? "*" : " "} ${item.id}: ${item.name}`);
      rows.push(`${activeId === "none" ? "*" : " "} none: None`);
      return rows.join("\n");
    }
    if (command === "use") {
      if (!target) return "usage: quickzsh ctl wm use <id|auto|none>";
      if (target !== "none" && target !== "auto") {
        const match = connectors.find((item) => item.id === target);
        if (!match) return `unknown window manager: ${target}`;
        if (!match.isAvailable()) return `${target} is not installed`;
      }
      chooseWindowManager(target === "auto" ? null : target, stateFile);
      return getWindowManager()?.id ?? "none";
    }
    return "usage: quickzsh ctl wm [status|list|use <id|auto|none>|refresh]";
  });

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    const sync = () => {
      unsubscribe?.();
      const connector = getWindowManager();
      unsubscribe = connector ? subscribeConnector(connector, () => {}) : undefined;
      if (!connector) setWindowManagerFullscreen(false);
      setMenuBar({ windowManagers: menuBarWindowManagers() });
    };
    sync();
    registryListeners.add(sync);
    return () => {
      registryListeners.delete(sync);
      unsubscribe?.();
    };
  }, [stateFile]);
}

export function useWindowManager(id?: string): WindowManagerSnapshot {
  const [, setVersion] = useState(0);

  useEffect(() => {
    const onChange = () => setVersion((version) => version + 1);
    registryListeners.add(onChange);
    return () => {
      registryListeners.delete(onChange);
    };
  }, []);

  const connector = getWindowManager(id);
  const [state, setState] = useState<WindowManagerState>(() => connector?.getState() ?? EMPTY_WINDOW_MANAGER_STATE);

  useEffect(() => {
    if (!connector) {
      setState(EMPTY_WINDOW_MANAGER_STATE);
      return;
    }
    return subscribeConnector(connector, setState);
  }, [connector]);

  return {
    ...state,
    id: connector?.id ?? null,
    name: connector?.name ?? null,
    focusWorkspace: (name) => connector?.focusWorkspace(name),
    cycleWorkspace: (deltaY) => connector?.cycleWorkspace?.(deltaY),
    setSpace: (top, bottom, left, right) => connector?.setSpace?.(top, bottom, left, right),
    leaveMode: () => connector?.leaveMode?.(),
    focusTab: (tabId) => connector?.focusTab?.(tabId),
    cycleTab: (deltaY) => connector?.cycleTab?.(deltaY),
    focusWindow: (id) => connector?.focusWindow?.(id),
    moveWindowToWorkspace: (windowId, workspaceName) => connector?.moveWindowToWorkspace?.(windowId, workspaceName),
    setLayout: (layout) => connector?.setLayout?.(layout),
    toggleFullscreen: () => connector?.toggleFullscreen?.(),
  };
}

const reservedSpaces = new Map<object, { top: number; bottom: number; left: number; right: number }>();

function aggregateReservedSpace() {
  let top = 0;
  let bottom = 0;
  let left = 0;
  let right = 0;
  for (const space of reservedSpaces.values()) {
    top = Math.max(top, space.top);
    bottom = Math.max(bottom, space.bottom);
    left = Math.max(left, space.left);
    right = Math.max(right, space.right);
  }
  return { top, bottom, left, right };
}

export async function flushWindowManagerSpaces(timeoutMs = 400): Promise<void> {
  const flushes: Promise<void>[] = [];
  for (const connector of listWindowManagers()) {
    const result = connector.flushSpace?.();
    if (result) flushes.push(result.catch(() => {}));
  }
  if (flushes.length === 0) return;
  await Promise.race([Promise.all(flushes), Bun.sleep(timeoutMs)]);
}

export function useReservedBottom(height: number): boolean {
  return useReservedSpace({ bottom: height });
}

export function useReservedSpace({
  top = 0,
  bottom = 0,
  left = 0,
  right = 0,
}: {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}) {
  const wm = useWindowManager();
  const connector = getWindowManager();
  const owner = useRef({});
  useEffect(() => {
    reservedSpaces.set(owner.current, { top, bottom, left, right });
    const next = aggregateReservedSpace();
    wm.setSpace(next.top, next.bottom, next.left, next.right);
    return () => {
      reservedSpaces.delete(owner.current);
      const remaining = aggregateReservedSpace();
      wm.setSpace(remaining.top, remaining.bottom, remaining.left, remaining.right);
    };
  }, [top, bottom, left, right, wm.id]);
  return bottom > 0 && !(wm.connected && Boolean(connector?.setSpace));
}

export { aerospaceConnector, createAeroSpaceConnector, type AeroSpaceConnectorOptions } from "./aerospace";
export {
  createWindowManager,
  json,
  run,
  type CycleDirection,
  type WindowManagerActionHandlers,
  type WindowManagerInfo,
  type WindowManagerReader,
  type WindowManagerStateInput,
  type WorkspaceInput,
} from "./connect";
export { createRingConnector, ringConnector, type RingConnectorOptions } from "./ring";
export { createYabaiConnector, yabaiConnector, type YabaiConnectorOptions } from "./yabai";
export {
  EMPTY_WINDOW_MANAGER_STATE,
  type WindowLayout,
  type WindowManagerActions,
  type WindowManagerConnector,
  type WindowManagerSnapshot,
  type WindowManagerState,
  type WindowTab,
  type Workspace,
  type WorkspaceWindow,
} from "./types";
