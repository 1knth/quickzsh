import { existsSync } from "node:fs";
import type { Socket } from "bun";
import { useEffect, useState } from "quickzsh";

const RING_BIN = "/Applications/ring.app/Contents/MacOS/ring";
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

export const AGENT_WORKSPACE = "agent";

export interface RingWorkspace {
  name: string;
  num: number;
  focused: boolean;
  visible: boolean;
  urgent: boolean;
}

export interface RingWindow {
  conId: number;
  appName: string;
  workspace: string;
  focused: boolean;
  urgent: boolean;
}

export interface RingState {
  connected: boolean;
  workspaces: RingWorkspace[];
  windows: RingWindow[];
  mode: string | null;
  fullscreen: boolean;
}

interface TreeNode {
  id?: number;
  type?: string;
  name?: string;
  focused?: boolean;
  urgent?: boolean;
  fullscreen_mode?: number;
  window?: number | null;
  window_properties?: { class?: string };
  nodes?: TreeNode[];
  floating_nodes?: TreeNode[];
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

function isFocusedWorkspaceFullscreen(root: TreeNode): boolean {
  const path: TreeNode[] = [];
  findFocused(root, path);
  let workspace: TreeNode | undefined;
  for (const node of path) {
    if (node.type === "workspace") workspace = node;
  }
  return workspace ? hasFullscreen(workspace) : false;
}

function collectWindows(node: TreeNode, workspace: string): RingWindow[] {
  const windows: RingWindow[] = [];
  if (typeof node.window === "number") {
    windows.push({
      conId: node.id ?? 0,
      appName: node.window_properties?.class ?? "",
      workspace,
      focused: Boolean(node.focused),
      urgent: Boolean(node.urgent),
    });
  }
  for (const child of [...(node.nodes ?? []), ...(node.floating_nodes ?? [])]) {
    windows.push(...collectWindows(child, child.type === "workspace" ? (child.name ?? "") : workspace));
  }
  return windows;
}

async function resolveSocketPath(): Promise<string | null> {
  if (!existsSync(RING_BIN)) return null;
  try {
    const proc = Bun.spawn([RING_BIN, "--get-socketpath"], { stdout: "pipe", stderr: "ignore" });
    const out = (await new Response(proc.stdout).text()).trim();
    await proc.exited;
    return out || null;
  } catch {
    return null;
  }
}

class RingClient {
  private socket: Socket<undefined> | null = null;
  private buffer: Buffer = Buffer.alloc(0);
  private listeners = new Set<(state: RingState) => void>();
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private treePending = false;
  private treeStale = false;
  private started = false;
  private connectGen = 0;
  private lastScrollMs = 0;
  private spaceCommand = "";

  state: RingState = {
    connected: false,
    workspaces: [],
    windows: [],
    mode: null,
    fullscreen: false,
  };

  subscribe(listener: (state: RingState) => void): () => void {
    this.listeners.add(listener);
    if (!this.started) {
      this.started = true;
      if (existsSync(RING_BIN)) void this.connect();
    }
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.disconnect();
    };
  }

  private resetConnection() {
    if (this.socket) {
      try {
        this.socket.end();
      } catch {}
      this.socket = null;
    }
    this.buffer = Buffer.alloc(0);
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
    this.state = { connected: false, workspaces: [], windows: [], mode: null, fullscreen: false };
  }

  private emit(patch: Partial<RingState>) {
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
        if (JSON.parse(raw).change === "reload" && this.spaceCommand) {
          this.send(RUN_COMMAND, this.spaceCommand);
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
      const workspaces: RingWorkspace[] = [];
      for (const item of data) {
        if (!item || typeof item !== "object" || typeof item.name !== "string") continue;
        const num = typeof item.num === "number" ? item.num : Number.parseInt(item.name, 10);
        workspaces.push({
          name: item.name,
          num: num >= 0 ? num : 999,
          focused: Boolean(item.focused),
          visible: Boolean(item.visible),
          urgent: Boolean(item.urgent),
        });
      }
      workspaces.sort((a, b) => a.num - b.num || a.name.localeCompare(b.name));
      this.emit({ workspaces });
    } else if (type === GET_BINDING_STATE && data && typeof data === "object" && "name" in data && typeof data.name === "string") {
      this.emit({ mode: data.name === "default" ? null : data.name });
    } else if (type === EVENT_MODE && data && typeof data === "object" && "change" in data && typeof data.change === "string") {
      this.emit({ mode: data.change === "default" ? null : data.change });
    } else if (type === GET_TREE) {
      this.treePending = false;
      if (data && typeof data === "object") {
        const root = data as TreeNode;
        this.emit({
          fullscreen: isFocusedWorkspaceFullscreen(root),
          windows: collectWindows(root, ""),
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
      this.emit({ connected: false, workspaces: [], windows: [], mode: null, fullscreen: false });
    }
    if (this.reconnectTimer || !existsSync(RING_BIN)) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      void this.connect();
    }, 800);
  }

  private async connect() {
    const gen = ++this.connectGen;
    const path = await resolveSocketPath();
    if (gen !== this.connectGen) return;
    if (!path) {
      this.scheduleReconnect();
      return;
    }
    try {
      const sock = await Bun.connect({
        unix: path,
        socket: {
          data: (_s, data) => this.onData(data),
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
      if (this.spaceCommand) this.send(RUN_COMMAND, this.spaceCommand);
      this.requestTree();
    } catch {
      this.scheduleReconnect();
    }
  }

  setSpace(top: number, bottom: number) {
    this.spaceCommand = `gaps top all set ${top}; gaps bottom all set ${bottom}`;
    this.send(RUN_COMMAND, this.spaceCommand);
  }

  leaveMode() {
    this.send(RUN_COMMAND, 'mode "default"');
  }

  focusWorkspace(name: string) {
    const escaped = name.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    this.send(RUN_COMMAND, `workspace "${escaped}"`);
  }

  cycleWorkspace(deltaY: number) {
    const now = Date.now();
    if (deltaY === 0 || now - this.lastScrollMs < 240) return;
    this.lastScrollMs = now;
    this.send(RUN_COMMAND, deltaY > 0 ? "workspace prev_on_output" : "workspace next_on_output");
  }

  focusWindow(conId: number) {
    if (conId > 0) this.send(RUN_COMMAND, `[con_id=${conId}] focus`);
  }
}

export const ring = new RingClient();

export function useRing(): RingState {
  const [state, setState] = useState<RingState>(() => ring.state);
  useEffect(() => ring.subscribe(setState), []);
  return state;
}
