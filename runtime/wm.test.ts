import { afterEach, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  aerospaceConnector,
  chooseWindowManager,
  connectWindowManager,
  createAeroSpaceConnector,
  createRingConnector,
  createWindowManager,
  createYabaiConnector,
  EMPTY_WINDOW_MANAGER_STATE,
  getWindowManager,
  getWindowManagerPreference,
  handleMessage,
  json,
  listWindowManagers,
  loadWindowManagerPreference,
  readWindowManagerPreference,
  refreshWindowManager,
  registerWindowManager,
  render,
  ringConnector,
  run,
  setWindowManager,
  Shell,
  Surface,
  Text,
  unmount,
  unregisterWindowManager,
  useFullscreenSync,
  useReservedBottom,
  useReservedSpace,
  useWindowManager,
  yabaiConnector,
  type RuntimeMessage,
  type WindowManagerConnector,
  type WindowManagerState,
} from "./index";
import { Fragment, jsx } from "./jsx-runtime";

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

const BUILTIN_CONNECTORS = [ringConnector, aerospaceConnector, yabaiConnector];
const BUILTIN_IDS = new Set(BUILTIN_CONNECTORS.map((connector) => connector.id));

afterEach(() => {
  unmount();
  setWindowManager(null);
  for (const connector of [...listWindowManagers()]) {
    if (!BUILTIN_IDS.has(connector.id)) {
      unregisterWindowManager(connector.id);
    }
  }
  for (const connector of BUILTIN_CONNECTORS) {
    registerWindowManager(connector);
  }
});

