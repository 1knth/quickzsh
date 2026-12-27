import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createRingConnector,
  EMPTY_WINDOW_MANAGER_STATE,
  getWindowManager,
  listWindowManagers,
  registerWindowManager,
  render,
  ringConnector,
  setWindowManager,
  Shell,
  Surface,
  Text,
  unmount,
  unregisterWindowManager,
  useWindowManager,
  type RuntimeMessage,
  type WindowManagerConnector,
  type WindowManagerState,
} from "./index";
import { jsx } from "./jsx-runtime";

const MAGIC = Buffer.from("i3-ipc");
const RUN_COMMAND = 0;
const GET_WORKSPACES = 1;
const SUBSCRIBE = 2;
const GET_TREE = 4;
const GET_CONFIG = 9;
const GET_BINDING_STATE = 12;

function encodeFrame(type: number, payload: unknown): Buffer {
  const body = Buffer.from(typeof payload === "string" ? payload : JSON.stringify(payload), "utf8");
  const frame = Buffer.allocUnsafe(14 + body.length);
  MAGIC.copy(frame, 0);
  frame.writeUInt32LE(body.length, 6);
  frame.writeUInt32LE(type >>> 0, 10);
  body.copy(frame, 14);
  return frame;
}

const flush = () => Bun.sleep(0);

function lastCommit(messages: RuntimeMessage[]) {
  return messages.findLast((message) => message.type === "commit") as
    | Extract<RuntimeMessage, { type: "commit" }>
    | undefined;
}

function makeMockConnector(
  id: string,
  name: string,
  initial: WindowManagerState,
  available = true,
) {
  let state = initial;
  const listeners = new Set<(next: WindowManagerState) => void>();
  const focused: string[] = [];

  const connector: WindowManagerConnector = {
    id,
    name,
    isAvailable: () => available,
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      listener(state);
      return () => {
        listeners.delete(listener);
      };
    },
    focusWorkspace: (workspace) => {
      focused.push(workspace);
    },
  };

  return {
    connector,
    focused,
    listenerCount: () => listeners.size,
    push: (next: WindowManagerState) => {
      state = next;
      for (const listener of listeners) listener(state);
    },
  };
}

afterEach(() => {
  unmount();
  setWindowManager(null);
  for (const connector of [...listWindowManagers()]) {
    if (connector.id !== ringConnector.id) {
      unregisterWindowManager(connector.id);
    }
  }
});

