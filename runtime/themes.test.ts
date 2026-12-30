import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import * as gruvbox from "../examples/themes/gruvbox";
import * as rosePine from "../examples/themes/rose-pine";
import * as taskbar from "../examples/themes/taskbar";
import { mergeApps } from "../examples/themes/taskbar/apps";
import { Taskbar } from "../examples/themes/taskbar/components/Taskbar";
import * as windows10 from "../examples/themes/windows-10";
import * as windows11 from "../examples/themes/windows-11";
import * as workspaceDock from "../examples/themes/workspace-dock";
import { WorkspaceDock } from "../examples/themes/workspace-dock/components/WorkspaceDock";
import * as winter from "../examples/themes/winter-2017";
import { weekOf } from "../examples/themes/winter-2017/system";
import { ControlCenter } from "../examples/themes/winter-2017/components/ControlCenter";
import { WinterBar } from "../examples/themes/winter-2017/components/WinterBar";
import { HomePreview } from "./parts";
import * as float from "./parts/float";
import { FloatBar } from "./parts/float/components/FloatBar";
import * as home from "./parts/home";
import { HomeBar } from "./parts/home/components/HomeBar";
import {
  forceCommit,
  getThemeVar,
  getWindowManager,
  handleMessage,
  registerWindowManager,
  render,
  setBaseCss,
  setStylesheet,
  setThemeCss,
  setThemes,
  setWindowManager,
  Shell,
  Themes,
  unmount,
  unregisterWindowManager,
  EMPTY_WINDOW_MANAGER_STATE,
  type RunningAppSnapshot,
  type RuntimeMessage,
  type Theme,
  type ThemeProblem,
  type UINode,
  type WindowManagerState,
} from "./index";
import { jsx } from "./jsx-runtime";

const SHIPPED: Theme[] = [
  { id: "gruvbox", Component: gruvbox.default, summary: gruvbox.summary },
  { id: "taskbar", Component: taskbar.default, summary: taskbar.summary, css: "#themes { background: #131b1c; }" },
  { id: "windows-11", Component: windows11.default, summary: windows11.summary },
];

const stateDir = mkdtempSync(join(tmpdir(), "quickzsh-themes-test-"));
const stateFile = join(stateDir, "nested", "active-theme");

afterEach(() => {
  unmount();
  setThemes([]);
  setWindowManager(null);
  setThemeCss("");
  setStylesheet("");
  setBaseCss("");
  rmSync(stateDir, { recursive: true, force: true });
});

const flush = () => Bun.sleep(0);

function lastCommit(messages: RuntimeMessage[]) {
  return messages.findLast((m) => m.type === "commit") as Extract<RuntimeMessage, { type: "commit" }> | undefined;
}

function lastReply(messages: RuntimeMessage[], requestId: string) {
  return messages.findLast((m) => m.type === "ctlReply" && m.requestId === requestId) as
    | Extract<RuntimeMessage, { type: "ctlReply" }>
    | undefined;
}

function findNode(node: UINode | undefined, predicate: (node: UINode) => boolean): UINode | undefined {
  if (!node) return undefined;
  if (predicate(node)) return node;
  for (const child of node.children ?? []) {
    const match = findNode(child, predicate);
    if (match) return match;
  }
  return undefined;
}

function hasText(node: UINode, text: string): boolean {
  return findNode(node, (child) => child.text === text) !== undefined;
}

async function mountThemes(
  themes: Theme[],
  props: { initial?: string; hotkey?: string } = {},
  problems: ThemeProblem[] = [],
) {
  setWindowManager("none");
  setThemes(themes, problems);
  const messages: RuntimeMessage[] = [];
  render(jsx(Themes, { ...props, stateFile }), (message) => messages.push(message));
  await flush();
  const surfaceIds = () => lastCommit(messages)!.surfaces.map((surface) => surface.id);
  const run = async (command: string) => {
    await handleMessage({ type: "ctl", surfaceId: "themes", args: [command], requestId: command });
    await flush();
    return lastReply(messages, command)?.output;
  };
  const press = async (hotkey: string) => {
    await handleMessage({ type: "hotkey", hotkey });
    await flush();
  };
  return { messages, surfaceIds, run, press };
}

