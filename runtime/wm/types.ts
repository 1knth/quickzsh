export interface Workspace {
  name: string;
  label: string;
  focused: boolean;
  visible: boolean;
  urgent: boolean;
}

export interface WindowTab {
  id: number;
  title: string;
  app: string;
  active: boolean;
  urgent: boolean;
}

export interface WindowManagerState {
  connected: boolean;
  workspaces: Workspace[];
  tabs: WindowTab[];
  mode: string | null;
  fullscreen: boolean;
}

export interface WindowManagerActions {
  focusWorkspace(name: string): void;
  cycleWorkspace(deltaY: number): void;
  setSpace(top: number, bottom: number): void;
  leaveMode(): void;
  focusTab(id: number): void;
  cycleTab(deltaY: number): void;
}

export interface WindowManagerSnapshot extends WindowManagerState, WindowManagerActions {
  id: string | null;
  name: string | null;
}

export interface WindowManagerConnector {
  readonly id: string;
  readonly name: string;
  isAvailable(): boolean;
  getState(): WindowManagerState;
  subscribe(listener: (state: WindowManagerState) => void): () => void;
  focusWorkspace(name: string): void;
  cycleWorkspace?(deltaY: number): void;
  setSpace?(top: number, bottom: number): void;
  leaveMode?(): void;
  focusTab?(id: number): void;
  cycleTab?(deltaY: number): void;
}

export const EMPTY_WINDOW_MANAGER_STATE: WindowManagerState = {
  connected: false,
  workspaces: [],
  tabs: [],
  mode: null,
  fullscreen: false,
};
