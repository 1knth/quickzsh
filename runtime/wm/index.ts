import { useEffect, useState } from "../reconciler";
import { ringConnector } from "./ring";
import {
  EMPTY_WINDOW_MANAGER_STATE,
  type WindowManagerConnector,
  type WindowManagerSnapshot,
  type WindowManagerState,
} from "./types";

const connectors: WindowManagerConnector[] = [ringConnector];
const registryListeners = new Set<() => void>();
let preferredId: string | null = null;

function notifyRegistry() {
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

export function getWindowManager(id?: string): WindowManagerConnector | null {
  const targetId = id ?? preferredId;
  if (targetId === "none") return null;
  if (targetId) {
    return connectors.find((connector) => connector.id === targetId) ?? null;
  }
  return connectors.find((connector) => connector.isAvailable()) ?? null;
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
    return connector.subscribe(setState);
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

export { createRingConnector, ringConnector, type RingConnectorOptions } from "./ring";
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