describe("themes", () => {
  const plain = (id: string): Theme => ({ id, Component: () => null });

  test("CSS layering preserves base < style.css < theme.css across style reloads", () => {
    setBaseCss("#themes { background: #111111; border-radius: 24px; }");
    setStylesheet(":root { --accent: #34d399; } #themes { border-radius: 14px; }");
    setThemeCss(":root { --accent: #89b4fa; } #themes { background: #161822; }");
    expect(getThemeVar("--accent", "")).toBe("#89b4fa");

    setStylesheet(":root { --accent: #f472b6; } #themes { border-radius: 10px; }");
    expect(getThemeVar("--accent", "")).toBe("#89b4fa");

    setThemeCss("");
    expect(getThemeVar("--accent", "")).toBe("#f472b6");
  });

  test("starts on the initial theme, switches to another and remembers it", async () => {
    setStylesheet("#themes { border-radius: 18px; }");
    const first = await mountThemes(SHIPPED, { initial: "taskbar" });
    expect(first.surfaceIds()).toEqual(["taskbar"]);
    expect(await first.run("list")).toContain("* taskbar — Taskbar");

    await first.run("previous");
    const picker = lastCommit(first.messages)!.surfaces.find(({ id }) => id === "themes")!;
    expect(picker.surface).toMatchObject({ radius: 18, background: "#131b1c" });
    expect(await first.run("choose")).toBe("gruvbox");
    expect(first.surfaceIds()).toEqual(["gruvbox"]);
    expect(readFileSync(stateFile, "utf8")).toBe("gruvbox");

    unmount();
    const second = await mountThemes(SHIPPED, { initial: "taskbar" });
    expect(second.surfaceIds()).toEqual(["gruvbox"]);
    expect(await second.run("windows-11")).toBe("windows-11");
    expect(second.surfaceIds()).toEqual(["windows-11"]);
  });

  test("falls back to the initial theme when the remembered one is gone", async () => {
    const first = await mountThemes([plain("a"), plain("b"), plain("c")], { initial: "b" });
    await first.run("c");
    unmount();
    const second = await mountThemes([plain("a"), plain("b")], { initial: "b" });
    expect(await second.run("list")).toContain("* b");
  });

  test("falls back to taskbar when Workspace dock is active and the window manager is turned off", async () => {
    registerWindowManager({
      id: "temp-wm",
      name: "Temp",
      isAvailable: () => true,
      getState: () => ({ ...EMPTY_WINDOW_MANAGER_STATE, connected: true }),
      subscribe: (listener) => {
        listener({ ...EMPTY_WINDOW_MANAGER_STATE, connected: true });
        return () => {};
      },
      focusWorkspace: () => {},
    });
    try {
      setWindowManager("temp-wm");
      const dockTheme: Theme = {
        id: "workspace-dock",
        Component: () => null,
        available: () => Boolean(getWindowManager()),
      };
      setThemes([plain("home"), plain("taskbar"), dockTheme]);
      const messages: RuntimeMessage[] = [];
      render(jsx(Themes, { initial: "home", stateFile }), (message) => messages.push(message));
      await flush();
      await handleMessage({ type: "ctl", surfaceId: "themes", args: ["workspace-dock"], requestId: "pick-dock" });
      await flush();

      setWindowManager("none");
      await flush();
      await handleMessage({ type: "ctl", surfaceId: "themes", args: ["list"], requestId: "list-after" });
      await flush();
      expect(lastReply(messages, "list-after")?.output).toContain("* taskbar");
    } finally {
      unregisterWindowManager("temp-wm");
    }
  });

  test("an empty themes folder says so and Return does nothing", async () => {
    const { messages, press, run } = await mountThemes([], { hotkey: "alt+p" });
    await press("alt+p");
    const picker = lastCommit(messages)!.surfaces.find(({ id }) => id === "themes")!;
    expect(findNode(picker.root, (node) => node.text?.startsWith("No themes yet") ?? false)).toBeDefined();
    await press("return");
    expect(await run("choose")).toBe("no themes");
  });

  test("shows why a theme file did not load and keeps the others", async () => {
    const { surfaceIds, run } = await mountThemes([plain("a")], {}, [{ id: "broken", problem: "Line 3" }]);
    expect(surfaceIds()).toEqual(["broken-problem"]);
    expect(await run("list")).toBe("* a — A");
  });

  test("a bare theme gets a window and a throwing one shows its error", async () => {
    const { surfaceIds, run } = await mountThemes([
      { id: "bare", Component: () => jsx(Taskbar, { colors: taskbar.colors }) },
      { id: "text", Component: () => "hello" },
      {
        id: "throws",
        Component: () => {
          throw new Error("oops");
        },
      },
    ]);
    expect(surfaceIds()).toEqual(["taskbar"]);
    await run("text");
    expect(surfaceIds()).toEqual(["text"]);
    await run("throws");
    expect(surfaceIds()).toEqual(["throws-problem"]);
  });

  test("the menu bar icon lists the themes, marks the active one and can be hidden", async () => {
    const { messages, run } = await mountThemes([plain("home"), plain("my-bar")], { initial: "home" });
    const menuBar = () => messages.findLast((message) => message.type === "menuBar");
    const home = { id: "home", name: "Home", active: true };
    const myBar = { id: "my-bar", name: "My bar", active: false };
    expect(menuBar()).toEqual({ type: "menuBar", menuBarIcon: true, themes: [home, myBar] });

    await run("my-bar");
    expect(menuBar()).toMatchObject({ themes: [{ ...home, active: false }, { ...myBar, active: true }] });

    render(jsx(Shell, { menuBarIcon: false }), (message) => messages.push(message));
    expect(menuBar()).toEqual({ type: "menuBar", menuBarIcon: false, themes: [] });
  });

  test("the picker opens on its hotkey and holds its own keys only while open", async () => {
    const { messages, surfaceIds, press } = await mountThemes([plain("a"), plain("b")], { hotkey: "alt+p" });
    const held = () => messages.findLast((message) => message.type === "hotkeys");
    expect(held()).toEqual({ type: "hotkeys", hotkeys: ["alt+p"] });

    await press("alt+p");
    expect(surfaceIds()).toEqual(["themes"]);
    expect(held()).toEqual({ type: "hotkeys", hotkeys: ["alt+p", "escape", "h", "l", "left", "return", "right"] });

    await press("right");
    await press("return");
    expect(readFileSync(stateFile, "utf8")).toBe("b");
    expect(held()).toEqual({ type: "hotkeys", hotkeys: ["alt+p"] });

    await press("alt+p");
    await press("escape");
    expect(surfaceIds()).toEqual([]);
  });

  test("the picker shows an image or icon thumbnail, highlights the selection and closes on an outside click", async () => {
    const { messages, surfaceIds, run } = await mountThemes([
      { ...plain("a"), preview: "/tmp/a.png" },
      plain("b"),
    ]);
    await run("open");
    const picker = () => lastCommit(messages)!.surfaces[0]!;
    const ringOpacities = () => picker().root!.children![0]!.children!.map((card) => card.children![0]!.children![1]!.opacity);
    expect(picker().surface).toMatchObject({ background: "#16181cf0", radius: 24 });
    expect(findNode(picker().root, (node) => node.src === "/tmp/a.png")).toBeDefined();
    expect(findNode(picker().root, (node) => node.name === "rectangle.stack")).toBeDefined();
    expect(ringOpacities()).toEqual([1, 0]);

    await run("next");
    expect(ringOpacities()).toEqual([0, 1]);

    await handleMessage({ type: "event", surfaceId: "themes", handlerId: picker().surface!.onClickOutside! });
    await flush();
    expect(surfaceIds()).toEqual([]);
  });

  test("themes that do not fit the screen wrap into rows the arrow keys can reach", async () => {
    const { messages, press } = await mountThemes(["a", "b", "c", "d", "e", "f"].map(plain), { hotkey: "alt+p" });
    await press("alt+p");
    const rows = lastCommit(messages)!.surfaces[0]!.root!.children!;
    expect(rows.map((row) => row.children!.length)).toEqual([3, 3]);

    await press("down");
    await press("right");
    await press("return");
    expect(readFileSync(stateFile, "utf8")).toBe("e");
  });

  test("the picker uses auto-captured previews when a theme omits preview, and lets explicit previews override", async () => {
    const previewsDir = join(stateDir, "nested", "previews");
    mkdirSync(previewsDir, { recursive: true });
    const capturedA = join(previewsDir, "a.png");
    const capturedB = join(previewsDir, "b.png");
    const capturedHome = join(previewsDir, "home.png");
    const capturedWinter = join(previewsDir, "winter-2017.png");
    writeFileSync(capturedA, "png");
    writeFileSync(capturedB, "png");
    writeFileSync(capturedHome, "png");
    writeFileSync(capturedWinter, "png");

    const { messages, run } = await mountThemes([
      plain("a"),
      { ...plain("b"), preview: "/tmp/custom-b.png" },
      plain("c"),
      { ...plain("winter-2017"), preview: jsx(HomePreview, {}) },
    ]);
    await run("open");
    const picker = lastCommit(messages)!.surfaces[0]!;
    expect(findNode(picker.root, (node) => node.src === capturedA)).toBeDefined();
    expect(findNode(picker.root, (node) => node.src === "/tmp/custom-b.png")).toBeDefined();
    expect(findNode(picker.root, (node) => node.src === capturedB)).toBeUndefined();
    expect(findNode(picker.root, (node) => node.src === capturedWinter)).toBeDefined();
    expect(findNode(picker.root, (node) => node.src === capturedHome)).toBeUndefined();
    expect(findNode(picker.root, (node) => node.name === "rectangle.stack")).toBeDefined();
  });

  test("bars ask the window manager for space, or the host when none is connected", async () => {
    const spaces: number[] = [];
    let connected = true;
    registerWindowManager({
      id: "test-wm",
      name: "Test",
      isAvailable: () => true,
      getState: () => ({ ...EMPTY_WINDOW_MANAGER_STATE, connected }),
      subscribe: (listener) => {
        listener({ ...EMPTY_WINDOW_MANAGER_STATE, connected });
        return () => {};
      },
      focusWorkspace: () => {},
      setSpace: (_top, bottom) => spaces.push(bottom),
    });
    try {
      for (connected of [true, false]) {
        setWindowManager("test-wm");
        const messages: RuntimeMessage[] = [];
        render(jsx(HomeBar, { colors: home.colors }), (message) => messages.push(message));
        await flush();
        expect(lastCommit(messages)!.surfaces[0]!.surface!.reserveSpace).toBe(!connected);
        unmount();
      }
      expect(spaces).toEqual([30, 0, 30, 0]);
    } finally {
      unregisterWindowManager("test-wm");
    }
  });

  test("the workspace dock shows each workspace's windows, arranges them and leaves modes", async () => {
    const calls: string[] = [];
    const connected: WindowManagerState = {
      ...EMPTY_WINDOW_MANAGER_STATE,
      connected: true,
      layout: "columns",
      shortcuts: { tabbed: "⌥ W" },
      workspaces: [
        {
          name: "1",
          label: "1",
          focused: true,
          visible: true,
          urgent: false,
          windows: [{ id: 11, app: "Notes", pid: 7, focused: true }],
        },
        { name: "2", label: "2", focused: false, visible: false, urgent: false, windows: [] },
      ],
    };
    const listeners = new Set<(state: WindowManagerState) => void>();
    const publish = (state: WindowManagerState) => listeners.forEach((listener) => listener(state));
    registerWindowManager({
      id: "test-wm",
      name: "Test",
      isAvailable: () => true,
      getState: () => connected,
      subscribe: (listener) => {
        listeners.add(listener);
        listener(connected);
        return () => listeners.delete(listener);
      },
      focusWorkspace: (name) => calls.push(`workspace ${name}`),
      focusWindow: (id) => calls.push(`window ${id}`),
      setLayout: (layout) => calls.push(`layout ${layout}`),
      leaveMode: () => calls.push("leave"),
    });
    setWindowManager("test-wm");
    try {
      const messages: RuntimeMessage[] = [];
      render(jsx(WorkspaceDock, { colors: workspaceDock.colors }), (message) => messages.push(message));
      await handleMessage({
        type: "system",
        topic: "windows",
        data: {
          windows: {
            trusted: false,
            apps: [{ pid: 7, name: "Notes", path: "/Notes.app", active: true, hidden: false, windows: [] }],
          },
        },
      });
      await flush();
      const surfaces = () => {
        forceCommit();
        return lastCommit(messages)!.surfaces;
      };
      const surface = (index: number) => surfaces()[index]!;
      const click = async (index: number, label: string) => {
        const target = findNode(surface(index).root, (node) => Boolean(node.onClick) && hasText(node, label));
        await handleMessage({ type: "event", surfaceId: surface(index).id, handlerId: target!.onClick! });
        await flush();
      };

      expect(findNode(surface(0).root, (node) => node.src === "/Notes.app")).toBeDefined();
      expect(findNode(surface(0).root, (node) => node.text === "Notes")).toBeDefined();
      await click(0, "Empty");
      await click(0, "Arrange");
      expect(findNode(surface(1).root, (node) => node.text === "⌥ W")).toBeDefined();
      expect(findNode(surface(1).root, (node) => node.text === "Fill the screen")).toBeUndefined();
      await click(1, "Tabs");
      expect(surfaces()).toHaveLength(1);

      publish({ ...connected, mode: "resize" });
      await flush();
      expect(findNode(surface(0).root, (node) => node.text === "Resize mode is on")).toBeDefined();
      await click(0, "Done");
      expect(calls).toEqual(["workspace 2", "layout tabbed", "leave"]);

      publish(EMPTY_WINDOW_MANAGER_STATE);
      await flush();
      expect(surfaces()).toEqual([]);
      await Bun.sleep(1600);
      expect(findNode(surface(0).root, (node) => node.text === "Test isn't running")).toBeDefined();
    } finally {
      unmount();
      unregisterWindowManager("test-wm");
    }
  });

  test("workspace dock is available for any linked window manager and adapts when optional WM features are absent", async () => {
    const dockTheme: Theme = {
      id: "workspace-dock",
      Component: workspaceDock.default,
      summary: workspaceDock.summary,
      available: workspaceDock.available,
    };
    const { run } = await mountThemes([...SHIPPED, dockTheme], { initial: "taskbar" });
    expect(await run("list")).not.toContain("workspace-dock");

    const calls: string[] = [];
    const minimalState: WindowManagerState = {
      ...EMPTY_WINDOW_MANAGER_STATE,
      connected: true,
      workspaces: [
        { name: "1", label: "1", focused: true, visible: true, urgent: false },
        { name: "2:web", label: "2", focused: false, visible: false, urgent: false },
      ],
    };
    registerWindowManager({
      id: "custom-wm",
      name: "AeroSpace",
      isAvailable: () => true,
      getState: () => minimalState,
      subscribe: (listener) => {
        listener(minimalState);
        return () => {};
      },
      focusWorkspace: (name) => calls.push(`workspace ${name}`),
    });
    setWindowManager("custom-wm");
    await flush();
    try {
      expect(await run("list")).toContain("workspace-dock");

      const messages: RuntimeMessage[] = [];
      unmount();
      render(jsx(WorkspaceDock, { colors: workspaceDock.colors }), (message) => messages.push(message));
      await flush();
      const dock = lastCommit(messages)!.surfaces[0]!;
      expect(findNode(dock.root, (node) => node.text === "1")).toBeDefined();
      expect(findNode(dock.root, (node) => node.text === "web")).toBeDefined();
      expect(findNode(dock.root, (node) => node.text === "Empty")).toBeUndefined();
      expect(findNode(dock.root, (node) => node.text === "Arrange")).toBeUndefined();
      const secondCard = findNode(dock.root, (node) => Boolean(node.onClick) && hasText(node, "web"))!;
      await handleMessage({ type: "event", surfaceId: dock.id, handlerId: secondCard.onClick! });
      expect(calls).toEqual(["workspace 2:web"]);

      const clock = findNode(dock.root, (node) => Boolean(node.onClick) && /[AP]M$/.test(node.children?.[0]?.text ?? ""))!;
      await handleMessage({ type: "event", surfaceId: dock.id, handlerId: clock.onClick! });
      await handleMessage({
        type: "system",
        topic: "controls",
        data: { controls: { brightness: 40, keepAwake: false, outputs: [], outputId: 0 } },
      });
      await flush();
      const panel = lastCommit(messages)!.surfaces.find(({ id }) => id === "workspace-dock-controls")!;
      expect(hasText(panel.root!, "40%")).toBe(true);
    } finally {
      unmount();
      unregisterWindowManager("custom-wm");
    }
  });

  test("bars divide monitors and agent workspaces, clip long dock labels, and keep HomeBar focus aligned", async () => {
    const multiState: WindowManagerState = {
      ...EMPTY_WINDOW_MANAGER_STATE,
      connected: true,
      workspaces: [
        {
          name: "1",
          label: "1",
          output: "Built-in",
          focused: false,
          visible: true,
          urgent: false,
          windows: [{ id: 1, app: "Rex", pid: 10, focused: false }],
        },
        {
          name: "2:1",
          label: "2:1",
          output: "Dell",
          focused: true,
          visible: true,
          urgent: true,
          windows: [{ id: 2, app: "T3 Code", pid: 20, focused: true }],
        },
        {
          name: "agent-ringtest",
          label: "@ringtest",
          output: "Built-in",
          agent: true,
          focused: false,
          visible: false,
          urgent: false,
          windows: [{ id: 3, app: "Calculator", pid: 30, focused: false }],
        },
        {
          name: "agent-docs",
          label: "@docs",
          output: "Dell",
          agent: true,
          focused: false,
          visible: false,
          urgent: false,
          windows: [],
        },
      ],
    };
    registerWindowManager({
      id: "multi-wm",
      name: "Ring",
      isAvailable: () => true,
      getState: () => multiState,
      subscribe: (listener) => {
        listener(multiState);
        return () => {};
      },
      focusWorkspace: () => {},
      setLayout: () => {},
    });
    setWindowManager("multi-wm");
    try {
      const dockMessages: RuntimeMessage[] = [];
      render(jsx(WorkspaceDock, { colors: workspaceDock.colors }), (message) => dockMessages.push(message));
      await handleMessage({
        type: "system",
        topic: "screen",
        data: { screen: { width: 1512, height: 982, menuBarHeight: 32, notchWidth: 0, displays: [{ id: 1, x: 0, y: 0, width: 1512, height: 982 }] } },
      });
      await flush();
      const dockRow = lastCommit(dockMessages)!.surfaces[0]!.root!;
      expect(dockRow.children?.length).toBe(8);
      expect(dockRow.children?.[1]).toMatchObject({ type: "box", width: 1, height: 24 });
      expect(dockRow.children?.[3]).toMatchObject({ type: "stack", width: 5 });
      const agentCard = dockRow.children?.[4]!;
      expect(agentCard.clip).toBe(true);
      expect(agentCard.background).toBe(workspaceDock.colors.card);
      expect(hasText(agentCard, "@")).toBe(true);
      expect(hasText(agentCard, "ringtest")).toBe(true);
      expect(agentCard.children?.[1]?.gap).toBe(-3);
      const captionTexts = agentCard.children?.[1]?.children ?? [];
      expect(captionTexts.every((node) => (node.maxWidth ?? 0) > 0)).toBe(true);
      const arrangeButton = findNode(dockRow, (node) => Boolean(node.onClick) && hasText(node, "Arrange"))!;
      await handleMessage({ type: "event", surfaceId: "workspace-dock", handlerId: arrangeButton.onClick! });
      await flush();
      const arrangeMenu = lastCommit(dockMessages)!.surfaces.find(({ id }) => id === "workspace-dock-arrange")!;
      expect(arrangeMenu.surface?.x).toBe(802);
      unmount();

      const winterMessages: RuntimeMessage[] = [];
      render(jsx(WinterBar, { colors: winter.colors }), (message) => winterMessages.push(message));
      await flush();
      const winterStrip = lastCommit(winterMessages)!.surfaces[0]!.root!.children![0]!;
      expect(winterStrip.children?.length).toBe(6);
      expect(hasText(winterStrip, "@ringtest")).toBe(true);
      expect(hasText(winterStrip, "@docs")).toBe(true);
      unmount();

      const homeMessages: RuntimeMessage[] = [];
      render(jsx(HomeBar, { colors: home.colors }), (message) => homeMessages.push(message));
      await flush();
      const homeStrip = lastCommit(homeMessages)!.surfaces[0]!.root!.children![1]!.children![0]!;
      expect(homeStrip.children?.[0]).toMatchObject({ type: "box", x: 36, width: 36 });
      expect(homeStrip.children?.length).toBe(7);
      expect(hasText(homeStrip, "@ringtest")).toBe(true);
      expect(hasText(homeStrip, "@docs")).toBe(true);
      const focusedButton = homeStrip.children?.[3]!;
      expect(focusedButton.children?.[1]).toMatchObject({ type: "box", x: 30, y: 6 });
      unmount();

      const floatMessages: RuntimeMessage[] = [];
      render(jsx(FloatBar, { colors: float.colors }), (message) => floatMessages.push(message));
      await flush();
      const floatStrip = lastCommit(floatMessages)!.surfaces[0]!.root!.children![0]!.children![1]!;
      expect(floatStrip.children?.length).toBe(6);
      expect(hasText(floatStrip, "@ringtest")).toBe(true);
      expect(hasText(floatStrip, "@docs")).toBe(true);
      expect(floatStrip.children?.[2]).toMatchObject({ paddingX: 6 });
    } finally {
      unmount();
      unregisterWindowManager("multi-wm");
    }
  });

  test("Winter bar shows the front app and real volume without a window manager", async () => {
    setWindowManager("none");
    const messages: RuntimeMessage[] = [];
    render(jsx(WinterBar, { colors: winter.colors }), (message) => messages.push(message));
    await handleMessage({ type: "system", topic: "frontApp", data: { frontApp: { name: "Ghostty", bundleId: "com.mitchellh.ghostty" } } });
    await handleMessage({ type: "system", topic: "audio", data: { audio: { volume: 65, muted: false, deviceName: "Speakers" } } });
    await flush();
    const bar = lastCommit(messages)!.surfaces[0]!;
    expect(bar.id).toBe("winter-bar");
    expect(hasText(bar.root!, "Ghostty")).toBe(true);

    const buttons: UINode[] = [];
    findNode(bar.root, (node) => {
      if (node.onClick) buttons.push(node);
      return false;
    });
    expect(buttons).toHaveLength(1);
    await handleMessage({ type: "event", surfaceId: "winter-bar", handlerId: buttons[0]!.onClick! });
    await flush();
    const findPanel = () => lastCommit(messages)!.surfaces.find(({ id }) => id === "winter-control-center");
    expect(findPanel()).toBeUndefined();
    await handleMessage({
      type: "system",
      topic: "controls",
      data: { controls: { keepAwake: false, outputs: [], outputId: 0 } },
    });
    await flush();
    const panel = findPanel()!;
    expect(hasText(panel.root!, "65%")).toBe(true);
    expect(hasText(panel.root!, "Split")).toBe(false);
    unmount();
  });

  test("Winter control center switches settings, moves sliders and picks a speaker", async () => {
    setWindowManager("none");
    const messages: RuntimeMessage[] = [];
    render(jsx(ControlCenter, { colors: winter.colors, marginY: 54, onClose: () => {} }), (message) => messages.push(message));
    const controls = {
      wifiOn: true,
      wifiSignal: 62,
      brightness: 50,
      keyboardBrightness: 30,
      nightShift: false,
      keepAwake: false,
      inputVolume: 59,
      outputs: [{ id: 4, name: "MacBook Air Speakers" }, { id: 9, name: "Studio Display" }],
      outputId: 4,
    };
    const audio = { volume: 19, muted: false, deviceName: "MacBook Air Speakers" };
    await handleMessage({ type: "system", topic: "controls", data: { controls } });
    await handleMessage({ type: "system", topic: "audio", data: { audio } });
    await handleMessage({ type: "system", topic: "appearance", data: { appearance: { dark: true, accentColor: "#007aff" } } });
    await flush();

    const panel = () => lastCommit(messages)!.surfaces[0]!;
    const send = (handlerId: string, value?: number) =>
      handleMessage({ type: "event", surfaceId: panel().id, handlerId, value });
    const click = async (label: string) => {
      const matches: UINode[] = [];
      findNode(panel().root, (node) => {
        if (node.onClick && hasText(node, label)) matches.push(node);
        return false;
      });
      await send(matches.at(-1)!.onClick!);
      await flush();
    };
    const sliders = () => {
      const found: UINode[] = [];
      findNode(panel().root, (node) => {
        if (node.type === "slider") found.push(node);
        return false;
      });
      return found;
    };

    expect(hasText(panel().root!, "62% signal")).toBe(true);
    expect(hasText(panel().root!, "True Tone")).toBe(false);
    await click("Dark mode");
    await click("Night Shift");
    await click("Keep awake");
    const [brightness, keyboard, volume] = sliders();
    await send(brightness!.onChange!, 0.8);
    await send(keyboard!.onCommit!, 0.4);
    await send(volume!.onChange!, 0.25);
    await click("MacBook Air Speakers");
    await click("Studio Display");
    await send(sliders()[1]!.onChange!, 0.5);

    const sent = messages.flatMap((message) => (message.type === "control" ? [[message.control, message.value]] : []));
    expect(sent).toEqual([
      ["darkMode", 0],
      ["nightShift", 1],
      ["keepAwake", 1],
      ["brightness", 80],
      ["keyboardBrightness", 40],
      ["volume", 25],
      ["output", 9],
      ["inputVolume", 50],
    ]);
    unmount();
  });

  test("Winter bar focuses workspaces and windows, and arranges windows from its menu", async () => {
    const calls: string[] = [];
    const state: WindowManagerState = {
      ...EMPTY_WINDOW_MANAGER_STATE,
      connected: true,
      layout: "columns",
      workspaces: [
        {
          name: "1",
          label: "1",
          focused: true,
          visible: true,
          urgent: false,
          windows: [
            { id: 10, app: "Safari", pid: 1, focused: true },
            { id: 11, app: "Notes", pid: 2, focused: false },
          ],
        },
        { name: "2", label: "Mail", focused: false, visible: false, urgent: false },
      ],
    };
    registerWindowManager({
      id: "winter-wm",
      name: "Test",
      isAvailable: () => true,
      getState: () => state,
      subscribe: (listener) => {
        listener(state);
        return () => {};
      },
      focusWorkspace: (name) => calls.push(`workspace ${name}`),
      focusWindow: (id) => calls.push(`window ${id}`),
      setLayout: (layout) => calls.push(`layout ${layout}`),
      toggleFullscreen: () => calls.push("fullscreen"),
    });
    setWindowManager("winter-wm");
    try {
      const messages: RuntimeMessage[] = [];
      render(jsx(WinterBar, { colors: winter.colors }), (message) => messages.push(message));
      await flush();
      const bar = lastCommit(messages)!.surfaces[0]!;
      const slidesWhenMoved = (node: UINode) => node.spring !== undefined;
      expect(findNode(bar.root, slidesWhenMoved)).toBeUndefined();
      const click = async (matches: (node: UINode) => boolean) => {
        const button = findNode(bar.root, (node) => Boolean(node.onClick) && matches(node))!;
        await handleMessage({ type: "event", surfaceId: bar.id, handlerId: button.onClick! });
      };
      await click((node) => hasText(node, "Mail"));
      await click((node) => hasText(node, "Notes"));
      const arrange = async (label: string) => {
        await click((node) => node.children?.length === 1 && node.children[0]!.type === "icon");
        await flush();
        const menu = () => lastCommit(messages)!.surfaces.find(({ id }) => id === "winter-arrange");
        const row = findNode(menu()!.root, (node) => Boolean(node.onClick) && hasText(node, label))!;
        await handleMessage({ type: "event", surfaceId: "winter-arrange", handlerId: row.onClick! });
        await flush();
        expect(menu()).toBeUndefined();
      };
      await arrange("Top and bottom");
      await arrange("Fill the screen");
      expect(calls).toEqual(["workspace 2", "window 11", "layout rows", "fullscreen"]);
    } finally {
      unmount();
      unregisterWindowManager("winter-wm");
    }
  });

  test("Winter clock lists the week across a month and year change", () => {
    expect(weekOf(new Date(2026, 11, 31)).map((day) => day.getDate())).toEqual([27, 28, 29, 30, 31, 1, 2]);
    expect(weekOf(new Date(2027, 0, 3)).map((day) => day.getDate())).toEqual([3, 4, 5, 6, 7, 8, 9]);
  });

  test("Winter 2017 and the workspace dock ship the same control center pages", () => {
    const page = (theme: string, name: string) =>
      readFileSync(join(import.meta.dir, "../examples/themes", theme, "components", `${name}.tsx`), "utf8");
    for (const name of ["HomePage", "controls"]) {
      expect(page("workspace-dock", name)).toBe(page("winter-2017", name).replaceAll("WinterColors", "DockColors"));
    }
  });

  test("Taskbar and Workspace dock show the notch island only on a screen with a notch", async () => {
    setWindowManager("none");
    const size = { width: 1512, height: 982, visibleWidth: 1512, visibleHeight: 950, scale: 2 };
    const notch = { notchWidth: 180, notchHeight: 32, notchCenterX: 756, menuBarHeight: 32 };
    for (const theme of [taskbar, workspaceDock]) {
      const messages: RuntimeMessage[] = [];
      render(jsx(theme.default, {}), (message) => messages.push(message));
      const showsIsland = async (hasNotch: boolean) => {
        await handleMessage({ type: "system", topic: "screen", data: { screen: { ...size, ...notch, hasNotch, displays: [] } } });
        await flush();
        return lastCommit(messages)!.surfaces.some(({ id }) => id === "island");
      };
      expect(await showsIsland(true)).toBe(true);
      expect(await showsIsland(false)).toBe(false);
      unmount();
    }
  });

  test("Taskbar, Workspace dock and Winter 2017 ship the same notch island", () => {
    const notch = (theme: string) =>
      readFileSync(join(import.meta.dir, "../examples/themes", theme, "components/NotchIsland.tsx"), "utf8");
    expect(notch("winter-2017")).toBe(notch("taskbar"));
    expect(notch("workspace-dock")).toBe(notch("taskbar"));
  });

  test("themes that share a menu ship the same copy of it", async () => {
    const themes = join(import.meta.dir, "../examples/themes");
    const versions = new Map<string, Set<string>>();
    for (const path of new Bun.Glob("*/components/menus/*.tsx").scanSync(themes)) {
      const name = basename(path);
      versions.set(name, (versions.get(name) ?? new Set()).add(readFileSync(join(themes, path), "utf8")));
    }
    expect(versions.size).toBe(10);
    expect([...versions].filter(([, copies]) => copies.size > 1).map(([name]) => name)).toEqual([]);
  });

  test("HomeBar and FloatBar mount cleanly, open Control Center, and FloatBar leaves the notch center empty", async () => {
    setWindowManager("none");
    const homeMessages: RuntimeMessage[] = [];
    render(jsx(HomeBar, { colors: home.colors }), (message) => homeMessages.push(message));
    await flush();
    const homeBar = lastCommit(homeMessages)?.surfaces[0];
    expect(homeBar?.id).toBe("home-bar");

    const trayButton = findNode(homeBar?.root, (node) => typeof node.onClick === "string");
    expect(trayButton).toBeDefined();
    await handleMessage({ type: "event", surfaceId: "home-bar", handlerId: trayButton!.onClick! });
    await flush();
    expect(lastCommit(homeMessages)?.surfaces.map((s) => s.id)).toEqual(["home-bar", "control-center"]);
    unmount();

    const floatMessages: RuntimeMessage[] = [];
    render(jsx(FloatBar, { colors: float.colors }), (message) => floatMessages.push(message));
    await flush();
    const floatBar = lastCommit(floatMessages)?.surfaces[0];
    expect(floatBar?.id).toBe("float-bar");
    expect(floatBar?.surface?.y).toBe(0);
    expect(floatBar?.surface?.level).toBe("above-menu");
    expect(floatBar?.surface?.showInFullscreen).toBe(false);
    expect(floatBar?.root?.type).toBe("stack");
    const rowChildren = floatBar?.root?.children?.[0]?.children ?? [];
    expect(rowChildren.some((child) => child.type === "spacer")).toBe(true);
    expect(rowChildren.length).toBe(4);

    const floatTray = findNode(floatBar?.root, (node) => typeof node.onClick === "string");
    expect(floatTray).toBeDefined();
    await handleMessage({ type: "event", surfaceId: "float-bar", handlerId: floatTray!.onClick! });
    await flush();
    expect(lastCommit(floatMessages)?.surfaces.map((s) => s.id)).toEqual(["float-bar", "control-center"]);
  });
});