describe("window manager connectors", () => {
  test("ships ring as a built-in connector and supports disabling via setWindowManager('none')", () => {
    expect(listWindowManagers().map((connector) => connector.id)).toContain("ring");
    expect(getWindowManager("ring")).toBe(ringConnector);

    setWindowManager("none");
    expect(getWindowManager()).toBeNull();
  });

  test("registerWindowManager and setWindowManager hot-swap connectors in useWindowManager with safe optional actions", async () => {
    const messages: RuntimeMessage[] = [];
    const custom = makeMockConnector("aerospace", "AeroSpace", {
      connected: true,
      workspaces: [
        { name: "1", label: "1", focused: true, visible: true, urgent: false },
        { name: "code", label: "code", focused: false, visible: false, urgent: false },
      ],
      tabs: [],
      mode: null,
      fullscreen: false,
    });

    let latestActions: ReturnType<typeof useWindowManager> | undefined;

    function Probe() {
      const wm = useWindowManager();
      latestActions = wm;
      return jsx(Surface, {
        id: "wm-probe",
        children: jsx(Text, {
          children: `${wm.id ?? "none"}|${wm.connected}|${wm.workspaces.map((w) => w.label).join(",")}|${wm.mode ?? ""}`,
        }),
      });
    }

    setWindowManager("none");
    render(jsx(Probe, {}), (message) => messages.push(message));
    await flush();
    expect(lastCommit(messages)?.surfaces[0]?.root?.text).toBe("none|false||");
    expect(() => latestActions?.focusWorkspace("1")).not.toThrow();
    expect(() => latestActions?.cycleWorkspace(1)).not.toThrow();
    expect(() => latestActions?.setSpace(0, 30)).not.toThrow();
    expect(() => latestActions?.leaveMode()).not.toThrow();

    registerWindowManager(custom.connector);
    setWindowManager("aerospace");
    await flush();
    expect(custom.listenerCount()).toBe(1);
    expect(lastCommit(messages)?.surfaces[0]?.root?.text).toBe("aerospace|true|1,code|");

    latestActions?.focusWorkspace("code");
    expect(custom.focused).toEqual(["code"]);
    expect(() => latestActions?.cycleWorkspace(1)).not.toThrow();
    expect(() => latestActions?.setSpace(10, 20)).not.toThrow();
    expect(() => latestActions?.leaveMode()).not.toThrow();

    custom.push({
      connected: true,
      workspaces: [{ name: "code", label: "code", focused: true, visible: true, urgent: false }],
      tabs: [],
      mode: "resize",
      fullscreen: false,
    });
    await flush();
    expect(lastCommit(messages)?.surfaces[0]?.root?.text).toBe("aerospace|true|code|resize");

    unmount();
    expect(custom.listenerCount()).toBe(0);
  });

  test("Shell forwards window manager fullscreen to the host with a single connector subscription", async () => {
    const messages: RuntimeMessage[] = [];
    const custom = makeMockConnector("aerospace", "AeroSpace", {
      ...EMPTY_WINDOW_MANAGER_STATE,
      connected: true,
    });
    registerWindowManager(custom.connector);
    setWindowManager("aerospace");

    function Widget() {
      const wm = useWindowManager();
      return jsx(Surface, { id: "plain", children: jsx(Text, { children: wm.name ?? "" }) });
    }

    render(jsx(Shell, { children: jsx(Widget, {}) }), (message) => messages.push(message));
    await flush();
    expect(custom.listenerCount()).toBe(1);

    custom.push({ ...EMPTY_WINDOW_MANAGER_STATE, connected: true, fullscreen: true });
    expect(messages.filter((message) => message.type === "fullscreen")).toEqual([{ type: "fullscreen", fullscreen: true }]);

    unmount();
    expect(custom.listenerCount()).toBe(0);
    expect(messages.filter((message) => message.type === "fullscreen")).toEqual([
      { type: "fullscreen", fullscreen: true },
      { type: "fullscreen", fullscreen: false },
    ]);
  });

  test("ring lists each monitor's workspaces together and labels them the way Ring does", async () => {
    const dir = mkdtempSync(join(tmpdir(), "quickzsh-wm-test-"));
    const binPath = join(dir, "ring");
    const socketPath = join(dir, "ring.sock");
    writeFileSync(binPath, "");
    const on = (output: string, names: string[]) =>
      names.map((name) => ({ name, num: Number.parseInt(name, 10), output, focused: false, visible: false, urgent: false }));
    const server = Bun.listen({
      unix: socketPath,
      socket: {
        open(socket) {
          const workspaces = [...on("Dell", ["2:10", "2:2", "2:1:mail"]), ...on("Built-in", ["5", "1", "2", "3:4", "3:code"])];
          socket.write(encodeFrame(GET_WORKSPACES, workspaces));
        },
        data() {},
      },
    });
    const connector = createRingConnector({ binPath, resolveSocketPath: async () => socketPath });
    const unsubscribe = connector.subscribe(() => {});
    try {
      const deadline = Date.now() + 1000;
      while (Date.now() < deadline && connector.getState().workspaces.length === 0) await Bun.sleep(10);
      expect(connector.getState().workspaces.map(({ label }) => label)).toEqual(["1", "2", "3", "5", "3:4", "2:1", "2:2", "2:10"]);
    } finally {
      unsubscribe();
      server.stop(true);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("ring connector stays inert when binary is absent and speaks i3-ipc cleanly when available", async () => {
    const dir = mkdtempSync(join(tmpdir(), "quickzsh-wm-test-"));
    const missingBin = join(dir, "missing-ring");
    const fakeBin = join(dir, "ring");
    const socketPath = join(dir, "ring.sock");
    writeFileSync(fakeBin, "");

    const inert = createRingConnector({ binPath: missingBin });
    expect(inert.isAvailable()).toBe(false);
    const inertStates: WindowManagerState[] = [];
    const unsubInert = inert.subscribe((state) => inertStates.push(state));
    expect(inertStates).toEqual([EMPTY_WINDOW_MANAGER_STATE]);
    unsubInert();

    const commands: string[] = [];
    let serverBuffer = Buffer.alloc(0);
    const server = Bun.listen({
      unix: socketPath,
      socket: {
        data(socket, chunk) {
          serverBuffer = Buffer.concat([serverBuffer, Buffer.from(chunk)]);
          while (serverBuffer.length >= 14) {
            const len = serverBuffer.readUInt32LE(6);
            const type = serverBuffer.readUInt32LE(10);
            if (serverBuffer.length < 14 + len) break;
            const payload = serverBuffer.subarray(14, 14 + len).toString("utf8");
            serverBuffer = serverBuffer.subarray(14 + len);
            if (type === SUBSCRIBE) {
              socket.write(encodeFrame(SUBSCRIBE, { success: true }));
            } else if (type === GET_WORKSPACES) {
              socket.write(
                encodeFrame(GET_WORKSPACES, [
                  { name: "agent", num: 99, focused: false, visible: false, urgent: false },
                  { name: "2:web", num: 2, focused: true, visible: true, urgent: false },
                  { name: "1:code", num: 1, focused: false, visible: true, urgent: true },
                ]),
              );
            } else if (type === GET_BINDING_STATE) {
              socket.write(encodeFrame(GET_BINDING_STATE, { name: "resize" }));
            } else if (type === GET_CONFIG) {
              const config = [
                "set $mod Mod1",
                "bindsym $mod+w layout tabbed",
                "bindsym $mod+Shift+e layout toggle split",
                'mode "resize" {',
                "        bindsym f fullscreen toggle",
                "}",
              ].join("\n");
              socket.write(encodeFrame(GET_CONFIG, { config }));
            } else if (type === GET_TREE) {
              socket.write(
                encodeFrame(GET_TREE, {
                  type: "root",
                  nodes: [
                    {
                      type: "workspace",
                      name: "2:web",
                      layout: "tabbed",
                      focus: [12, 11],
                      nodes: [
                        { id: 11, type: "con", name: "Inbox", window: 1, pid: 501, window_properties: { class: "Mail" }, urgent: true },
                        { id: 12, type: "con", name: "Draft", window: 2, pid: 502, window_properties: { class: "Notes" }, focused: true, fullscreen_mode: 1 },
                      ],
                    },
                  ],
                }),
              );
            } else if (type === RUN_COMMAND) {
              commands.push(payload);
              if (payload.startsWith("reserve")) {
                socket.write(encodeFrame(RUN_COMMAND, [{ success: false, parse_error: true }]));
              }
            }
          }
        },
      },
    });

    try {
      let lookups = 0;
      const connector = createRingConnector({
        binPath: fakeBin,
        resolveSocketPath: async () => {
          lookups += 1;
          return socketPath;
        },
      });
      expect(connector.isAvailable()).toBe(true);
      connector.setSpace?.(0, 30);

      let latest = connector.getState();
      const unsub = connector.subscribe((state) => {
        latest = state;
      });

      const deadline = Date.now() + 1000;
      while (Date.now() < deadline && (!latest.connected || latest.workspaces.length < 3 || !latest.fullscreen)) {
        await Bun.sleep(10);
      }

      expect(latest.connected).toBe(true);
      expect(latest.workspaces.map((w) => [w.name, w.label, w.focused, w.urgent])).toEqual([
        ["1:code", "1", false, true],
        ["2:web", "2", true, false],
        ["agent", "A", false, false],
      ]);
      expect(latest.mode).toBe("resize");
      expect(latest.fullscreen).toBe(true);
      expect(latest.tabs).toEqual([
        { id: 11, title: "Inbox", app: "Mail", active: false, urgent: true },
        { id: 12, title: "Draft", app: "Notes", active: true, urgent: false },
      ]);

      expect(latest.workspaces.map((w) => w.windows)).toEqual([
        undefined,
        [
          { id: 11, app: "Mail", pid: 501, focused: false },
          { id: 12, app: "Notes", pid: 502, focused: true },
        ],
        undefined,
      ]);
      expect(latest.layout).toBe("tabbed");
      expect(latest.shortcuts).toEqual({ columns: "⌥ ⇧ E", rows: "⌥ ⇧ E", tabbed: "⌥ W" });

      connector.focusWorkspace('dev "1"');
      connector.setLayout?.("columns");
      connector.toggleFullscreen?.();
      connector.cycleWorkspace?.(-1);
      connector.focusTab?.(11);
      connector.leaveMode?.();
      await Bun.sleep(20);

      const spaceCommands = commands.filter((command) => /^(reserve|gaps)/.test(command));
      expect(spaceCommands).toEqual(["reserve top 0 bottom 30", "gaps top all set 0; gaps bottom all set 30"]);
      expect(commands).toContain('workspace "dev \\"1\\""');
      expect(commands).toContain("workspace next_on_output");
      expect(commands).toContain('mode "default"');
      expect(commands).toContain("[con_id=11] focus");
      expect(commands).toContain("layout splith");
      expect(commands).toContain("fullscreen toggle");

      server.stop(true);
      await Bun.sleep(900);
      expect(latest.connected).toBe(false);
      expect(lookups).toBe(1);

      unsub();
      await Bun.sleep(0);
      expect(connector.getState()).toEqual(EMPTY_WINDOW_MANAGER_STATE);
    } finally {
      server.stop(true);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
