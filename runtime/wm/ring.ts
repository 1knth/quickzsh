import { existsSync } from "node:fs";
import type { Socket } from "bun";
import {
  EMPTY_WINDOW_MANAGER_STATE,
  type WindowManagerConnector,
  type WindowManagerState,
  type WindowTab,
  type Workspace,
} from "./types";

const DEFAULT_RING_BIN = "/Applications/ring.app/Contents/MacOS/ring";
const MAGIC = Buffer.from("i3-ipc");
const RUN_COMMAND = 0;
const GET_WORKSPACES = 1;
const SUBSCRIBE = 2;
const GET_TREE = 4;
const GET_BINDING_STATE = 12;
const EVENT_WORKSPACE = 0x80000000;
const EVENT_OUTPUT = 0x80000001;
const EVENT_MODE = 0x80000002;
const EVENT_WINDOW = 0x80000003;
const EVENT_BINDING = 0x80000005;
const AGENT_WORKSPACE = "agent";

interface TreeNode {
  id?: number;
  type?: string;
  name?: string;
  layout?: string;
  window?: number | null;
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

function readFocusedWorkspace(root: TreeNode): Pick<WindowManagerState, "fullscreen" | "tabs"> {
  const path: TreeNode[] = [];
  findFocused(root, path);
  const index = path.findLastIndex((node) => node.type === "workspace");
  if (index < 0) return { fullscreen: false, tabs: [] };
  return { fullscreen: hasFullscreen(path[index]!), tabs: readTabs(path.slice(index)) };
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
  private spaceCommand = "";
  private sentSpaceCommand = "";
  private updateScheduled = false;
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
    if (!this.socket || this.spaceCommand === this.sentSpaceCommand) return;
    this.sentSpaceCommand = this.spaceCommand;
    this.send(RUN_COMMAND, this.spaceCommand);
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
    this.treePending = false;
    this.treeStale = false;
  }

  private disconnect() {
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
    if (type === GET_WORKSPACES && Array.isArray(data)) {
      const entries: { num: number; workspace: Workspace }[] = [];
      for (const item of data) {
        if (!item || typeof item !== "object" || typeof item.name !== "string") continue;
        const parsedNum = typeof item.num === "number" ? item.num : Number.parseInt(item.name, 10);
        const label = item.name === AGENT_WORKSPACE ? "A" : item.name.split(":")[0];
        entries.push({
          num: parsedNum >= 0 ? parsedNum : 999,
          workspace: {
            name: item.name,
            label,
            focused: Boolean(item.focused),
            visible: Boolean(item.visible),
            urgent: Boolean(item.urgent),
          },
        });
      }
      entries.sort((a, b) => a.num - b.num || a.workspace.name.localeCompare(b.workspace.name));
      this.emit({ workspaces: entries.map((entry) => entry.workspace) });
    } else if (type === GET_BINDING_STATE && data && typeof data === "object" && "name" in data && typeof data.name === "string") {
      this.emit({ mode: data.name === "default" ? null : data.name });
    } else if (type === EVENT_MODE && data && typeof data === "object" && "change" in data && typeof data.change === "string") {
      this.emit({ mode: data.change === "default" ? null : data.change });
    } else if (type === GET_TREE) {
      this.treePending = false;
      if (data && typeof data === "object") {
        this.emit(readFocusedWorkspace(data as TreeNode));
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
    if (this.reconnectTimer || !this.isAvailable()) return;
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
      this.sendSpace();
      this.requestTree();
    } catch {
      this.scheduleReconnect();
    }
  }

  setSpace(top: number, bottom: number) {
    this.spaceCommand = `gaps top all set ${top}; gaps bottom all set ${bottom}`;
    this.scheduleUpdate();
  }

  leaveMode() {
    this.send(RUN_COMMAND, 'mode "default"');
  }

  focusWorkspace(name: string) {
    const escaped = name.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    this.send(RUN_COMMAND, `workspace "${escaped}"`);
  }

  private acceptScroll(deltaY: number): boolean {
    const now = Date.now();
    if (deltaY === 0 || now - this.lastScrollMs < 240) return false;
    this.lastScrollMs = now;
    return true;
  }

  focusTab(id: number) {
    this.send(RUN_COMMAND, `[con_id=${id}] focus`);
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