describe("Windows 10, Windows 11, Gruvbox and Rosé Pine", () => {
  const systemUpdate = (topic: "battery" | "controls" | "windows", value: unknown) =>
    handleMessage({ type: "system", topic, data: { [topic]: value } });

  async function mountTheme(Component: Theme["Component"]) {
    setWindowManager("none");
    const messages: RuntimeMessage[] = [];
    render(jsx(Component, {}), (message) => messages.push(message));
    await flush();
    const surface = (id: string) => lastCommit(messages)!.surfaces.find((item) => item.id === id);
    const toggle = async (id: string) => {
      await handleMessage({ type: "ctl", surfaceId: id, args: [], requestId: id });
      await flush();
    };
    return { messages, surface, toggle };
  }

  test.each([
    ["windows-10", windows10.default, "windows-10-start"],
    ["gruvbox", gruvbox.default, "gruvbox-music"],
    ["rose-pine", rosePine.default, "rose-pine-dashboard"],
  ])("%s opens and closes its panel", async (id, Component, panel) => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response("", { status: 503 })) as unknown as typeof fetch;
    const { surface, toggle } = await mountTheme(Component);
    await Bun.sleep(100);
    expect(surface(id)).toBeDefined();
    expect(surface(panel)).toBeUndefined();
    await toggle(id);
    expect(surface(panel)).toBeDefined();
    await toggle(id);
    expect(surface(panel)).toBeUndefined();
    globalThis.fetch = realFetch;
  });

  test("the Windows 10 weather tile shows the forecast", async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      Response.json({
        current: { temperature_2m: -3.6, weather_code: 73, is_day: 1 },
        daily: {
          time: ["2026-12-28", "2026-12-29"],
          weather_code: [73, 0],
          temperature_2m_max: [-1.2, 4.4],
          temperature_2m_min: [-8, -2],
        },
      })) as unknown as typeof fetch;
    const { surface, toggle } = await mountTheme(windows10.default);
    await toggle("windows-10");
    await Bun.sleep(10);
    const menu = surface("windows-10-start")!.root!;
    expect(hasText(menu, "-4°")).toBe(true);
    expect(findNode(menu, (node) => node.name === "cloud.snow.fill")).toBeDefined();
    const tile = findNode(menu, (node) => Boolean(node.onClick) && hasText(node, "San Francisco"))!;
    await handleMessage({ type: "event", surfaceId: "windows-10-start", handlerId: tile.onClick! });
    await flush();
    expect(hasText(surface("windows-10-start")!.root!, "Tuesday")).toBe(true);
    globalThis.fetch = realFetch;
  });

  test("Windows 11 quick settings switch Wi-Fi", async () => {
    const { messages, surface, toggle } = await mountTheme(windows11.default);
    await systemUpdate("controls", { wifiOn: true, brightness: 40, keepAwake: false, outputs: [], outputId: 0 });
    await toggle("windows-11");
    const wifi = findNode(
      surface("windows-11-settings")!.root,
      (node) => node.children?.[1]?.text === "Wi-Fi",
    )!.children![0]!;
    await handleMessage({ type: "event", surfaceId: "windows-11-settings", handlerId: wifi.onClick! });
    expect(messages).toContainEqual({ type: "control", control: "wifi", value: 0 });
  });

  test.each([
    ["windows-10", windows10.default, 6],
    ["windows-11", windows11.default, 3],
    ["gruvbox", gruvbox.default, 7],
    ["rose-pine", rosePine.default, 6],
  ])("every %s bar button opens its own menu, not System Settings", async (id, Component, menus) => {
    const spawn = spyOn(Bun, "spawn");
    const { messages, surface } = await mountTheme(Component);
    await systemUpdate("battery", { percent: 80, charging: false, pluggedIn: false, lowPowerMode: false, hasBattery: true });
    await systemUpdate("controls", { wifiOn: true, keepAwake: false, outputs: [], outputId: 0 });
    const finder = { pid: 1, name: "Finder", path: "/System/Library/CoreServices/Finder.app", active: true, hidden: false, windows: [] };
    await systemUpdate("windows", { trusted: true, apps: [finder] });
    await Bun.sleep(100);
    const bars = lastCommit(messages)!.surfaces.map((bar) => bar.id);
    const opened = new Set<string>();
    for (const bar of bars) {
      const handlers: string[] = [];
      findNode(surface(bar)!.root, (node) => {
        if (node.onClick && !node.children?.some((child) => child.type === "image")) handlers.push(node.onClick);
        return false;
      });
      for (const handlerId of handlers) {
        await handleMessage({ type: "event", surfaceId: bar, handlerId });
        await flush();
        const popup = lastCommit(messages)!.surfaces.find((item) => !bars.includes(item.id))!;
        opened.add(popup.id);
        await handleMessage({ type: "event", surfaceId: popup.id, handlerId: popup.surface!.onClickOutside! });
        await flush();
      }
    }
    expect(opened.size).toBe(menus);
    expect(spawn.mock.calls.filter(([command]) => (command as string[])[0] === "open")).toEqual([]);
    spawn.mockRestore();
  });

  test("clicking another bar button switches menus, even though the open menu sees a click outside", async () => {
    const { messages, surface, toggle } = await mountTheme(gruvbox.default);
    await toggle("gruvbox");
    const music = surface("gruvbox-music")!;
    const clock = findNode(surface("gruvbox")!.root, (node) => Boolean(node.onClick) && node.background === gruvbox.colors.yellow)!;
    await handleMessage({ type: "event", surfaceId: "gruvbox", handlerId: clock.onClick! });
    await handleMessage({ type: "event", surfaceId: "gruvbox-music", handlerId: music.surface!.onClickOutside! });
    await flush();
    expect(lastCommit(messages)!.surfaces.map(({ id }) => id)).toEqual(["gruvbox", "gruvbox-calendar"]);
  });

  test("Gruvbox keeps windows clear of its left bar", async () => {
    const spaces: number[][] = [];
    registerWindowManager({
      id: "test-wm",
      name: "Test",
      isAvailable: () => true,
      getState: () => EMPTY_WINDOW_MANAGER_STATE,
      subscribe: () => () => {},
      focusWorkspace: () => {},
      setSpace: (top, bottom, left = 0) => spaces.push([top, bottom, left]),
    });
    setWindowManager("test-wm");
    render(jsx(gruvbox.default, {}), () => {});
    await flush();
    unmount();
    unregisterWindowManager("test-wm");
    expect(spaces).toEqual([[0, 0, 84], [0, 0, 0]]);
  });

  test("Rosé Pine sits beside the notch when the menu bar hides, and below a visible menu bar", async () => {
    const spawn = spyOn(Bun, "spawn");
    const screen = { width: 1470, height: 956, visibleWidth: 1470, visibleHeight: 924, scale: 2, notchWidth: 180, notchHeight: 32, notchCenterX: 735, menuBarHeight: 32, displays: [] };
    const barTop = async (hidesMenuBar: string, hasNotch: boolean) => {
      spawn.mockImplementation((() => ({
        stdout: new Blob([hidesMenuBar]).stream(),
        stderr: new Blob([]).stream(),
        exited: Promise.resolve(0),
        kill: () => {},
      })) as unknown as typeof Bun.spawn);
      const { surface } = await mountTheme(rosePine.default);
      await handleMessage({ type: "system", topic: "screen", data: { screen: { ...screen, hasNotch } } });
      await Bun.sleep(20);
      const top = surface("rose-pine")!.surface!.y;
      unmount();
      return top;
    };
    expect(await barTop("1", true)).toBe(2);
    expect(await barTop("0", true)).toBe(38);
    expect(await barTop("1", false)).toBe(38);
    spawn.mockRestore();
  });

  test("the Windows 10 and Windows 11 taskbars mark the active app", async () => {
    for (const [id, theme] of [["windows-10", windows10], ["windows-11", windows11]] as const) {
      const { surface } = await mountTheme(theme.default);
      const finder = { pid: 1, name: "Finder", path: "/System/Library/CoreServices/Finder.app", active: true, hidden: false, windows: [] };
      await systemUpdate("windows", { trusted: false, apps: [finder] });
      await flush();
      const button = findNode(surface(id)!.root, (node) => node.children?.[0]?.src === finder.path)!;
      expect(button.children).toHaveLength(2);
      unmount();
    }
  });

  test("Windows 10 and Windows 11 ship the same app list", () => {
    const apps = (theme: string) =>
      readFileSync(join(import.meta.dir, "../examples/themes", theme, "apps.ts"), "utf8");
    expect(apps("windows-11")).toBe(apps("windows-10"));
  });
});

