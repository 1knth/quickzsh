import { existsSync } from "node:fs";
import type { Socket } from "bun";
import {
  EMPTY_WINDOW_MANAGER_STATE,
  type WindowLayout,
  type WindowManagerConnector,
  type WindowManagerState,
  type WindowTab,
  type Workspace,
  type WorkspaceWindow,
} from "./types";

const DEFAULT_RING_BIN = "/Applications/ring.app/Contents/MacOS/ring";
const MAGIC = Buffer.from("i3-ipc");
const RUN_COMMAND = 0;
const GET_WORKSPACES = 1;
const SUBSCRIBE = 2;
const GET_TREE = 4;
const GET_CONFIG = 9;
const GET_BINDING_STATE = 12;
const EVENT_WORKSPACE = 0x80000000;
const EVENT_OUTPUT = 0x80000001;
const EVENT_MODE = 0x80000002;
const EVENT_WINDOW = 0x80000003;
const EVENT_BINDING = 0x80000005;
const AGENT_WORKSPACE = "agent";
const AGENT_SLOT_PREFIX = "agent-";

const LAYOUT_NAMES: Record<WindowLayout, string> = {
  columns: "splith",
  rows: "splitv",
  tabbed: "tabbed",
};

const SHORTCUT_COMMANDS: Record<WindowLayout | "fullscreen", string[]> = {
  columns: ["layout splith", "layout toggle split"],
  rows: ["layout splitv", "layout toggle split"],
  tabbed: ["layout tabbed"],
  fullscreen: ["fullscreen toggle", "fullscreen"],
};

const KEY_SYMBOLS: Record<string, string> = {
  mod1: "⌥",
  alt: "⌥",
  option: "⌥",
  opt: "⌥",
  mod4: "⌘",
  cmd: "⌘",
  command: "⌘",
  super: "⌘",
  win: "⌘",
  shift: "⇧",
  control: "⌃",
  ctrl: "⌃",
  return: "↩",
  slash: "/",
  comma: ",",
  period: ".",
  semicolon: ";",
  minus: "-",
  equal: "=",
};

interface TreeNode {
  id?: number;
  type?: string;
  name?: string;
  layout?: string;
  window?: number | null;
  pid?: number;
  window_properties?: { class?: string };
  focus?: number[];
  focused?: boolean;
  urgent?: boolean;
  fullscreen_mode?: number;
  nodes?: TreeNode[];
  floating_nodes?: TreeNode[];
}

export interface RingConnectorOptions {
  binPath?: string;
  resolveSocketPath?: () => Promise<string | null>;
}

