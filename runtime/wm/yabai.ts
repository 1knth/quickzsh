import { createWindowManager, json, run, type CycleDirection } from "./connect";
import type { WindowLayout, WindowManagerConnector, WindowTab, WorkspaceWindow } from "./types";

export interface YabaiConnectorOptions {
  binPath?: string;
  pollMs?: number;
}

interface YabaiSpace {
  index: number;
  label?: string;
  type?: string;
  "has-focus"?: boolean;
  "is-visible"?: boolean;
  "is-native-fullscreen"?: boolean;
}

interface YabaiWindow {
  id: number;
  pid: number;
  app: string;
  title?: string;
  space: number;
  "has-focus"?: boolean;
  "has-fullscreen-zoom"?: boolean;
  "is-minimized"?: boolean;
  "is-hidden"?: boolean;
  "stack-index"?: number;
}

interface ExternalBarConfig {
  mode: string;
  top: number;
  bottom: number;
  raw: string;
}

function parseExternalBar(raw: string): ExternalBarConfig {
  const parts = raw.trim().split(":");
  const mode = parts[0] || "off";
  const top = Number.parseInt(parts[1] ?? "0", 10) || 0;
  const bottom = Number.parseInt(parts[2] ?? "0", 10) || 0;
  return { mode, top, bottom, raw: `${mode}:${top}:${bottom}` };
}

export function createYabaiConnector(options: YabaiConnectorOptions = {}): WindowManagerConnector {
  const binary = options.binPath ?? "yabai";
  let originalExternalBar: ExternalBarConfig | null = null;

  const wm = {
    name: "yabai",
    binary,
    pollMs: options.pollMs,
  };

  async function read() {
    const [spaces, windows] = await Promise.all([
      json<YabaiSpace[]>(binary, "-m", "query", "--spaces"),
      json<YabaiWindow[]>(binary, "-m", "query", "--windows").catch((): YabaiWindow[] => []),
    ]);

    const visibleWindows = windows.filter((win) => !win["is-minimized"] && !win["is-hidden"]);
    const windowsBySpace = new Map<number, WorkspaceWindow[]>();
    for (const win of visibleWindows) {
      const list = windowsBySpace.get(win.space) ?? [];
      list.push({
        id: win.id,
        app: win.app,
        pid: win.pid,
        focused: Boolean(win["has-focus"]),
      });
      windowsBySpace.set(win.space, list);
    }

    const focusedSpace = spaces.find((space) => space["has-focus"]);
    const focusedWindows = focusedSpace ? visibleWindows.filter((win) => win.space === focusedSpace.index) : [];
    const stacked = focusedWindows
      .filter((win) => (win["stack-index"] ?? 0) > 0)
      .sort((a, b) => (a["stack-index"] ?? 0) - (b["stack-index"] ?? 0));
    const tabs: WindowTab[] = stacked.map((win) => ({
      id: win.id,
      title: win.title || win.app || "Window",
      app: win.app,
      active: Boolean(win["has-focus"]),
      urgent: false,
    }));

    const layout: WindowLayout | undefined =
      focusedSpace?.type === "stack" ? "tabbed" : focusedSpace?.type === "bsp" ? "columns" : undefined;
    const fullscreen = Boolean(
      focusedSpace?.["is-native-fullscreen"] || focusedWindows.some((win) => win["has-fullscreen-zoom"]),
    );

    return {
      workspaces: spaces.map((space) => ({
        name: space.label ? `${space.index}:${space.label}` : String(space.index),
        label: String(space.index),
        focused: Boolean(space["has-focus"]),
        visible: Boolean(space["is-visible"]),
        windows: windowsBySpace.get(space.index) ?? [],
      })),
      tabs,
      fullscreen,
      layout,
    };
  }

  const actions = {
    focusWorkspace: (name: string) => run(binary, "-m", "space", "--focus", name.split(":")[0] ?? name),
    cycleWorkspace: (direction: CycleDirection) => run(binary, "-m", "space", "--focus", direction),
    focusWindow: (id: number) => run(binary, "-m", "window", "--focus", String(id)),
    moveWindowToWorkspace: (windowId: number, workspaceName: string) =>
      run(binary, "-m", "window", String(windowId), "--space", workspaceName.split(":")[0]),
    focusTab: (id: number) => run(binary, "-m", "window", "--focus", String(id)),
    cycleTab: (direction: CycleDirection) =>
      run(binary, "-m", "window", "--focus", direction === "prev" ? "stack.prev" : "stack.next"),
    setLayout: (layout: WindowLayout) => run(binary, "-m", "space", "--layout", layout === "tabbed" ? "stack" : "bsp"),
    toggleFullscreen: () => run(binary, "-m", "window", "--toggle", "zoom-fullscreen"),
    setSpace: async (top: number, bottom: number) => {
      if (!originalExternalBar) {
        const current = await run(binary, "-m", "config", "external_bar").catch(() => "off:0:0");
        originalExternalBar = parseExternalBar(current);
      }
      if (top === 0 && bottom === 0) {
        const restore = originalExternalBar.raw;
        originalExternalBar = null;
        await run(binary, "-m", "config", "external_bar", restore);
        return;
      }
      const mode = originalExternalBar.mode === "off" ? "all" : originalExternalBar.mode;
      const mergedTop = Math.max(originalExternalBar.top, top);
      const mergedBottom = Math.max(originalExternalBar.bottom, bottom);
      await run(binary, "-m", "config", "external_bar", `${mode}:${mergedTop}:${mergedBottom}`);
    },
  };

  return createWindowManager(wm, read, actions);
}

export const yabaiConnector: WindowManagerConnector = createYabaiConnector();