describe("window manager connectors", () => {
  test("ships ring, aerospace, and yabai as built-in connectors and supports disabling via setWindowManager('none')", () => {
    expect(listWindowManagers().map((connector) => connector.id)).toEqual(["ring", "aerospace", "yabai"]);
    expect(getWindowManager("ring")).toBe(ringConnector);
    expect(getWindowManager("aerospace")).toBe(aerospaceConnector);
    expect(getWindowManager("yabai")).toBe(yabaiConnector);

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
    expect(() => latestActions?.moveWindowToWorkspace(1, "code")).not.toThrow();
    const moved: [number, string][] = [];
    custom.connector.moveWindowToWorkspace = (windowId, workspaceName) => moved.push([windowId, workspaceName]);
    latestActions?.moveWindowToWorkspace(1, "code");
    expect(moved).toEqual([[1, "code"]]);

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

  test("ring lists each monitor's workspaces together, keeps agent spaces at the end, and labels them the way Ring does", async () => {
    const dir = mkdtempSync(join(tmpdir(), "quickzsh-wm-test-"));
    const binPath = join(dir, "ring");
    const socketPath = join(dir, "ring.sock");
    writeFileSync(binPath, "");
    const on = (output: string, names: string[]) =>
      names.map((name) => ({ name, num: Number.parseInt(name, 10), output, focused: false, visible: false, urgent: false }));
    const commands: string[] = [];
    const server = Bun.listen({
      unix: socketPath,
      socket: {
        open(socket) {
          const workspaces = [
            ...on("Dell", ["2:10", "2:2", "2:1:mail", "agent-docs"]),
            ...on("Built-in", ["5", "agent-ringtest", "1", "2", "3:4", "3:code", "agent"]),
            ...on("Side", ["7"]),
          ];
          socket.write(encodeFrame(GET_WORKSPACES, workspaces));
          const tree = {
            type: "root",
            nodes: [
              { type: "workspace", name: "1", nodes: [{ id: 21, type: "con", window: 1 }] },
              { type: "workspace", name: "2:2", nodes: [{ id: 22, type: "con", window: 2 }] },
              { type: "workspace", name: "7", nodes: [{ id: 23, type: "con", window: 3 }] },
            ],
          };
          socket.write(encodeFrame(GET_TREE, tree));
        },
        data(_socket, chunk) {
          let buf = Buffer.from(chunk);
          while (buf.length >= 14) {
            const len = buf.readUInt32LE(6);
            const type = buf.readUInt32LE(10);
            if (buf.length < 14 + len) break;
            const payload = buf.subarray(14, 14 + len).toString("utf8");
            buf = buf.subarray(14 + len);
            if (type === RUN_COMMAND) commands.push(payload);
          }
        },
      },
    });
    const connector = createRingConnector({ binPath, resolveSocketPath: async () => socketPath });
    const unsubscribe = connector.subscribe(() => {});
    try {
      const deadline = Date.now() + 1000;
      while (Date.now() < deadline && !connector.getState().workspaces.some((workspace) => workspace.windows)) await Bun.sleep(10);
      expect(connector.getState().workspaces.map(({ name, label, output, agent }) => [name, label, output, Boolean(agent)])).toEqual([
        ["1", "1", "Built-in", false],
        ["2", "2", "Built-in", false],
        ["3:code", "3", "Built-in", false],
        ["5", "5", "Built-in", false],
        ["3:4", "3:4", "Built-in", false],
        ["7", "7", "Side", false],
        ["2:1:mail", "2:1", "Dell", false],
        ["2:2", "2:2", "Dell", false],
        ["2:10", "2:10", "Dell", false],
        ["agent", "@agent", "Built-in", true],
        ["agent-docs", "@docs", "Dell", true],
        ["agent-ringtest", "@ringtest", "Built-in", true],
      ]);

      connector.focusWorkspace("1");
      connector.focusWorkspace("2:1:mail");
      connector.focusWorkspace("agent-ringtest");
      await Bun.sleep(20);
      expect(commands).toContain('focus output "Built-in", workspace --no-auto-back-and-forth "1"');
      expect(commands).toContain('focus output "Dell", workspace --no-auto-back-and-forth "2:1:mail"');
      expect(commands).toContain('workspace --no-auto-back-and-forth "agent-ringtest"');

      commands.length = 0;
      connector.moveWindowToWorkspace?.(21, "2:2");
      connector.moveWindowToWorkspace?.(22, "3:code");
      connector.moveWindowToWorkspace?.(22, "4");
      connector.moveWindowToWorkspace?.(22, "3:4");
      connector.moveWindowToWorkspace?.(23, "1");
      connector.moveWindowToWorkspace?.(22, 'dev "1" \\');
      await Bun.sleep(20);
      expect(commands).toEqual([
        '[con_id=21] move --no-auto-back-and-forth container to workspace "2:2"',
        '[con_id=22] move container to output 1, move --no-auto-back-and-forth container to workspace "3:code"',
        '[con_id=22] move container to output 1, move --no-auto-back-and-forth container to workspace "4"',
        '[con_id=22] move --no-auto-back-and-forth container to workspace "3:4"',
        '[con_id=23] move --no-auto-back-and-forth container to workspace "1"',
        '[con_id=22] move --no-auto-back-and-forth container to workspace "dev \\"1\\" \\\\"',
      ]);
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
      expect(latest.workspaces.map((w) => [w.name, w.label, w.focused, w.urgent, Boolean(w.agent)])).toEqual([
        ["1:code", "1", false, true, false],
        ["2:web", "2", true, false, false],
        ["agent", "@agent", false, false, true],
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
      connector.moveWindowToWorkspace?.(11, "1:code");
      connector.leaveMode?.();
      await Bun.sleep(20);

      const spaceCommands = commands.filter((command) => /^(reserve|gaps)/.test(command));
      expect(spaceCommands).toEqual(["reserve top 0 bottom 30 left 0 right 0", "gaps top all set 0; gaps bottom all set 30"]);
      expect(commands).toContain('workspace --no-auto-back-and-forth "dev \\"1\\""');
      expect(commands).toContain("workspace next_on_output");
      expect(commands).toContain('mode "default"');
      expect(commands).toContain("[con_id=11] focus");
      expect(commands).toContain('[con_id=11] move --no-auto-back-and-forth container to workspace "1:code"');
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

  test("connectWindowManager and createWindowManager derive id, normalize state, dedupe updates, throttle scroll, and clean up", async () => {
    const dir = mkdtempSync(join(tmpdir(), "quickzsh-wm-connect-"));
    try {
      const missing = createWindowManager(
        { name: "Missing WM", binary: join(dir, "nope") },
        async () => {
          throw new Error("should not run");
        },
        { focusWorkspace: () => {} },
      );
      expect(missing.id).toBe("missing-wm");
      expect(missing.isAvailable()).toBe(false);
      const inertStates: WindowManagerState[] = [];
      missing.subscribe((state) => inertStates.push(state))();
      expect(inertStates).toEqual([EMPTY_WINDOW_MANAGER_STATE]);

      const logFile = join(dir, "log.txt");
      const fakeBin = join(dir, "fake-wm");
      writeFileSync(
        fakeBin,
        `#!/bin/sh
if [ "$1" = "list" ]; then
  echo '[{"name":"1","focused":true},{"name":"2","focused":false}]'
  exit 0
fi
if [ "$1" = "-m" ] && [ "$2" = "config" ] && [ "$3" = "external_bar" ] && [ -z "$4" ]; then
  echo 'main:32:0'
  exit 0
fi
echo "$*" >> "${logFile}"
`,
      );
      chmodSync(fakeBin, 0o755);

      let focused = "1";
      let failRead = false;
      let reads = 0;
      let watchStopped = false;
      let triggerWatch: (() => void) | undefined;

      const wm = {
        name: "My WM",
        binary: fakeBin,
        pollMs: 0,
        watch: (refresh: () => void) => {
          triggerWatch = refresh;
          return () => {
            watchStopped = true;
          };
        },
      };

      async function read() {
        reads += 1;
        if (failRead) return null;
        const rows = await json<{ name: string; focused: boolean }[]>(fakeBin, "list");
        return {
          workspaces: rows.map((row) => ({
            name: row.name,
            focused: row.name === focused,
            output: row.name === "1" ? "Built-in" : undefined,
            agent: row.name === "2" ? true : undefined,
          })),
        };
      }

      const actions = {
        focusWorkspace: async (name: string) => {
          focused = name;
          await run(fakeBin, "workspace", name);
        },
        cycleWorkspace: (direction: "prev" | "next") => run(fakeBin, "step", direction),
      };

      const connector = connectWindowManager(wm, read, actions);
      expect(connector.id).toBe("my-wm");
      expect(getWindowManager("my-wm")).toBe(connector);
      expect(connector.isAvailable()).toBe(true);
      expect(connector.leaveMode).toBeUndefined();

      const waitFor = async (predicate: () => boolean, timeoutMs = 1000) => {
        const deadline = Date.now() + timeoutMs;
        while (!predicate() && Date.now() < deadline) {
          await Bun.sleep(10);
        }
      };

      const emissions: WindowManagerState[] = [];
      const unsub = connector.subscribe((state) => emissions.push(state));
      await waitFor(() => emissions.length >= 2);

      expect(emissions).toHaveLength(2);
      expect(emissions[1]).toEqual({
        connected: true,
        workspaces: [
          { name: "1", label: "1", focused: true, visible: true, urgent: false, output: "Built-in" },
          { name: "2", label: "2", focused: false, visible: false, urgent: false, agent: true },
        ],
        tabs: [],
        mode: null,
        fullscreen: false,
      });

      triggerWatch?.();
      await waitFor(() => reads >= 2);
      expect(reads).toBe(2);
      expect(emissions).toHaveLength(2);

      connector.focusWorkspace("2");
      await waitFor(() => connector.getState().workspaces.find((w) => w.name === "2")?.focused === true);
      connector.cycleWorkspace?.(-1);
      connector.cycleWorkspace?.(-1);
      await waitFor(() => existsSync(logFile) && readFileSync(logFile, "utf8").trim().split("\n").length >= 2);

      expect(connector.getState().workspaces.find((w) => w.name === "2")?.focused).toBe(true);
      expect(readFileSync(logFile, "utf8").trim().split("\n")).toEqual(["workspace 2", "step next"]);

      failRead = true;
      connector.refresh?.();
      await waitFor(() => !connector.getState().connected);
      expect(connector.getState()).toEqual(EMPTY_WINDOW_MANAGER_STATE);

      unsub();
      expect(watchStopped).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("Shell exposes quickzsh ctl wm status and refresh", async () => {
    let refreshes = 0;
    const custom: WindowManagerConnector = {
      id: "ctl-wm",
      name: "CtlWM",
      isAvailable: () => true,
      getState: () => ({ ...EMPTY_WINDOW_MANAGER_STATE, connected: true }),
      subscribe: (listener) => {
        listener({ ...EMPTY_WINDOW_MANAGER_STATE, connected: true });
        return () => {};
      },
      focusWorkspace: () => {},
      refresh: () => {
        refreshes += 1;
      },
    };
    registerWindowManager(custom);
    setWindowManager("ctl-wm");

    const messages: RuntimeMessage[] = [];
    render(jsx(Shell, {}), (message) => messages.push(message));
    await flush();

    await handleMessage({ type: "ctl", surfaceId: "wm", args: ["status"], requestId: "status-1" });
    await handleMessage({ type: "ctl", surfaceId: "wm", args: ["refresh"], requestId: "refresh-1" });
    await flush();

    expect(messages).toContainEqual({ type: "ctlReply", requestId: "status-1", output: "ctl-wm (connected)" });
    expect(messages).toContainEqual({ type: "ctlReply", requestId: "refresh-1", output: "ctl-wm" });
    expect(refreshes).toBe(1);

    expect(refreshWindowManager()).toBe(true);
    expect(refreshes).toBe(2);
  });

  test("chooseWindowManager persists selection, ctl wm list/use switches it, and menuBar publishes available WMs", async () => {
    const dir = mkdtempSync(join(tmpdir(), "quickzsh-wm-pref-"));
    const stateFile = join(dir, "active-wm");
    try {
      const first = makeMockConnector("wm-one", "WM One", { ...EMPTY_WINDOW_MANAGER_STATE, connected: true });
      const second = makeMockConnector("wm-two", "WM Two", { ...EMPTY_WINDOW_MANAGER_STATE, connected: true });
      const absent = makeMockConnector("wm-absent", "WM Absent", EMPTY_WINDOW_MANAGER_STATE, false);
      registerWindowManager(first.connector);
      registerWindowManager(second.connector);
      registerWindowManager(absent.connector);

      chooseWindowManager("wm-two", stateFile);
      expect(readWindowManagerPreference(stateFile)).toBe("wm-two");
      expect(getWindowManagerPreference()).toBe("wm-two");
      expect(getWindowManager()?.id).toBe("wm-two");

      setWindowManager("wm-absent");
      expect(getWindowManager()?.id).not.toBe("wm-absent");

      loadWindowManagerPreference(stateFile);
      const messages: RuntimeMessage[] = [];
      function Host() {
        useFullscreenSync(stateFile);
        return jsx(Surface, { id: "wm-host", children: jsx(Text, { children: "ok" }) });
      }
      render(jsx(Host, {}), (message) => messages.push(message));
      await flush();

      expect(getWindowManager()?.id).toBe("wm-two");
      const menuBar = () => messages.findLast((message) => message.type === "menuBar");
      expect(menuBar()).toMatchObject({
        type: "menuBar",
        menuBarIcon: true,
        windowManagers: expect.arrayContaining([
          { id: "wm-one", name: "WM One", active: false },
          { id: "wm-two", name: "WM Two", active: true },
          { id: "none", name: "None", active: false },
        ]),
      });

      await handleMessage({ type: "ctl", surfaceId: "wm", args: ["list"], requestId: "list-1" });
      await handleMessage({ type: "ctl", surfaceId: "wm", args: ["use", "none"], requestId: "use-none" });
      await handleMessage({ type: "ctl", surfaceId: "wm", args: ["use", "wm-one"], requestId: "use-one" });
      await handleMessage({ type: "ctl", surfaceId: "wm", args: ["use", "wm-absent"], requestId: "use-absent" });
      await handleMessage({ type: "ctl", surfaceId: "wm", args: ["use", "missing"], requestId: "use-bad" });
      await flush();

      const listReply = messages.findLast((m) => m.type === "ctlReply" && m.requestId === "list-1") as Extract<
        RuntimeMessage,
        { type: "ctlReply" }
      >;
      expect(listReply.output).toContain("* wm-two: WM Two");
      expect(listReply.output).toContain("  none: None");
      expect(messages).toContainEqual({ type: "ctlReply", requestId: "use-none", output: "none" });
      expect(messages).toContainEqual({ type: "ctlReply", requestId: "use-one", output: "wm-one" });
      expect(messages).toContainEqual({
        type: "ctlReply",
        requestId: "use-absent",
        output: "wm-absent is not installed",
      });
      expect(messages).toContainEqual({
        type: "ctlReply",
        requestId: "use-bad",
        output: "unknown window manager: missing",
      });
      expect(readWindowManagerPreference(stateFile)).toBe("wm-one");
      expect(menuBar()).toMatchObject({
        windowManagers: expect.arrayContaining([
          { id: "wm-one", name: "WM One", active: true },
          { id: "wm-two", name: "WM Two", active: false },
        ]),
      });

      chooseWindowManager(null, stateFile);
      expect(readWindowManagerPreference(stateFile)).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("useReservedBottom stays true when the connected WM does not implement setSpace", async () => {
    const noSpace = makeMockConnector("no-space", "NoSpace", { ...EMPTY_WINDOW_MANAGER_STATE, connected: true });
    registerWindowManager(noSpace.connector);
    setWindowManager("no-space");
    let reserve = false;
    function Bar() {
      reserve = useReservedBottom(30);
      return jsx(Surface, { id: "bar", children: jsx(Text, { children: String(reserve) }) });
    }
    render(jsx(Bar, {}), () => {});
    await flush();
    expect(reserve).toBe(true);
  });

  test("re-subscribing while an earlier refresh is still in flight still runs a fresh read", async () => {
    let releaseFirst!: () => void;
    let calls = 0;
    const connector = createWindowManager(
      { name: "Slow WM", isAvailable: () => true, pollMs: 0 },
      async () => {
        calls += 1;
        if (calls === 1) {
          await new Promise<void>((resolve) => {
            releaseFirst = resolve;
          });
          return { workspaces: [{ name: "stale", focused: true }] };
        }
        return { workspaces: [{ name: "fresh", focused: true }] };
      },
      { focusWorkspace: () => {} },
    );

    const unsub1 = connector.subscribe(() => {});
    await Bun.sleep(10);
    unsub1();

    let latest = connector.getState();
    const unsub2 = connector.subscribe((state) => {
      latest = state;
    });
    await Bun.sleep(20);
    releaseFirst();
    await Bun.sleep(20);

    expect(calls).toBe(2);
    expect(latest.workspaces.map((w) => w.name)).toEqual(["fresh"]);
    unsub2();
  });

  test("aerospace connector stays inert when absent and parses state and commands when available", async () => {
    const dir = mkdtempSync(join(tmpdir(), "quickzsh-wm-aerospace-"));
    try {
      const inert = createAeroSpaceConnector({ binPath: join(dir, "missing-aerospace"), pollMs: 0 });
      expect(inert.isAvailable()).toBe(false);

      const logFile = join(dir, "commands.log");
      const modeFile = join(dir, "mode.txt");
      const failFile = join(dir, "fail");
      writeFileSync(modeFile, "service");

      const fakeBin = join(dir, "aerospace");
      writeFileSync(
        fakeBin,
        `#!/bin/sh
if [ -f "${failFile}" ]; then exit 1; fi
case "$1" in
  list-workspaces)
    echo '[{"workspace":"1","workspace-is-focused":true,"workspace-is-visible":true},{"workspace":"2","workspace-is-focused":false,"workspace-is-visible":false}]'
    ;;
  list-windows)
    if [ "$2" = "--all" ]; then
      echo '[{"window-id":101,"app-name":"Terminal","app-pid":410,"workspace":"1"},{"window-id":102,"app-name":"Browser","app-pid":420,"workspace":"2"}]'
    else
      echo '[{"window-id":101,"window-parent-container-layout":"v_tiles","window-is-fullscreen":true}]'
    fi
    ;;
  list-modes)
    cat "${modeFile}"
    ;;
  *)
    if [ "$1" = "-m" ] && [ "$2" = "config" ] && [ "$3" = "external_bar" ] && [ -z "$4" ]; then
  echo 'main:32:0'
  exit 0
fi
echo "$*" >> "${logFile}"
    ;;
esac
`,
      );
      chmodSync(fakeBin, 0o755);

      const connector = createAeroSpaceConnector({ binPath: fakeBin, pollMs: 0 });
      expect(connector.isAvailable()).toBe(true);

      let latest = connector.getState();
      const unsub = connector.subscribe((state) => {
        latest = state;
      });
      const deadline = Date.now() + 1000;
      while (Date.now() < deadline && !latest.connected) {
        await Bun.sleep(10);
      }

      expect(latest.connected).toBe(true);
      expect(latest.mode).toBe("service");
      expect(latest.fullscreen).toBe(true);
      expect(latest.layout).toBe("rows");
      expect(latest.workspaces).toEqual([
        {
          name: "1",
          label: "1",
          focused: true,
          visible: true,
          urgent: false,
          windows: [{ id: 101, app: "Terminal", pid: 410, focused: true }],
        },
        {
          name: "2",
          label: "2",
          focused: false,
          visible: false,
          urgent: false,
          windows: [{ id: 102, app: "Browser", pid: 420, focused: false }],
        },
      ]);

      writeFileSync(modeFile, "main");
      connector.focusWorkspace("2");
      connector.cycleWorkspace?.(-1);
      connector.focusWindow?.(102);
      connector.moveWindowToWorkspace?.(101, "2");
      connector.setLayout?.("tabbed");
      connector.toggleFullscreen?.();
      connector.leaveMode?.();
      await Bun.sleep(120);

      expect(latest.mode).toBeNull();
      const commands = readFileSync(logFile, "utf8").trim().split("\n");
      expect(commands).toContain("workspace 2");
      expect(commands).toContain("workspace --no-stdin --wrap-around next");
      expect(commands).toContain("focus --window-id 102");
      expect(commands).toContain("move-node-to-workspace --window-id 101 2");
      expect(commands).toContain("layout h_accordion");
      expect(commands).toContain("fullscreen");
      expect(commands).toContain("mode main");

      writeFileSync(failFile, "1");
      connector.refresh?.();
      await Bun.sleep(80);
      expect(latest.connected).toBe(false);

      unsub();
      expect(connector.getState()).toEqual(EMPTY_WINDOW_MANAGER_STATE);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("yabai connector stays inert when absent and parses spaces, stacks, fullscreen, and external_bar", async () => {
    const dir = mkdtempSync(join(tmpdir(), "quickzsh-wm-yabai-"));
    try {
      const inert = createYabaiConnector({ binPath: join(dir, "missing-yabai"), pollMs: 0 });
      expect(inert.isAvailable()).toBe(false);

      const logFile = join(dir, "commands.log");
      const fakeBin = join(dir, "yabai");
      writeFileSync(
        fakeBin,
        `#!/bin/sh
if [ "$1" = "-m" ] && [ "$2" = "query" ] && [ "$3" = "--spaces" ]; then
  echo '[{"index":1,"label":"code","type":"stack","has-focus":true,"is-visible":true,"is-native-fullscreen":false},{"index":2,"label":"","type":"bsp","has-focus":false,"is-visible":false,"is-native-fullscreen":false}]'
  exit 0
fi
if [ "$1" = "-m" ] && [ "$2" = "query" ] && [ "$3" = "--windows" ]; then
  echo '[{"id":11,"pid":501,"app":"Editor","title":"main.ts","space":1,"has-focus":false,"has-fullscreen-zoom":false,"is-minimized":false,"is-hidden":false,"stack-index":1},{"id":12,"pid":502,"app":"Terminal","title":"zsh","space":1,"has-focus":true,"has-fullscreen-zoom":true,"is-minimized":false,"is-hidden":false,"stack-index":2},{"id":13,"pid":503,"app":"Hidden","title":"x","space":2,"has-focus":false,"has-fullscreen-zoom":false,"is-minimized":true,"is-hidden":false,"stack-index":0}]'
  exit 0
fi
if [ "$1" = "-m" ] && [ "$2" = "config" ] && [ "$3" = "external_bar" ] && [ -z "$4" ]; then
  echo 'main:32:0'
  exit 0
fi
echo "$*" >> "${logFile}"
`,
      );
      chmodSync(fakeBin, 0o755);

      const connector = createYabaiConnector({ binPath: fakeBin, pollMs: 0 });
      expect(connector.isAvailable()).toBe(true);
      connector.setSpace?.(0, 30);

      let latest = connector.getState();
      const unsub = connector.subscribe((state) => {
        latest = state;
      });
      const deadline = Date.now() + 1000;
      while (Date.now() < deadline && !latest.connected) {
        await Bun.sleep(10);
      }

      expect(latest.connected).toBe(true);
      expect(latest.layout).toBe("tabbed");
      expect(latest.fullscreen).toBe(true);
      expect(latest.tabs).toEqual([
        { id: 11, title: "main.ts", app: "Editor", active: false, urgent: false },
        { id: 12, title: "zsh", app: "Terminal", active: true, urgent: false },
      ]);
      expect(latest.workspaces).toEqual([
        {
          name: "1:code",
          label: "1",
          focused: true,
          visible: true,
          urgent: false,
          windows: [
            { id: 11, app: "Editor", pid: 501, focused: false },
            { id: 12, app: "Terminal", pid: 502, focused: true },
          ],
        },
        {
          name: "2",
          label: "2",
          focused: false,
          visible: false,
          urgent: false,
          windows: [],
        },
      ]);

      connector.focusWorkspace("1:code");
      connector.cycleWorkspace?.(1);
      connector.focusWindow?.(11);
      connector.moveWindowToWorkspace?.(12, "1:code");
      connector.setLayout?.("columns");
      connector.toggleFullscreen?.();
      await Bun.sleep(100);

      unsub();
      connector.setSpace?.(0, 0);
      await Bun.sleep(80);

      const commands = readFileSync(logFile, "utf8").trim().split("\n");
      expect(commands).toContain("-m config external_bar main:32:30");
      expect(commands).toContain("-m config external_bar main:32:0");
      expect(commands).toContain("-m space --focus 1");
      expect(commands).toContain("-m space --focus prev");
      expect(commands).toContain("-m window --focus 11");
      expect(commands).toContain("-m window 12 --space 1");
      expect(commands).toContain("-m space --layout bsp");
      expect(commands).toContain("-m window --toggle zoom-fullscreen");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("useReservedSpace passes right edge, aggregates multiple bars, and only returns host fallback for bottom bars", () => {
    const calls: number[][] = [];
    const custom: WindowManagerConnector = {
      id: "space-wm",
      name: "SpaceWM",
      isAvailable: () => true,
      getState: () => ({ ...EMPTY_WINDOW_MANAGER_STATE, connected: true }),
      subscribe(listener) {
        listener(this.getState());
        return () => {};
      },
      focusWorkspace() {},
      setSpace(top, bottom, left = 0, right = 0) {
        calls.push([top, bottom, left, right]);
      },
    };
    registerWindowManager(custom);
    setWindowManager("space-wm");
    let rightFallback = true;
    function LeftBar() {
      useReservedSpace({ left: 68 });
      return null;
    }
    function RightBar() {
      rightFallback = useReservedSpace({ right: 84 });
      return null;
    }
    render(jsx(Fragment, { children: [jsx(LeftBar, {}), jsx(RightBar, {})] }), () => {});
    expect(rightFallback).toBe(false);
    expect(calls.at(-1)).toEqual([0, 0, 68, 84]);
    unmount();
    expect(calls.at(-1)).toEqual([0, 0, 0, 0]);

    setWindowManager("none");
    let noWmRightFallback = true;
    let noWmBottomFallback = false;
    function NoWmBars() {
      noWmRightFallback = useReservedSpace({ right: 84 });
      noWmBottomFallback = useReservedSpace({ bottom: 44 });
      return null;
    }
    render(jsx(NoWmBars, {}), () => {});
    expect(noWmRightFallback).toBe(false);
    expect(noWmBottomFallback).toBe(true);
    unmount();
  });
});