function escapeCommandArg(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function encodeFrame(type: number, payload: string): Uint8Array {
  const body = Buffer.from(payload, "utf8");
  const out = Buffer.allocUnsafe(14 + body.length);
  MAGIC.copy(out, 0);
  out.writeUInt32LE(body.length, 6);
  out.writeUInt32LE(type >>> 0, 10);
  body.copy(out, 14);
  return out;
}

function findFocused(node: TreeNode, path: TreeNode[]): boolean {
  path.push(node);
  if (node.focused) return true;
  for (const child of node.nodes ?? []) {
    if (findFocused(child, path)) return true;
  }
  for (const child of node.floating_nodes ?? []) {
    if (findFocused(child, path)) return true;
  }
  path.pop();
  return false;
}

function hasFullscreen(node: TreeNode): boolean {
  for (const child of [...(node.nodes ?? []), ...(node.floating_nodes ?? [])]) {
    if ((child.fullscreen_mode ?? 0) > 0 || hasFullscreen(child)) return true;
  }
  return false;
}

function frontChild(node: TreeNode, includeFloating: boolean): TreeNode | undefined {
  const tiled = node.nodes ?? [];
  const candidates = includeFloating ? [...tiled, ...(node.floating_nodes ?? [])] : tiled;
  for (const id of node.focus ?? []) {
    const match = candidates.find((child) => child.id === id);
    if (match) return match;
  }
  return tiled[0];
}

function frontWindowId(node: TreeNode): number {
  let current = node;
  for (let next = frontChild(node, true); next; next = frontChild(next, true)) current = next;
  return current.id ?? 0;
}

function describeContainer(node: TreeNode): string {
  const children = node.nodes ?? [];
  if (children.length === 0) return node.window_properties?.class || node.name || "window";
  const letters: Record<string, string> = { splitv: "V", tabbed: "T", stacked: "S" };
  return `${letters[node.layout ?? ""] ?? "H"}[${children.map(describeContainer).join(" ")}]`;
}

function readTabs(pathInWorkspace: TreeNode[]): WindowTab[] {
  let path = pathInWorkspace;
  if (path.some((node) => node.type === "floating_con")) {
    path = [];
    for (let node: TreeNode | undefined = pathInWorkspace[0]; node; node = frontChild(node, false)) path.push(node);
  }
  const container = path.findLast((node) => node.layout === "tabbed" || node.layout === "stacked");
  if (!container) return [];
  const front = frontChild(container, false);
  return (container.nodes ?? []).map((child) => ({
    id: frontWindowId(child),
    title: (typeof child.window === "number" ? child.name || "Window" : describeContainer(child)).replace(/\s+/g, " ").trim(),
    app: child.window_properties?.class ?? "",
    active: child === front,
    urgent: Boolean(child.urgent),
  }));
}

function readWindows(node: TreeNode): WorkspaceWindow[] {
  if (typeof node.window === "number") {
    return [
      { id: node.id ?? 0, app: node.window_properties?.class ?? "", pid: node.pid ?? 0, focused: Boolean(node.focused) },
    ];
  }
  return [...(node.nodes ?? []), ...(node.floating_nodes ?? [])].flatMap(readWindows);
}

function readWorkspaceWindows(node: TreeNode, windows = new Map<string, WorkspaceWindow[]>()) {
  if (node.type === "workspace") {
    windows.set(node.name ?? "", readWindows(node));
  } else {
    for (const child of node.nodes ?? []) readWorkspaceWindows(child, windows);
  }
  return windows;
}

function readLayout(pathInWorkspace: TreeNode[]): WindowLayout | undefined {
  const container = pathInWorkspace.at(-2) ?? pathInWorkspace[0];
  const layouts = Object.keys(LAYOUT_NAMES) as WindowLayout[];
  return layouts.find((layout) => LAYOUT_NAMES[layout] === container?.layout);
}

function readShortcuts(config: string): WindowManagerState["shortcuts"] {
  const variables = new Map<string, string>();
  const keysByCommand = new Map<string, string>();
  let insideMode = false;
  for (const line of config.split("\n").map((text) => text.trim())) {
    if (/^mode\b.*\{$/.test(line)) insideMode = true;
    if (line === "}") insideMode = false;
    const variable = line.match(/^set\s+(\$\S+)\s+(.+)$/);
    if (variable) variables.set(variable[1]!, variable[2]!);
    const binding = line.match(/^bindsym\s+(?:--\S+\s+)*(\S+)\s+(.+)$/);
    if (binding && !insideMode) {
      const keys = binding[1]!.replace(/\$[^+]+/g, (name) => variables.get(name) ?? name).split("+");
      const symbols = keys.map((key) => KEY_SYMBOLS[key.toLowerCase()] ?? (key.length === 1 ? key.toUpperCase() : key));
      keysByCommand.set(binding[2]!, symbols.join(" "));
    }
  }
  const shortcuts: WindowManagerState["shortcuts"] = {};
  for (const [action, commands] of Object.entries(SHORTCUT_COMMANDS)) {
    const command = commands.find((name) => keysByCommand.has(name));
    if (command) shortcuts[action as WindowLayout | "fullscreen"] = keysByCommand.get(command);
  }
  return shortcuts;
}

function readFocusedWorkspace(root: TreeNode): Pick<WindowManagerState, "fullscreen" | "tabs" | "layout"> {
  const path: TreeNode[] = [];
  findFocused(root, path);
  const index = path.findLastIndex((node) => node.type === "workspace");
  if (index < 0) return { fullscreen: false, tabs: [], layout: undefined };
  const pathInWorkspace = path.slice(index);
  return {
    fullscreen: hasFullscreen(path[index]!),
    tabs: readTabs(pathInWorkspace),
    layout: readLayout(pathInWorkspace),
  };
}

function readWorkspaceName(name: string, num?: number) {
  if (name === AGENT_WORKSPACE) {
    return { monitor: 1, number: 999, label: "@agent", agent: true };
  }
  if (name.startsWith(AGENT_SLOT_PREFIX)) {
    const slot = name.slice(AGENT_SLOT_PREFIX.length);
    return { monitor: 1, number: 999, label: slot ? `@${slot}` : "@agent", agent: true };
  }
  const onLaterMonitor = name.match(/^(\d+):(\d+)/);
  if (onLaterMonitor && Number(onLaterMonitor[1]) >= 2) {
    return { monitor: Number(onLaterMonitor[1]), number: Number(onLaterMonitor[2]), label: onLaterMonitor[0], agent: false };
  }
  const number = num ?? Number.parseInt(name, 10);
  return {
    monitor: 1,
    number: number >= 0 ? number : 999,
    label: name.split(":")[0]!,
    agent: false,
  };
}

async function resolveRingSocketPath(binPath: string): Promise<string | null> {
  if (!existsSync(binPath)) return null;
  try {
    const proc = Bun.spawn([binPath, "--get-socketpath"], { stdout: "pipe", stderr: "ignore" });
    const out = (await new Response(proc.stdout).text()).trim();
    await proc.exited;
    return out || null;
  } catch {
    return null;
  }
}

class RingConnector implements WindowManagerConnector {
  readonly id = "ring";
  readonly name = "Ring";

  private readonly binPath: string;
  private readonly socketPathResolver: () => Promise<string | null>;
  private socketPath: string | null = null;
  private socket: Socket<undefined> | null = null;
  private buffer: Buffer = Buffer.alloc(0);
  private listeners = new Set<(state: WindowManagerState) => void>();
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private treePending = false;
  private treeStale = false;
  private started = false;
  private connectGen = 0;
  private lastScrollMs = 0;
  private space: { top: number; bottom: number; left: number; right: number } | null = null;
  private canReserve = true;
  private pendingRunCommands: boolean[] = [];
  private sentSpaceCommand = "";
  private updateScheduled = false;
  private workspaceWindows = new Map<string, WorkspaceWindow[]>();
  private state: WindowManagerState = EMPTY_WINDOW_MANAGER_STATE;

  constructor(options: RingConnectorOptions = {}) {
    this.binPath = options.binPath ?? DEFAULT_RING_BIN;
    this.socketPathResolver = options.resolveSocketPath ?? (() => resolveRingSocketPath(this.binPath));
  }

  isAvailable(): boolean {
    return existsSync(this.binPath);
  }

  getState(): WindowManagerState {
    return this.state;
  }

  subscribe(listener: (state: WindowManagerState) => void): () => void {
    this.listeners.add(listener);
    if (!this.started) {
      this.started = true;
      if (this.isAvailable()) void this.connect();
    }
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
      this.scheduleUpdate();
    };
  }

  private scheduleUpdate() {
    if (this.updateScheduled) return;
    this.updateScheduled = true;
    queueMicrotask(() => {
      this.updateScheduled = false;
      this.sendSpace();
      if (this.listeners.size === 0) this.disconnect();
    });
  }

  private sendSpace() {
    if (!this.socket || !this.space) return;
    const { top, bottom, left, right } = this.space;
    const command = this.canReserve
      ? `reserve top ${top} bottom ${bottom} left ${left} right ${right}`
      : `gaps top all set ${top}; gaps bottom all set ${bottom}`;
    if (command === this.sentSpaceCommand) return;
    this.sentSpaceCommand = command;
    this.send(RUN_COMMAND, command);
  }

  flushSpace() {
    this.sendSpace();
  }

  private resetConnection() {
    if (this.socket) {
      try {
        this.socket.end();
      } catch {}
      this.socket = null;
    }
    this.buffer = Buffer.alloc(0);
    this.sentSpaceCommand = "";
    this.canReserve = true;
    this.pendingRunCommands = [];
    this.treePending = false;
    this.treeStale = false;
  }

  private disconnect() {
    this.sendSpace();
    this.started = false;
    this.connectGen += 1;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = undefined;
    }
    this.resetConnection();
    this.state = EMPTY_WINDOW_MANAGER_STATE;
  }

  private emit(patch: Partial<WindowManagerState>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  private send(type: number, payload: string) {
    if (!this.socket) return;
    try {
      this.socket.write(encodeFrame(type, payload));
      if (type === RUN_COMMAND) this.pendingRunCommands.push(payload.startsWith("reserve "));
    } catch {
      this.scheduleReconnect();
    }
  }

  private requestTree() {
    if (this.treePending) {
      this.treeStale = true;
      return;
    }
    this.treePending = true;
    this.send(GET_TREE, "");
  }

  private handleMessage(type: number, raw: string) {
    if (type === EVENT_WINDOW || type === EVENT_BINDING) {
      this.requestTree();
      return;
    }
    if (type === EVENT_WORKSPACE || type === EVENT_OUTPUT) {
      try {
        if (JSON.parse(raw).change === "reload") {
          this.sentSpaceCommand = "";
          this.sendSpace();
          this.send(GET_CONFIG, "");
        }
      } catch {}
      this.send(GET_WORKSPACES, "");
      this.requestTree();
      return;
    }
    let data: unknown;
    try {
      data = raw ? JSON.parse(raw) : null;
    } catch {
      return;
    }
    if (type === RUN_COMMAND && Array.isArray(data)) {
      const wasReserve = this.pendingRunCommands.shift() ?? false;
      if (wasReserve && this.canReserve && data[0]?.parse_error) {
        this.canReserve = false;
        this.sendSpace();
      }
    } else if (type === GET_WORKSPACES && Array.isArray(data)) {
      const entries: { output: string; monitor: number; number: number; agent: boolean; workspace: Workspace }[] = [];
      const firstMonitors = new Map<string, number>();
      for (const item of data) {
        if (!item || typeof item !== "object" || typeof item.name !== "string") continue;
        const { monitor, number, label, agent } = readWorkspaceName(item.name, item.num);
        const output = typeof item.output === "string" ? item.output : "";
        if (!agent) {
          firstMonitors.set(output, Math.min(monitor, firstMonitors.get(output) ?? monitor));
        }
        entries.push({
          output,
          monitor,
          number,
          agent,
          workspace: {
            name: item.name,
            label,
            focused: Boolean(item.focused),
            visible: Boolean(item.visible),
            urgent: Boolean(item.urgent),
            ...(output ? { output } : {}),
            ...(agent ? { agent: true } : {}),
            windows: this.workspaceWindows.get(item.name),
          },
        });
      }
      const outputs = [...firstMonitors.keys()].sort((a, b) => firstMonitors.get(a)! - firstMonitors.get(b)!);
      entries.sort(
        (a, b) =>
          Number(a.agent) - Number(b.agent) ||
          (a.agent ? 0 : outputs.indexOf(a.output) - outputs.indexOf(b.output)) ||
          a.monitor - b.monitor ||
          a.number - b.number ||
          a.workspace.name.localeCompare(b.workspace.name),
      );
      this.emit({ workspaces: entries.map((entry) => entry.workspace) });
    } else if (type === GET_BINDING_STATE && data && typeof data === "object" && "name" in data && typeof data.name === "string") {
      this.emit({ mode: data.name === "default" ? null : data.name });
    } else if (type === EVENT_MODE && data && typeof data === "object" && "change" in data && typeof data.change === "string") {
      this.emit({ mode: data.change === "default" ? null : data.change });
    } else if (type === GET_CONFIG && data && typeof data === "object" && "config" in data && typeof data.config === "string") {
      this.emit({ shortcuts: readShortcuts(data.config) });
    } else if (type === GET_TREE) {
      this.treePending = false;
      if (data && typeof data === "object") {
        const tree = data as TreeNode;
        this.workspaceWindows = readWorkspaceWindows(tree);
        this.emit({
          ...readFocusedWorkspace(tree),
          workspaces: this.state.workspaces.map((workspace) => ({
            ...workspace,
            windows: this.workspaceWindows.get(workspace.name),
          })),
        });
      }
      if (this.treeStale) {
        this.treeStale = false;
        this.requestTree();
      }
    }
  }

  private onData(chunk: Buffer | Uint8Array) {
    const incoming = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    this.buffer = this.buffer.length > 0 ? Buffer.concat([this.buffer, incoming]) : incoming;
    while (this.buffer.length >= 14) {
      if (this.buffer.subarray(0, 6).compare(MAGIC) !== 0) {
        this.scheduleReconnect();
        return;
      }
      const len = this.buffer.readUInt32LE(6);
      const type = this.buffer.readUInt32LE(10);
      if (this.buffer.length < 14 + len) break;
      const payload = this.buffer.subarray(14, 14 + len).toString("utf8");
      this.buffer = this.buffer.subarray(14 + len);
      this.handleMessage(type, payload);
    }
  }

  private scheduleReconnect() {
    this.resetConnection();
    if (this.state.connected) {
      this.emit(EMPTY_WINDOW_MANAGER_STATE);
    }
    if (!this.started || this.reconnectTimer || !this.isAvailable()) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      void this.connect();
    }, 800);
  }

  private async connect() {
    const gen = ++this.connectGen;
    this.socketPath ??= await this.socketPathResolver();
    if (gen !== this.connectGen) return;
    if (!this.socketPath || !existsSync(this.socketPath)) {
      this.scheduleReconnect();
      return;
    }
    try {
      const sock = await Bun.connect({
        unix: this.socketPath,
        socket: {
          data: (_socket: unknown, data: Buffer | Uint8Array) => this.onData(data),
          close: () => {
            if (gen === this.connectGen) this.scheduleReconnect();
          },
          error: () => {
            if (gen === this.connectGen) this.scheduleReconnect();
          },
        },
      });
      if (gen !== this.connectGen) {
        try {
          sock.end();
        } catch {}
        return;
      }
      this.socket = sock;
      this.buffer = Buffer.alloc(0);
      this.emit({ connected: true });
      this.send(SUBSCRIBE, JSON.stringify(["workspace", "output", "mode", "window", "binding"]));
      this.send(GET_WORKSPACES, "");
      this.send(GET_BINDING_STATE, "");
      this.send(GET_CONFIG, "");
      this.sendSpace();
      this.requestTree();
    } catch {
      if (gen === this.connectGen) this.scheduleReconnect();
    }
  }

  setSpace(top: number, bottom: number, left = 0, right = 0) {
    this.space = { top, bottom, left, right };
    this.scheduleUpdate();
  }

  leaveMode() {
    this.send(RUN_COMMAND, 'mode "default"');
  }

  focusWorkspace(name: string) {
    const switchCommand = `workspace --no-auto-back-and-forth "${escapeCommandArg(name)}"`;
    const target = this.state.workspaces.find((workspace) => workspace.name === name);
    if (target && !target.agent && target.output) {
      this.send(RUN_COMMAND, `focus output "${escapeCommandArg(target.output)}", ${switchCommand}`);
      return;
    }
    this.send(RUN_COMMAND, switchCommand);
  }

  private acceptScroll(deltaY: number): boolean {
    const now = Date.now();
    if (deltaY === 0 || now - this.lastScrollMs < 240) return false;
    this.lastScrollMs = now;
    return true;
  }

  focusWindow(id: number) {
    this.send(RUN_COMMAND, `[con_id=${id}] focus`);
  }

  moveWindowToWorkspace(windowId: number, workspaceName: string) {
    const { workspaces } = this.state;
    const source = workspaces.find((workspace) => workspace.windows?.some((window) => window.id === windowId));
    const fromLaterMonitor = workspaces.some(
      (workspace) => workspace.output === source?.output && readWorkspaceName(workspace.name).monitor > 1,
    );
    const toFirstMonitorNumber = /^\d/.test(workspaceName) && readWorkspaceName(workspaceName).monitor === 1;
    const viaFirstMonitor = fromLaterMonitor && toFirstMonitorNumber ? "move container to output 1, " : "";
    const move = `move --no-auto-back-and-forth container to workspace "${escapeCommandArg(workspaceName)}"`;
    this.send(RUN_COMMAND, `[con_id=${windowId}] ${viaFirstMonitor}${move}`);
  }

  focusTab(id: number) {
    this.focusWindow(id);
  }

  setLayout(layout: WindowLayout) {
    this.send(RUN_COMMAND, `layout ${LAYOUT_NAMES[layout]}`);
  }

  toggleFullscreen() {
    this.send(RUN_COMMAND, "fullscreen toggle");
  }

  cycleTab(deltaY: number) {
    const { tabs } = this.state;
    if (tabs.length < 2 || !this.acceptScroll(deltaY)) return;
    const active = tabs.findIndex((tab) => tab.active);
    const next = (active + (deltaY > 0 ? -1 : 1) + tabs.length) % tabs.length;
    this.focusTab(tabs[next]!.id);
  }

  cycleWorkspace(deltaY: number) {
    if (!this.acceptScroll(deltaY)) return;
    this.send(RUN_COMMAND, deltaY > 0 ? "workspace prev_on_output" : "workspace next_on_output");
  }
}

export function createRingConnector(options?: RingConnectorOptions): WindowManagerConnector {
  return new RingConnector(options);
}

export const ringConnector: WindowManagerConnector = createRingConnector();