describe("taskbar", () => {
  const window = { id: 7, title: "Draft", focused: true, minimized: false, fullscreen: false };
  const notes: RunningAppSnapshot = {
    pid: 42,
    name: "Test Notes",
    path: "/Apps/Test Notes.app",
    active: true,
    hidden: false,
    windows: [window],
  };

  test("keeps pins in order and appends other running apps", () => {
    const preview = { ...notes, pid: 43, name: "Preview", path: "/Cryptex/Preview.app" };
    const apps = mergeApps(["/Apps/Mail.app", "/Apps/Preview.app"], [notes, preview]);
    expect(apps.map(({ name, pinned, running }) => [name, pinned, running?.pid])).toEqual([
      ["Mail", true, undefined],
      ["Preview", true, 43],
      ["Test Notes", false, 42],
    ]);
  });

  async function clickNotes(app: RunningAppSnapshot) {
    setWindowManager("none");
    const messages: RuntimeMessage[] = [];
    render(jsx(Taskbar, { colors: taskbar.colors }), (message) => messages.push(message));
    await flush();
    await handleMessage({ type: "system", topic: "windows", data: { windows: { trusted: true, apps: [app] } } });
    await flush();
    const bar = lastCommit(messages)!.surfaces.find((surface) => surface.id === "taskbar")!;
    expect(bar.surface).toMatchObject({ level: "floating", replacesDock: false, reserveSpace: true, screen: "primary" });
    const button = findNode(bar.root, (node) => !!node.onRightClick && !!findNode(node, (child) => child.src === app.path))!;
    await handleMessage({ type: "event", handlerId: button.onClick });
    await flush();
    return { messages, button };
  }

  test("clicking minimizes the active window and focuses an inactive one", async () => {
    const active = await clickNotes(notes);
    expect(active.messages).toContainEqual({ type: "window", action: "minimize", windowId: 7 });
    const inactive = await clickNotes({ ...notes, active: false });
    expect(inactive.messages).toContainEqual({ type: "window", action: "focus", windowId: 7 });
  });

  async function mountTaskbar() {
    setWindowManager("none");
    const messages: RuntimeMessage[] = [];
    render(jsx(Taskbar, { colors: taskbar.colors }), (message) => messages.push(message));
    await flush();
    const pushApps = async (apps: RunningAppSnapshot[]) => {
      await handleMessage({ type: "system", topic: "windows", data: { windows: { trusted: true, apps } } });
      await flush();
    };
    const click = async (path: string) => {
      const bar = lastCommit(messages)!.surfaces.find((surface) => surface.id === "taskbar")!;
      const button = findNode(bar.root, (node) => !!node.onRightClick && !!findNode(node, (child) => child.src === path))!;
      await handleMessage({ type: "event", handlerId: button.onClick });
      await flush();
      return button;
    };
    return { messages, pushApps, click };
  }

  test("clicking toggles a single window between minimized and open, and focuses hidden apps", async () => {
    const { messages, pushApps, click } = await mountTaskbar();
    const windowActions = () =>
      messages
        .filter((m): m is Extract<RuntimeMessage, { type: "window" }> => m.type === "window")
        .map(({ action, windowId }) => `${action}:${windowId}`);

    await pushApps([{ ...notes, active: false, windows: [{ ...window, focused: false, minimized: true }] }]);
    await click(notes.path);

    await pushApps([{ ...notes, active: true, windows: [{ ...window, focused: true, minimized: false }] }]);
    await click(notes.path);

    await pushApps([{ ...notes, active: true, windows: [{ ...window, focused: false, minimized: true }] }]);
    await click(notes.path);

    await pushApps([{ ...notes, active: true, hidden: true, windows: [{ ...window, focused: true, minimized: false }] }]);
    await click(notes.path);

    expect(windowActions()).toEqual(["focus:7", "minimize:7", "focus:7", "focus:7"]);
  });

  test("clicking an active app opens the window list when multiple windows exist and minimizes once pruned to one", async () => {
    const { messages, pushApps, click } = await mountTaskbar();
    const secondWindow = { id: 8, title: "Scratch", focused: false, minimized: false, fullscreen: false };

    await pushApps([{ ...notes, windows: [window, secondWindow] }]);
    await click(notes.path);
    expect(lastCommit(messages)!.surfaces.some((surface) => surface.id === "taskbar-windows")).toBe(true);
    expect(messages.filter((m) => m.type === "window")).toEqual([]);

    await pushApps([notes]);
    await click(notes.path);
    expect(messages).toContainEqual({ type: "window", action: "minimize", windowId: 7 });
    expect(lastCommit(messages)!.surfaces.some((surface) => surface.id === "taskbar-windows")).toBe(false);
  });

  test("reserves room for the access button and tray so many apps do not overflow the bar", async () => {
    setWindowManager("none");
    const messages: RuntimeMessage[] = [];
    render(jsx(Taskbar, { colors: taskbar.colors }), (message) => messages.push(message));
    await flush();
    await handleMessage({
      type: "system",
      topic: "screen",
      data: {
        screen: {
          width: 1512,
          height: 982,
          visibleWidth: 1512,
          visibleHeight: 950,
          scale: 2,
          hasNotch: true,
          notchWidth: 180,
          notchHeight: 32,
          notchCenterX: 756,
          menuBarHeight: 32,
          displays: [{ id: 1, x: 0, y: 0, width: 1512, height: 982, visibleWidth: 1512, visibleHeight: 950, scale: 2, hasNotch: true, notchWidth: 180, notchHeight: 32, notchCenterX: 756, menuBarHeight: 32 }],
        },
      },
    });
    const manyApps: RunningAppSnapshot[] = Array.from({ length: 30 }, (_, index) => ({
      pid: 100 + index,
      name: `App ${index}`,
      path: `/Apps/App${index}.app`,
      active: index === 0,
      hidden: false,
      windows: [],
    }));
    await handleMessage({ type: "system", topic: "windows", data: { windows: { trusted: false, apps: manyApps } } });
    await flush();
    const bar = lastCommit(messages)!.surfaces.find((surface) => surface.id === "taskbar")!;
    const row = bar.root!.children![1]!;
    const appButtons = (row.children ?? []).filter((child) => Boolean(child.onRightClick));
    const totalAppWidth = appButtons.reduce((sum, child) => sum + (child.width ?? 0), 0);
    expect(appButtons.length).toBeGreaterThan(0);
    expect(50 + totalAppWidth + 440).toBeLessThanOrEqual(1512);
  });

  test("clicking Allow window control explains Accessibility before requesting access", async () => {
    setWindowManager("none");
    const messages: RuntimeMessage[] = [];
    render(jsx(Taskbar, { colors: taskbar.colors }), (message) => messages.push(message));
    await flush();
    await handleMessage({ type: "system", topic: "windows", data: { windows: { trusted: false, apps: [notes] } } });
    await flush();

    const bar = lastCommit(messages)!.surfaces.find((surface) => surface.id === "taskbar")!;
    const accessBtn = findNode(bar.root, (node) => Boolean(node.onClick) && hasText(node, "Allow window control"))!;
    await handleMessage({ type: "event", surfaceId: "taskbar", handlerId: accessBtn.onClick! });
    await flush();
    expect(messages.filter((m) => m.type === "window")).toEqual([]);

    const prompt = lastCommit(messages)!.surfaces.find((surface) => surface.id === "taskbar-access")!;
    expect(prompt).toBeDefined();
    const openBtn = findNode(prompt.root, (node) => Boolean(node.onClick) && hasText(node, "Open Accessibility"))!;
    await handleMessage({ type: "event", surfaceId: "taskbar-access", handlerId: openBtn.onClick! });
    await flush();
    expect(messages).toContainEqual({ type: "window", action: "request-access" });
    expect(lastCommit(messages)!.surfaces.some((surface) => surface.id === "taskbar-access")).toBe(false);
  });

  test("right-clicking opens a menu that places the window", async () => {
    const { messages, button } = await clickNotes(notes);
    await handleMessage({ type: "event", handlerId: button.onRightClick });
    await flush();
    const menu = lastCommit(messages)!.surfaces.find((surface) => surface.id === "taskbar-menu")!;
    const leftHalf = findNode(
      menu.root,
      (node) => !!node.onClick && node.children?.[0]?.name === "rectangle.lefthalf.filled",
    )!;
    await handleMessage({ type: "event", handlerId: leftHalf.onClick });
    expect(messages).toContainEqual({ type: "window", action: "place", windowId: 7, frame: [0, 0, 0.5, 1] });
  });

  test("the right-click menu outlives the hover timers and quits the app", async () => {
    const { messages, button } = await clickNotes(notes);
    await handleMessage({ type: "event", handlerId: button.onHoverStart });
    await Bun.sleep(400);
    expect(lastCommit(messages)!.surfaces.some((surface) => surface.id === "taskbar-windows")).toBe(true);
    await handleMessage({ type: "event", handlerId: button.onRightClick });
    await handleMessage({ type: "event", handlerId: button.onHoverEnd });
    await Bun.sleep(400);
    const menu = lastCommit(messages)!.surfaces.find((surface) => surface.id === "taskbar-menu")!;
    const quit = findNode(menu.root, (node) => !!node.onClick && node.children?.[0]?.name === "power")!;
    await handleMessage({ type: "event", handlerId: quit.onClick });
    expect(messages).toContainEqual({ type: "window", action: "quit", pid: 42 });
  });

  test("reports window manager fullscreen to the host without unmounting the bar", async () => {
    const listeners = new Set<(state: WindowManagerState) => void>();
    const base = { ...EMPTY_WINDOW_MANAGER_STATE, connected: true };
    const publish = (state: WindowManagerState) => listeners.forEach((listener) => listener(state));
    registerWindowManager({
      id: "test-wm",
      name: "Test",
      isAvailable: () => true,
      getState: () => base,
      subscribe: (listener) => {
        listeners.add(listener);
        listener(base);
        return () => listeners.delete(listener);
      },
      focusWorkspace: () => {},
    });
    setWindowManager("test-wm");
    try {
      const messages: RuntimeMessage[] = [];
      render(jsx(Taskbar, { hideDock: true, colors: taskbar.colors }), (message) => messages.push(message));
      await flush();
      expect(lastCommit(messages)!.surfaces.map((surface) => surface.id)).toEqual(["taskbar"]);

      publish({ ...base, fullscreen: true });
      await flush();
      expect(messages.filter((message) => message.type === "fullscreen")).toEqual([{ type: "fullscreen", fullscreen: true }]);
      expect(lastCommit(messages)!.surfaces[0]!.surface!.replacesDock).toBe(true);

      publish({ ...base, fullscreen: false });
      await flush();
      expect(messages.filter((message) => message.type === "fullscreen")).toEqual([
        { type: "fullscreen", fullscreen: true },
        { type: "fullscreen", fullscreen: false },
      ]);
    } finally {
      unmount();
      unregisterWindowManager("test-wm");
    }
  });
});
