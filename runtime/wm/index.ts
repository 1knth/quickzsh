import { setWindowManagerFullscreen, useControl, useEffect, useState } from "../reconciler";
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

const connectors: WindowManagerConnector[] = [ringConnector, aerospaceConnector, yabaiConnector];
const registryListeners = new Set<() => void>();
const connectorSubs = new Map<
  WindowManagerConnector,
  { listeners: Set<(state: WindowManagerState) => void>; unsub: () => void }
>();
let preferredId: string | null = null;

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
  if (preferredId === id) return;
  preferredId = id;
  notifyRegistry();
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
  const targetId = id ?? preferredId;
  if (targetId === "none") return null;
  if (targetId) {
    return connectors.find((connector) => connector.id === targetId) ?? null;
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

export function useFullscreenSync() {
  useControl("wm", ([command = "status"]) => {
    const connector = getWindowManager();
    if (command === "refresh") {
      connector?.refresh?.();
      return connector ? connector.id : "none";
    }
    if (command === "status") {
      return connector ? `${connector.id} (${connector.getState().connected ? "connected" : "disconnected"})` : "none";
    }
    return "usage: quickzsh ctl wm [status|refresh]";
  });

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    const sync = () => {
      unsubscribe?.();
      const connector = getWindowManager();
      unsubscribe = connector ? subscribeConnector(connector, () => {}) : undefined;
      if (!connector) setWindowManagerFullscreen(false);
    };
    sync();
    registryListeners.add(sync);
    return () => {
      registryListeners.delete(sync);
      unsubscribe?.();
    };
  }, []);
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
    setSpace: (top, bottom) => connector?.setSpace?.(top, bottom),
    leaveMode: () => connector?.leaveMode?.(),
    focusTab: (tabId) => connector?.focusTab?.(tabId),
    cycleTab: (deltaY) => connector?.cycleTab?.(deltaY),
    focusWindow: (id) => connector?.focusWindow?.(id),
    setLayout: (layout) => connector?.setLayout?.(layout),
    toggleFullscreen: () => connector?.toggleFullscreen?.(),
  };
}

export function useReservedBottom(height: number): boolean {
  const wm = useWindowManager();
  useEffect(() => {
    wm.setSpace(0, height);
    return () => wm.setSpace(0, 0);
  }, [height, wm.id]);
  return !wm.connected;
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
