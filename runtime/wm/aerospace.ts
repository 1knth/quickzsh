import { createWindowManager, json, run, type CycleDirection } from "./connect";
import type { WindowLayout, WindowManagerConnector, WorkspaceWindow } from "./types";

export interface AeroSpaceConnectorOptions {
  binPath?: string;
  pollMs?: number;
}

interface AeroSpaceWorkspaceRow {
  workspace: string;
  "workspace-is-focused"?: boolean;
  "workspace-is-visible"?: boolean;
}

interface AeroSpaceWindowRow {
  "window-id": number;
  "app-name"?: string;
  "app-pid"?: number;
  workspace?: string;
  "window-parent-container-layout"?: string;
  "window-is-fullscreen"?: boolean;
}

const LAYOUT_COMMANDS: Record<WindowLayout, string> = {
  columns: "h_tiles",
  rows: "v_tiles",
  tabbed: "h_accordion",
};

function parseLayout(raw?: string): WindowLayout | undefined {
  if (raw === "h_tiles") return "columns";
  if (raw === "v_tiles") return "rows";
  if (raw === "h_accordion" || raw === "v_accordion") return "tabbed";
  return undefined;
}

export function createAeroSpaceConnector(options: AeroSpaceConnectorOptions = {}): WindowManagerConnector {
  const binary = options.binPath ?? "aerospace";

  const wm = {
    name: "AeroSpace",
    binary,
    pollMs: options.pollMs,
  };

  async function read() {
    const [workspaces, windows, focused, mode] = await Promise.all([
      json<AeroSpaceWorkspaceRow[]>(
        binary,
        "list-workspaces",
        "--all",
        "--format",
        "%{workspace}%{workspace-is-focused}%{workspace-is-visible}",
        "--json",
      ),
      json<AeroSpaceWindowRow[]>(
        binary,
        "list-windows",
        "--all",
        "--format",
        "%{window-id}%{app-name}%{app-pid}%{workspace}",
        "--json",
      ).catch((): AeroSpaceWindowRow[] => []),
      json<AeroSpaceWindowRow[]>(
        binary,
        "list-windows",
        "--focused",
        "--format",
        "%{window-id}%{window-parent-container-layout}%{window-is-fullscreen}",
        "--json",
      )
        .catch(() =>
          json<AeroSpaceWindowRow[]>(
            binary,
            "list-windows",
            "--focused",
            "--format",
            "%{window-id}%{window-parent-container-layout}",
            "--json",
          ),
        )
        .catch(() => json<AeroSpaceWindowRow[]>(binary, "list-windows", "--focused", "--json"))
        .catch((): AeroSpaceWindowRow[] => []),
      run(binary, "list-modes", "--current").catch(() => ""),
    ]);

    const focusedWindow = focused[0];
    const focusedWindowId = focusedWindow?.["window-id"];
    const windowsByWorkspace = new Map<string, WorkspaceWindow[]>();
    for (const win of windows) {
      if (!win.workspace) continue;
      const list = windowsByWorkspace.get(win.workspace) ?? [];
      list.push({
        id: win["window-id"],
        app: win["app-name"] ?? "",
        pid: win["app-pid"] ?? 0,
        focused: win["window-id"] === focusedWindowId,
      });
      windowsByWorkspace.set(win.workspace, list);
    }

    return {
      workspaces: workspaces.map((ws) => ({
        name: ws.workspace,
        focused: Boolean(ws["workspace-is-focused"]),
        visible: Boolean(ws["workspace-is-visible"]),
        windows: windowsByWorkspace.get(ws.workspace) ?? [],
      })),
      mode: mode && mode !== "main" ? mode : null,
      fullscreen: Boolean(focusedWindow?.["window-is-fullscreen"]),
      layout: parseLayout(focusedWindow?.["window-parent-container-layout"]),
    };
  }

  const actions = {
    focusWorkspace: (name: string) => run(binary, "workspace", name),
    cycleWorkspace: (direction: CycleDirection) =>
      run(binary, "workspace", "--no-stdin", "--wrap-around", direction).catch(() =>
        run(binary, "workspace", "--wrap-around", direction),
      ),
    focusWindow: (id: number) => run(binary, "focus", "--window-id", String(id)),
    moveWindowToWorkspace: (windowId: number, workspaceName: string) =>
      run(binary, "move-node-to-workspace", "--window-id", String(windowId), workspaceName),
    setLayout: (layout: WindowLayout) => run(binary, "layout", LAYOUT_COMMANDS[layout]),
    toggleFullscreen: () => run(binary, "fullscreen"),
    leaveMode: () => run(binary, "mode", "main"),
  };

  return createWindowManager(wm, read, actions);
}

export const aerospaceConnector: WindowManagerConnector = createAeroSpaceConnector();
