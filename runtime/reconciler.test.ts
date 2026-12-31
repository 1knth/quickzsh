import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import {
  Badge,
  Bar,
  Box,
  box,
  Button,
  Card,
  Circle,
  Column,
  createContext,
  experimental,
  forceCommit,
  handleMessage,
  Icon,
  icon,
  Line,
  Overlay,
  Path,
  Pill,
  pill,
  renderTree,
  Ring,
  ring,
  Row,
  Segmented,
  setStylesheet,
  setWidgets,
  Shell,
  Slider,
  Surface,
  surface,
  Text,
  text,
  TextInput,
  textInput,
  placeWindow,
  unmount,
  useAppearance,
  useAudio,
  useBattery,
  useClock,
  useCommand,
  useContext,
  useControl,
  useDisk,
  useEffect,
  useFile,
  useFrontApp,
  useHotkeyErrors,
  useHotkeys,
  useMemo,
  useNetwork,
  useRef,
  useScreen,
  useState,
  useSystemStats,
  useWindows,
  Widgets,
  type RuntimeMessage,
  type UINode,
} from "./index";
import * as coreRuntime from "./index";
import * as coreComponents from "./components";
import { NotchIsland, NotchTab, OffTab, TimerTab } from "../examples/themes/taskbar/components/NotchIsland";
import { jsx, jsxs, type Child } from "./jsx-runtime";
import { render } from "./reconciler";

afterEach(unmount);

const flush = () => Bun.sleep(0);
const inSurface = (children: Child) => jsx(Surface, { id: "test", children });
const click = (node: UINode) => handleMessage({ type: "event", handlerId: node.onClick });

describe("hooks", () => {
  test("a surface's onClickOutside reaches the host as a handler id and runs on dispatch", async () => {
    let dismissed = 0;
    const tree = renderTree(jsx(Surface, { id: "pop", onClickOutside: () => dismissed++, children: jsx(Text, { children: "x" }) }));
    const handlerId = tree.surfaces[0]!.surface!.onClickOutside!;
    expect(typeof handlerId).toBe("string");

    await handleMessage({ type: "event", handlerId });
    expect(dismissed).toBe(1);
  });

  test("state, effect cleanup, memo and ref survive re-renders", async () => {
    const log: string[] = [];
    let factoryRuns = 0;

    function Counter() {
      const [count, setCount] = useState(0);
      const [label, setLabel] = useState("a");
      const renders = useRef(0);
      renders.current++;
      const doubled = useMemo(() => {
        factoryRuns++;
        return count * 2;
      }, [count]);
      useEffect(() => {
        log.push(`effect ${count}`);
        return () => log.push(`cleanup ${count}`);
      }, [count]);
      return jsx(Button, {
        label: `${count}/${doubled}/${label}/${renders.current}`,
        onClick: () => {
          setCount((previous) => previous + 1);
          setCount((previous) => previous + 1);
          setLabel("b");
        },
      });
    }

    const tree = renderTree(inSurface(jsx(Counter, {})));
    expect(tree.surfaces[0]!.root!.label).toBe("0/0/a/1");

    await click(tree.surfaces[0]!.root!);
    await flush();

    expect(tree.commits).toHaveLength(2);
    expect(tree.surfaces[0]!.root!.label).toBe("2/4/b/2");
    expect(factoryRuns).toBe(2);
    expect(log).toEqual(["effect 0", "cleanup 0", "effect 2"]);

    unmount();
    expect(log.at(-1)).toBe("cleanup 2");
  });

  test("keyed children keep state when reordered and clean up when removed", async () => {
    const cleanups: string[] = [];

    function Item({ name }: { name: string }) {
      const initialName = useRef(name);
      useEffect(() => () => cleanups.push(name), []);
      return jsx(Text, { children: initialName.current });
    }

    function List() {
      const [names, setNames] = useState(["a", "b", "c"]);
      return jsxs(Box, {
        onClick: () => setNames(["c", "a"]),
        children: names.map((name) => jsx(Item, { name }, name)),
      });
    }

    const tree = renderTree(inSurface(jsx(List, {})));
    await click(tree.surfaces[0]!.root!);
    await flush();

    const children = tree.surfaces[0]!.root!.children!;
    expect(children.map((child) => [child.key, child.text])).toEqual([["c", "c"], ["a", "a"]]);
    expect(cleanups).toEqual(["b"]);
  });

  test("unkeyed siblings with a null key from the dev transform keep separate state", () => {
    function Label({ name }: { name: string }) {
      const [initialName] = useState(name);
      return jsx(Text, { children: initialName });
    }

    const siblings = ["a", "b"].map((name) => jsx(Label, { name }, null!));
    const tree = renderTree(inSurface(siblings));
    expect(tree.surfaces[0]!.root!.children!.map((child) => child.text)).toEqual(["a", "b"]);
  });

  test("useCommand reports the command output", async () => {
    function Status() {
      const { stdout, stderr, exitCode, loading } = useCommand("echo out; echo err >&2; exit 3");
      return jsx(Text, { children: loading ? "loading" : [stdout, stderr, exitCode] });
    }

    const tree = renderTree(inSurface(jsx(Status, {})));
    expect(tree.surfaces[0]!.root!.text).toBe("loading");
    while (tree.commits.length < 2) await Bun.sleep(5);
    expect(tree.surfaces[0]!.root!.text).toBe("out\nerr\n3");
  });
});

describe("events and control", () => {
  test("text children are flattened", () => {
    const tree = renderTree(inSurface(jsxs(Text, { size: 13, children: ["Hello ", 42, false, ["!"]] })));
    expect(tree.surfaces[0]!.root).toEqual({ type: "text", size: 13, text: "Hello 42!" });
  });

  test("onClick and onChange dispatch through stable handler ids", async () => {
    let clicks = 0;

    function Controls() {
      const [volume, setVolume] = useState(0.2);
      return jsxs(Row, {
        children: [
          jsx(Button, { children: "Go", onClick: () => clicks++ }),
          jsx(Slider, { value: volume, onChange: setVolume }),
        ],
      });
    }

    const tree = renderTree(inSurface(jsx(Controls, {})));
    const [button, slider] = tree.surfaces[0]!.root!.children!;
    expect(typeof button!.onClick).toBe("string");

    await click(button!);
    await handleMessage({ type: "event", handlerId: slider!.onChange, value: 0.8 });
    await flush();

    const [nextButton, nextSlider] = tree.surfaces[0]!.root!.children!;
    expect(clicks).toBe(1);
    expect(nextSlider!.value).toBe(0.8);
    expect(nextSlider!.onChange).toBe(slider!.onChange!);
    expect(nextButton!.onClick).toBe(button!.onClick!);
  });

  test("ctl reaches useControl and replies", async () => {
    const messages: RuntimeMessage[] = [];

    function Pill() {
      const [count, setCount] = useState(0);
      useControl("test", ([amount]) => {
        setCount(Number(amount));
        return `count=${amount}`;
      });
      return jsx(Text, { children: count });
    }

    render(inSurface(jsx(Pill, {})), (message) => messages.push(message));
    await handleMessage({ type: "ctl", surfaceId: "test", args: ["5"], requestId: "1" });
    await handleMessage({ type: "ctl", surfaceId: "missing", args: [], requestId: "2" });
    await flush();

    expect(messages.filter((message) => message.type === "ctlReply")).toEqual([
      { type: "ctlReply", requestId: "1", output: "count=5" },
      { type: "ctlReply", requestId: "2", output: "err no control handler for missing" },
    ]);
    expect(messages.findLast((message) => message.type === "commit")).toMatchObject({ type: "commit", surfaces: [{ root: { text: "5" } }] });
  });
});

describe("serialization", () => {
  test("NotchIsland renders as a regular Surface component with earRadius and ctl support", async () => {
    const messages: RuntimeMessage[] = [];
    render(
      jsxs(NotchIsland, {
        id: "island",
        defaultMode: "timer",
        children: [jsx(TimerTab, {}), jsx(OffTab, {})],
      }),
      (message) => messages.push(message),
    );
    await flush();

    const lastCommit = messages.findLast((m) => m.type === "commit") as Extract<RuntimeMessage, { type: "commit" }>;
    expect(lastCommit.surfaces).toHaveLength(1);
    const surface = lastCommit.surfaces[0]!;
    expect(surface.kind).toBe("surface");
    expect(surface.id).toBe("island");
    expect(surface.surface).toMatchObject({
      anchor: "notch",
      screen: "builtin",
      level: "above-menu",
      clickThrough: "auto",
      suppressMenuBar: true,
    });
    const pillNode = surface.root!.children![0]!;
    expect(pillNode.earRadius).toBe(6);

    await handleMessage({ type: "ctl", surfaceId: "island", args: ["panel"], requestId: "r1" });
    await flush();
    expect(messages.findLast((m) => m.type === "ctlReply")).toEqual({
      type: "ctlReply",
      requestId: "r1",
      output: "ok panel",
    });
    const panelCommit = messages.findLast((m) => m.type === "commit") as Extract<RuntimeMessage, { type: "commit" }>;
    expect(panelCommit.surfaces[0]!.root!.children![0]!.earRadius).toBe(10);

    const findByKey = (node: UINode | undefined, key: string): UINode | undefined => {
      if (!node) return undefined;
      if (node.key === key) return node;
      for (const child of node.children ?? []) {
        const hit = findByKey(child, key);
        if (hit) return hit;
      }
      return undefined;
    };
    const startBtn = findByKey(panelCommit.surfaces[0]!.root, "t-start");
    expect(startBtn?.onClick).toBeDefined();
    await handleMessage({ type: "event", handlerId: startBtn!.onClick });
    await flush();
    await flush();
    await handleMessage({ type: "ctl", surfaceId: "island", args: ["idle"], requestId: "r2" });
    await flush();
    const runningIdleCommit = messages.findLast((m) => m.type === "commit") as Extract<RuntimeMessage, { type: "commit" }>;
    expect(runningIdleCommit.surfaces[0]!.root!.children![0]!.width).toBe(179 + 59 * 2);
  });

  test("custom NotchTab runs hooks, renders inside the Surface, and handles clicks", async () => {
    function ClickTab() {
      const [clicks, setClicks] = useState(0);
      return jsx(NotchTab, {
        id: "clicks",
        icon: "star",
        panelHeight: 120,
        idle: jsx(Text, { children: `count:${clicks}` }),
        panel: jsx(Button, { label: "add", onClick: () => setClicks((c) => c + 1) }),
      });
    }

    const messages: RuntimeMessage[] = [];
    render(
      jsxs(NotchIsland, {
        id: "custom-island",
        defaultMode: "clicks",
        children: [jsx(ClickTab, {}), jsx(OffTab, {})],
      }),
      (message) => messages.push(message),
    );
    await flush();

    const findText = (node: UINode | undefined, match: string): boolean => {
      if (!node) return false;
      if (node.text === match) return true;
      return Boolean(node.children?.some((c) => findText(c, match)));
    };
    const findButton = (node: UINode | undefined, label: string): UINode | undefined => {
      if (!node) return undefined;
      if (node.type === "button" && node.label === label) return node;
      for (const child of node.children ?? []) {
        const hit = findButton(child, label);
        if (hit) return hit;
      }
      return undefined;
    };

    const initial = messages.findLast((m) => m.type === "commit") as Extract<RuntimeMessage, { type: "commit" }>;
    expect(findText(initial.surfaces[0]!.root, "count:0")).toBe(true);

    await handleMessage({ type: "ctl", surfaceId: "custom-island", args: ["panel"], requestId: "p1" });
    await flush();
    const expanded = messages.findLast((m) => m.type === "commit") as Extract<RuntimeMessage, { type: "commit" }>;
    const addBtn = findButton(expanded.surfaces[0]!.root, "add");
    expect(addBtn?.onClick).toBeDefined();

    await click(addBtn!);
    await handleMessage({ type: "ctl", surfaceId: "custom-island", args: ["idle"], requestId: "p2" });
    await flush();
    const after = messages.findLast((m) => m.type === "commit") as Extract<RuntimeMessage, { type: "commit" }>;
    expect(findText(after.surfaces[0]!.root, "count:1")).toBe(true);
  });

  test("createContext and useContext propagate nested values cleanly", () => {
    const ThemeCtx = createContext("dark");
    function ReadTheme() {
      return jsx(Text, { children: useContext(ThemeCtx) });
    }
    const tree = renderTree(
      inSurface(
        jsxs(Row, {
          children: [
            jsx(ReadTheme, {}),
            jsx(ThemeCtx.Provider, { value: "light", children: jsx(ReadTheme, {}) }),
            jsx(ReadTheme, {}),
          ],
        }),
      ),
    );
    expect(tree.surfaces[0]!.root!.children!.map((c) => c.text)).toEqual(["dark", "light", "dark"]);
  });

  test("useFile reads a file and updates on change", async () => {
    const dir = mkdtempSync(join(tmpdir(), "quickzsh-file-test-"));
    const file = join(dir, "state.txt");
    writeFileSync(file, "hello");
    try {
      function Reader() {
        const { content, exists } = useFile(file);
        return jsx(Text, { children: `${exists}:${content}` });
      }
      const tree = renderTree(inSurface(jsx(Reader, {})));
      expect(tree.surfaces[0]!.root!.text).toBe("true:hello");

      writeFileSync(file, "world");
      const deadline = Date.now() + 1000;
      while (tree.surfaces[0]!.root!.text !== "true:world" && Date.now() < deadline) {
        await Bun.sleep(15);
      }
      expect(tree.surfaces[0]!.root!.text).toBe("true:world");
    } finally {
      unmount();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("Surface serializes to the NodeTree.swift shape", () => {
    const spec = {
      anchor: "bottom-right",
      screen: "main",
      width: 200,
      height: 40,
      marginX: 8,
      marginY: 8,
      level: "floating",
      clickThrough: false,
      background: "notch",
      radius: 20,
    };
    const tree = renderTree(
      jsxs(Surface, { id: "pill", ...spec, children: [jsx(Text, { children: "a" }, 7), jsx(Box, {})] }),
    );
    expect(tree.surfaces).toStrictEqual([
      {
        kind: "surface",
        id: "pill",
        surface: spec,
        root: { type: "column", children: [{ type: "text", key: "7", text: "a" }, { type: "box" }] },
      },
    ]);
  });

  test("default stdout transport emits valid NDJSON without double-stringifying", () => {
    const writes: string[] = [];
    const originalWrite = process.stdout.write.bind(process.stdout);
    process.stdout.write = ((chunk: string | Uint8Array) => {
      writes.push(String(chunk));
      return true;
    }) as typeof process.stdout.write;
    try {
      render(jsx(Surface, { id: "pill", children: jsx(Text, { children: "hi" }) }));
    } finally {
      process.stdout.write = originalWrite;
    }
    expect(writes.every((line) => line.endsWith("\n"))).toBe(true);
    expect(writes.map((line) => JSON.parse(line))).toStrictEqual([
      { type: "menuBar", menuBarIcon: true, themes: [] },
      {
        type: "commit",
        surfaces: [{ kind: "surface", id: "pill", surface: {}, root: { type: "text", text: "hi" } }],
      },
    ]);
  });

  test("Surface auto-generates unique ids and lifts inline container props", () => {
    const tree = renderTree(
      jsxs(Box, {
        children: [
          jsx(Surface, { blur: "hud", padding: 10, gap: 6, children: jsx(Text, { children: "one" }) }),
          jsx(Surface, { x: 40, y: "25%", draggable: true, children: jsx(Text, { children: "two" }) }),
        ],
      }),
    );
    expect(tree.surfaces).toStrictEqual([
      {
        kind: "surface",
        id: "surface",
        surface: { blur: "hud" },
        root: { type: "column", padding: 10, gap: 6, children: [{ type: "text", text: "one" }] },
      },
      {
        kind: "surface",
        id: "surface-2",
        surface: { x: 40, y: "25%", draggable: true },
        root: { type: "text", text: "two" },
      },
    ]);
  });

  test("Overlay and vector primitives serialize cleanly with x/y positioning", () => {
    const tree = renderTree(
      jsxs(Overlay, {
        children: [
          jsx(Circle, { x: 100, y: 80, size: 48, stroke: "#34d399", strokeWidth: 4, progress: 0.75 }),
          jsx(Path, { d: "M 0 0 L 20 20", stroke: "#fff", strokeWidth: 2 }),
          jsx(Line, { x1: 0, y1: 10, x2: 100, y2: 10, stroke: "#fff" }),
        ],
      }),
    );
    expect(tree.surfaces).toStrictEqual([
      {
        kind: "surface",
        id: "surface",
        surface: { fullscreen: true, clickThrough: true, level: "overlay", background: "clear", radius: 0 },
        root: {
          type: "column",
          children: [
            { type: "circle", x: 100, y: 80, size: 48, stroke: "#34d399", strokeWidth: 4, progress: 0.75 },
            { type: "path", d: "M 0 0 L 20 20", stroke: "#fff", strokeWidth: 2 },
            { type: "line", x1: 0, y1: 10, x2: 100, y2: 10, stroke: "#fff" },
          ],
        },
      },
    ]);
  });

  test("Overlay with a single positioned child wraps it in a box so x/y applies", () => {
    const tree = renderTree(jsx(Overlay, { children: jsx(Circle, { x: 200, y: 150, size: 40, fill: "#f00" }) }));
    expect(tree.surfaces[0]!.root).toStrictEqual({
      type: "box",
      children: [{ type: "circle", x: 200, y: 150, size: 40, fill: "#f00" }],
    });
  });

  test("Widgets scopes auto-generated surface ids by widget filename", () => {
    setWidgets([
      { name: "clock", Component: () => jsx(Surface, { children: jsx(Text, { children: "12:00" }) }) },
      { name: "cpu", Component: () => jsx(Surface, { children: jsx(Text, { children: "5%" }) }) },
    ]);
    try {
      const tree = renderTree(jsx(Widgets, {}));
      expect(tree.surfaces.map((s) => s.id)).toEqual(["clock", "cpu"]);
    } finally {
      setWidgets([]);
    }
  });

  test("system hooks subscribe lazily and re-render on host system messages", async () => {
    const messages: RuntimeMessage[] = [];
    function Hud() {
      const app = useFrontApp();
      const batt = useBattery();
      const stats = useSystemStats();
      const screen = useScreen();
      const disk = useDisk();
      const net = useNetwork();
      const audio = useAudio();
      const appearance = useAppearance();
      return jsx(Surface, {
        id: "hud",
        children: jsx(Text, {
          children: `${app.name}|${batt.percent}|${stats.cpu}|${screen.notchWidth}|${disk.freeGB}|${net.interfaceType}|${audio.volume}|${appearance.dark}`,
        }),
      });
    }

    render(jsx(Hud, {}), (message) => messages.push(message));
    expect(messages.find((m) => m.type === "subscribe")).toEqual({
      type: "subscribe",
      topics: ["appearance", "audio", "battery", "disk", "frontApp", "network", "screen", "system"],
    });

    await handleMessage({ type: "system", topic: "frontApp", data: { frontApp: { name: "Ghostty", bundleId: "com.mitchellh.ghostty" } } });
    await handleMessage({ type: "system", topic: "battery", data: { battery: { percent: 84, charging: true, pluggedIn: true, lowPowerMode: false, hasBattery: true } } });
    await handleMessage({ type: "system", topic: "system", data: { system: { cpu: 23, memoryUsedGB: 9.2, memoryTotalGB: 16, memoryPercent: 58 } } });
    await handleMessage({
      type: "system",
      topic: "screen",
      data: {
        screen: {
          width: 1512,
          height: 982,
          visibleWidth: 1512,
          visibleHeight: 944,
          scale: 2,
          hasNotch: true,
          notchWidth: 186,
          notchHeight: 38,
          notchCenterX: 756,
          menuBarHeight: 38,
          displays: [],
        },
      },
    });
    await handleMessage({ type: "system", topic: "disk", data: { disk: { path: "/", totalGB: 500, usedGB: 320, freeGB: 180, usedPercent: 64 } } });
    await handleMessage({ type: "system", topic: "network", data: { network: { connected: true, interfaceType: "wifi", interfaceName: "en0", ip: "192.168.1.42", isExpensive: false, isConstrained: false } } });
    await handleMessage({ type: "system", topic: "audio", data: { audio: { volume: 65, muted: false, deviceName: "MacBook Pro Speakers" } } });
    await handleMessage({ type: "system", topic: "appearance", data: { appearance: { dark: false, accentColor: "#34d399" } } });
    await flush();

    const lastCommit = messages.findLast((m) => m.type === "commit");
    expect(lastCommit).toMatchObject({
      type: "commit",
      surfaces: [{ id: "hud", root: { text: "Ghostty|84|23|186|180|wifi|65|false" } }],
    });
  });

  test("onRightClick and onScroll dispatch through handler ids", async () => {
    let rightClicks = 0;
    let scrollDelta = 0;
    const tree = renderTree(
      inSurface(
        jsx(Box, {
          onRightClick: () => rightClicks++,
          onScroll: (delta) => {
            scrollDelta += delta;
          },
        }),
      ),
    );
    const root = tree.surfaces[0]!.root!;
    await handleMessage({ type: "event", handlerId: root.onRightClick });
    await handleMessage({ type: "event", handlerId: root.onScroll, value: -12.5 });
    expect(rightClicks).toBe(1);
    expect(scrollDelta).toBe(-12.5);
  });

  test("adjacent text/number children coalesce and skip whitespace between elements", () => {
    const tree = renderTree(
      jsx(Pill, {
        at: "top-right",
        children: ["CPU ", 23, "%", " ", jsx(Icon, { name: "bolt.fill" }), " ", "OK"],
      }),
    );
    const surface = tree.surfaces[0]!;
    expect(surface.surface).toMatchObject({ anchor: "top-right", blur: "hud", shadow: true });
    expect(surface.surface).not.toHaveProperty("draggable");
    expect(surface.root!.type).toBe("row");
    expect(surface.root!.children!.map((c) => (c.type === "text" ? c.text : c.type))).toEqual(["CPU 23%", "icon", "OK"]);
  });

  test("Kit primitives (Card, Ring, Bar, Badge) and shorthand props serialize cleanly", () => {
    const tree = renderTree(
      jsxs(Card, {
        at: [40, "20%"],
        title: "Battery",
        children: [
          jsx(Ring, { value: 0.5, label: "50%" }),
          jsx(Bar, { value: 0.5, width: 100, height: 6 }),
          jsx(Badge, { icon: "bolt.fill", children: "Charging" }),
          jsx(Box, { p: 8, bg: "#111", r: 6, w: 50, h: 20 }),
        ],
      }),
    );
    const surface = tree.surfaces[0]!;
    expect(surface.surface).toMatchObject({ x: 40, y: "20%", blur: "hud", shadow: true, borderWidth: 0.75 });
    expect(surface.root!.type).toBe("column");
    expect(surface.root!.children).toHaveLength(5);
    expect(surface.root!.children![4]).toMatchObject({ type: "box", padding: 8, background: "#111", radius: 6, width: 50, height: 20 });
  });

  test("CSS stylesheet overrides Pill defaults, inherits text color, and supports vars/rgba/descendants", () => {
    setStylesheet(`
      :root { --accent: #38bdf8; }
      #clock {
        padding: 12px 24px;
        background: #111;
        border: 1px solid rgba(255, 255, 255, 0.25);
        border-radius: 24px;
        color: var(--accent, rgba(0, 0, 0, 0.5));
        backdrop-filter: none;
      }
      #clock text { font-size: 16px; }
    `);
    try {
      const tree = renderTree(jsx(Pill, { id: "clock", children: "12:34" }));
      const surface = tree.surfaces[0]!;
      expect(surface.surface).toMatchObject({
        background: "#111",
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.25)".replace(/,/g, ", "),
        radius: 24,
        shadow: false,
      });
      expect(surface.surface!.blur).toBeUndefined();
      expect(surface.root).toMatchObject({
        type: "row",
        paddingY: 12,
        paddingX: 24,
        children: [{ type: "text", text: "12:34", color: "#38bdf8", size: 16 }],
      });
    } finally {
      setStylesheet("");
    }
  });

  test("Fluent builder is immutable, supports chaining, and inherits color into text", () => {
    const base = text("hi");
    const red = base.color("#f00").bold();
    const blue = base.color("#00f").size(18);
    expect(red.props.color).toBe("#f00");
    expect(blue.props.color).toBe("#00f");
    expect(blue.props.weight).toBeUndefined();

    const tree = renderTree(
      pill(icon("bolt.fill").color("#34d399"), ring(0.8).size(20).id("bat"), "80%")
        .at(["50%", "10%"])
        .color("#e2e8f0"),
    );
    const surface = tree.surfaces[0]!;
    expect(surface.surface).toMatchObject({ x: "50%", y: "10%" });
    const children = surface.root!.children!;
    expect(children[0]).toMatchObject({ type: "icon", name: "bolt.fill", color: "#34d399" });
    expect(children[1]).toMatchObject({ type: "circle", id: "bat", size: 20, progress: 0.8 });
    expect(children[2]).toMatchObject({ type: "text", text: "80%", color: "#e2e8f0" });
  });

  test("One throwing drop-in widget shows its error on screen and does not break healthy widgets", () => {
    const messages: RuntimeMessage[] = [];
    setWidgets([
      {
        name: "broken",
        Component: () => {
          throw new Error("boom");
        },
      },
      { name: "ok", Component: () => pill("alive") },
    ]);
    try {
      render(jsx(Widgets, {}), (msg) => messages.push(msg));
      forceCommit();
      expect(messages.filter((m) => m.type === "log")).toHaveLength(1);
      const lastCommit = messages.findLast((m) => m.type === "commit");
      expect(lastCommit).toMatchObject({ type: "commit", surfaces: [{ id: "broken-problem" }, { id: "ok" }] });
      expect(JSON.stringify(lastCommit)).toContain("boom");
    } finally {
      setWidgets([]);
    }
  });

  test("a widget without a window is framed in a pill, styled by its filename, and keeps its state", async () => {
    setStylesheet("#counter { color: #ff0000; }");
    let increment = () => {};
    let mounts = 0;
    setWidgets([
      {
        name: "counter",
        Component: () => {
          const [count, setCount] = useState(0);
          increment = () => setCount((previous) => previous + 1);
          useEffect(() => {
            mounts++;
          }, []);
          return ["count ", jsx(Icon, { name: "star" }), count];
        },
      },
      { name: "hidden", Component: () => null },
    ]);
    try {
      const tree = renderTree(jsx(Widgets, {}));
      increment();
      await Promise.resolve();
      expect(tree.surfaces).toMatchObject([
        {
          id: "counter",
          surface: { blur: "hud" },
          root: {
            type: "row",
            children: [{ text: "count", color: "#ff0000" }, { type: "icon" }, { text: "1", color: "#ff0000" }],
          },
        },
      ]);
      expect(mounts).toBe(1);
    } finally {
      setWidgets([]);
      setStylesheet("");
    }
  });

  test("a load problem is shown next to the last working version of the widget", () => {
    setWidgets([{ name: "bar", Component: () => pill("still here"), problem: "Line 3: Unexpected ;" }]);
    try {
      const { surfaces } = renderTree(jsx(Widgets, {}));
      expect(surfaces.map((s) => s.id)).toEqual(["bar", "bar-problem"]);
      expect(JSON.stringify(surfaces[1])).toContain("Line 3: Unexpected ;");
    } finally {
      setWidgets([]);
    }
  });

  test("unknown elements and misspelled positions say what to use instead", () => {
    expect(() => renderTree(jsx("div", {}))).toThrow("<div> isn't a quickzsh component");
    expect(() => renderTree(jsx(Pill, { at: "top-rigth" }))).toThrow(`"top-rigth" isn't a position`);
  });

  test("Round 2 CSS & Kit edge cases: specificity, gradient/opacity, Bar/Badge shorthands, and pill.px()", () => {
    setStylesheet(`
      surface { border-radius: 8px; background: linear-gradient(to right, #111, #222); }
      pill { border-radius: 20px; background: #333; anchor: bottom-left; }
      #clock { opacity: 0.9; }
      #clock .badge { background: #ef4444; }
    `);
    try {
      const pTree = renderTree(pill("hi").id("clock").px(20).gradient(["#111", "#222"], "horizontal").opacity(0.85));
      expect(pTree.surfaces[0]!.surface).toMatchObject({ radius: 20, anchor: "bottom-left", background: "#333" });
      expect(pTree.surfaces[0]!.root).toMatchObject({
        type: "row",
        paddingX: 20,
        paddingY: 7,
        gradient: ["#111", "#222"],
        gradientDirection: "horizontal",
        opacity: 0.85,
      });

      const nested = renderTree(
        jsx(Pill, {
          id: "clock",
          children: [
            jsx(Badge, { p: 6, children: "Live" }),
            jsx(Bar, { value: 0.5, w: 200, h: 8, bg: "#222", r: 2 }),
          ],
        }),
      );
      const [badgeNode, barNode] = nested.surfaces[0]!.root!.children!;
      expect(badgeNode).toMatchObject({ type: "row", padding: 6, background: "#ef4444" });
      expect(barNode).toMatchObject({ type: "box", width: 200, height: 8, background: "#222", radius: 2 });
    } finally {
      setStylesheet("");
    }
  });

  test("Animations: CSS :hover/:active, custom spring, enter/exit, delay, and ambient animate loops", () => {
    setStylesheet(`
      .chip { background: #ffffff14; spring: bouncy; enter: pop; exit: fade; delay: 50ms; }
      .chip:hover { transform: scale(1.08) translateY(-2px); background: #ffffff28; }
      .chip:active { transform: scale(0.94); }
      .dot { animate: pulse; animate-duration: 1.5s; }
    `);
    try {
      const tree = renderTree(
        pill(
          box().cls("chip"),
          box().cls("dot"),
          box().spring({ duration: 0.4, bounce: 0.35 }).enter({ opacity: 0, y: 10 }).exit("zoom").hover({ scale: 1.1, bg: "#34d399" }).press({ scale: 0.9 }).animate("spin", 2).delay(0.1),
        )
          .enter("pop")
          .exit("fade")
          .spring("bouncy"),
      );
      const surface = tree.surfaces[0]!;
      expect(surface.surface).toMatchObject({ enter: "pop", exit: "fade", spring: "bouncy" });
      const [chip, dot, custom] = surface.root!.children!;
      expect(chip).toMatchObject({
        type: "box",
        background: "#ffffff14",
        spring: "bouncy",
        enter: "pop",
        exit: "fade",
        delay: 0.05,
        hover: { scale: 1.08, offsetY: -2, background: "#ffffff28" },
        press: { scale: 0.94 },
      });
      expect(dot).toMatchObject({ type: "box", animate: "pulse", animateDuration: 1.5 });
      expect(custom).toMatchObject({
        type: "box",
        spring: { duration: 0.4, bounce: 0.35 },
        enter: { opacity: 0, offsetY: 10 },
        exit: "zoom",
        hover: { scale: 1.1, background: "#34d399" },
        press: { scale: 0.9 },
        animate: "spin",
        animateDuration: 2,
        delay: 0.1,
      });
    } finally {
      setStylesheet("");
    }
  });

  test("incremental patch mode emits minimal node diffs, deletions, replacements, and surface removals", async () => {
    const prevEnv = process.env.QUICKZSH_PATCH;
    process.env.QUICKZSH_PATCH = "1";
    const messages: RuntimeMessage[] = [];
    let setVal!: (v: string) => void;
    let setColor!: (c: string | undefined) => void;
    let setItems!: (xs: string[]) => void;
    let setShowExtra!: (b: boolean) => void;

    function App() {
      const [val, _setVal] = useState("10%");
      const [color, _setColor] = useState<string | undefined>("#fff");
      const [items, _setItems] = useState(["a", "b"]);
      const [showExtra, _setShowExtra] = useState(false);
      setVal = _setVal;
      setColor = _setColor;
      setItems = _setItems;
      setShowExtra = _setShowExtra;
      return jsxs(Box, {
        children: [
          jsx(Surface, { id: "static", children: jsx(Text, { children: "fixed" }) }),
          jsx(Surface, {
            id: "bar",
            children: jsxs(Row, {
              children: [
                jsx(Text, { color, children: val }),
                jsx(Row, { children: items.map((x) => jsx(Text, { children: x }, x)) }),
              ],
            }),
          }),
          showExtra ? jsx(Surface, { id: "extra", children: jsx(Text, { children: "pop" }) }) : null,
        ],
      });
    }

    try {
      render(jsx(App, {}), (message) => {
        if (message.type !== "menuBar") messages.push(message);
      });
      expect(messages).toHaveLength(1);
      expect(messages[0]!.type).toBe("commit");

      setVal("20%");
      await flush();
      expect(messages).toHaveLength(2);
      expect(messages[1]).toEqual({
        type: "patch",
        order: ["static", "bar"],
        patches: [{ id: "bar", ops: [{ path: [0], set: { text: "20%" } }] }],
      });

      setColor(undefined);
      await flush();
      expect(messages[2]).toEqual({
        type: "patch",
        order: ["static", "bar"],
        patches: [{ id: "bar", ops: [{ path: [0], del: ["color"] }] }],
      });

      setItems(["a", "b", "c"]);
      await flush();
      expect(messages[3]).toEqual({
        type: "patch",
        order: ["static", "bar"],
        patches: [
          {
            id: "bar",
            ops: [
              {
                path: [1],
                replace: {
                  type: "row",
                  children: [
                    { type: "text", key: "a", text: "a" },
                    { type: "text", key: "b", text: "b" },
                    { type: "text", key: "c", text: "c" },
                  ],
                },
              },
            ],
          },
        ],
      });

      setShowExtra(true);
      await flush();
      expect(messages[4]).toEqual({
        type: "patch",
        order: ["static", "bar", "extra"],
        replace: [{ kind: "surface", id: "extra", surface: {}, root: { type: "text", text: "pop" } }],
      });

      setShowExtra(false);
      await flush();
      expect(messages[5]).toEqual({
        type: "patch",
        order: ["static", "bar"],
        remove: ["extra"],
      });
    } finally {
      if (prevEnv === undefined) delete process.env.QUICKZSH_PATCH;
      else process.env.QUICKZSH_PATCH = prevEnv;
    }
  });

  test("CSS cascade clears shorthand padding and gradient when overridden by higher specificity", () => {
    setStylesheet(`
      .item { padding: 10px 20px; background: linear-gradient(to right, #111, #222); }
      #special.item { padding: 6px; background: #333; }
    `);
    try {
      const tree = renderTree(inSurface(jsx(Box, { id: "special", className: "item" })));
      expect(tree.surfaces[0]!.root).toEqual({ type: "box", id: "special", padding: 6, background: "#333" });
    } finally {
      setStylesheet("");
    }
  });

  test("with CSS, an unchanged component is reused until an ancestor's class changes", async () => {
    setStylesheet(".calm .label { color: #00ff00; } .alert .label { color: #ff0000; }");
    let labelRenders = 0;
    let update!: (next: { tick: number; mood: string }) => void;

    function Label() {
      labelRenders++;
      return jsx(Text, { className: "label", children: "hi" });
    }

    function Panel() {
      const [state, setState] = useState({ tick: 0, mood: "calm" });
      update = setState;
      return jsxs(Column, { className: state.mood, children: [jsx(Text, { children: `${state.tick}` }), jsx(Label, {})] });
    }

    const tree = renderTree(inSurface(jsx(Panel, {})));
    const labelColor = () => tree.surfaces[0]!.root!.children![1]!.color;
    const calmColor = labelColor();
    expect(labelRenders).toBe(1);

    update({ tick: 1, mood: "calm" });
    await flush();
    expect(tree.surfaces[0]!.root!.children![0]!.text).toBe("1");
    expect(labelRenders).toBe(1);
    expect(labelColor()).toBe(calmColor);

    update({ tick: 1, mood: "alert" });
    await flush();
    expect(labelRenders).toBe(2);
    expect(labelColor()).not.toBe(calmColor);
  });

  test("a minute clock re-renders only when the minute changes", async () => {
    setSystemTime(new Date("2026-01-01T10:00:58Z"));
    let renders = 0;

    function Clock() {
      renders++;
      return jsx(Text, { children: String(useClock(60_000).now.getUTCMinutes()) });
    }

    try {
      const tree = renderTree(inSurface(jsx(Clock, {})));
      await Bun.sleep(1100);
      expect(renders).toBe(1);
      setSystemTime(new Date("2026-01-01T10:01:00Z"));
      await Bun.sleep(1100);
      expect(renders).toBe(2);
      expect(tree.surfaces[0]!.root!.text).toBe("1");
    } finally {
      setSystemTime();
    }
  });

  test("dirty-subtree bailout isolates sibling surfaces, preserves handlers, and propagates context", async () => {
    const ThemeCtx = createContext("dark");
    let notchRenders = 0;
    let notchEffects = 0;
    let notchClicks = 0;
    let barRenders = 0;
    let consumerRenders = 0;
    let setTick!: (v: number) => void;
    let setTheme!: (v: string) => void;

    function NotchSurface() {
      notchRenders++;
      useEffect(() => {
        notchEffects++;
      });
      return jsx(Surface, {
        id: "notch",
        children: jsx(Button, { label: "tap", onClick: () => notchClicks++ }),
      });
    }

    function BarSurface() {
      barRenders++;
      const [tick, _setTick] = useState(0);
      setTick = _setTick;
      return jsx(Surface, { id: "bar", children: jsx(Text, { children: `tick:${tick}` }) });
    }

    function ThemeConsumer() {
      consumerRenders++;
      const theme = useContext(ThemeCtx);
      return jsx(Text, { children: theme });
    }

    function CleanMiddle() {
      return jsx(ThemeConsumer, {});
    }

    function ThemedSurface() {
      const [theme, _setTheme] = useState("dark");
      setTheme = _setTheme;
      return jsx(Surface, {
        id: "themed",
        children: jsx(ThemeCtx.Provider, { value: theme, children: jsx(CleanMiddle, {}) }),
      });
    }

    function ShellRoot() {
      return jsxs(Box, {
        children: [jsx(NotchSurface, {}), jsx(BarSurface, {}), jsx(ThemedSurface, {})],
      });
    }

    const tree = renderTree(jsx(ShellRoot, {}));
    expect(notchRenders).toBe(1);
    expect(notchEffects).toBe(1);
    expect(barRenders).toBe(1);
    expect(consumerRenders).toBe(1);

    setTick(1);
    await flush();
    expect(barRenders).toBe(2);
    expect(notchRenders).toBe(1);
    expect(notchEffects).toBe(1);
    expect(consumerRenders).toBe(1);
    expect(tree.surfaces.find((s) => s.id === "bar")!.root!.text).toBe("tick:1");

    const notchBtn = tree.surfaces.find((s) => s.id === "notch")!.root!;
    await click(notchBtn);
    expect(notchClicks).toBe(1);

    setTheme("light");
    await flush();
    expect(consumerRenders).toBe(2);
    expect(notchRenders).toBe(1);
    expect(barRenders).toBe(2);
    expect(tree.surfaces.find((s) => s.id === "themed")!.root!.text).toBe("light");
  });

  test("system topic deep-equality dedupes identical snapshots and patch mode handles >16 ops", async () => {
    const prevEnv = process.env.QUICKZSH_PATCH;
    process.env.QUICKZSH_PATCH = "1";
    const messages: RuntimeMessage[] = [];
    let appRenders = 0;
    let setExpanded!: (v: boolean) => void;

    function MultiNodeApp() {
      appRenders++;
      const stats = useSystemStats();
      const [expanded, _setExpanded] = useState(false);
      setExpanded = _setExpanded;
      const items = Array.from({ length: 24 }, (_, i) =>
        jsx(Box, { key: `n-${i}`, width: expanded ? 20 + i : 10 + i, opacity: expanded ? 1 : 0 }, `n-${i}`),
      );
      return jsx(Surface, {
        id: "multi",
        children: jsxs(Row, { children: [jsx(Text, { children: `${stats.cpu}` }), ...items] }),
      });
    }

    try {
      render(jsx(MultiNodeApp, {}), (msg) => messages.push(msg));
      expect(appRenders).toBe(1);

      await handleMessage({ type: "system", topic: "system", data: { system: { cpu: 12, memoryUsedGB: 4, memoryTotalGB: 16, memoryPercent: 25 } } });
      await flush();
      expect(appRenders).toBe(2);

      await handleMessage({ type: "system", topic: "system", data: { system: { cpu: 12, memoryUsedGB: 4, memoryTotalGB: 16, memoryPercent: 25 } } });
      await flush();
      expect(appRenders).toBe(2);

      messages.length = 0;
      setExpanded(true);
      await flush();
      const patchMsg = messages.find((m) => m.type === "patch") as Extract<RuntimeMessage, { type: "patch" }>;
      expect(patchMsg).toBeDefined();
      expect(patchMsg.replace).toBeUndefined();
      expect(patchMsg.patches?.[0]?.ops).toHaveLength(24);
    } finally {
      if (prevEnv === undefined) delete process.env.QUICKZSH_PATCH;
      else process.env.QUICKZSH_PATCH = prevEnv;
    }
  });

  test("Segmented primitive serializes icons and switches NotchIsland modes via onChange", async () => {
    const segTree = renderTree(
      inSurface(
        jsx(Segmented, {
          icons: ["music.note", "cloud.sun.fill", "timer"],
          value: 1,
          background: "#ffffff17",
          fillColor: "primary",
          onChange: () => {},
        }),
      ),
    );
    const segNode = segTree.surfaces[0]!.root!;
    expect(segNode.type).toBe("segmented");
    expect(segNode.icons).toEqual(["music.note", "cloud.sun.fill", "timer"]);
    expect(segNode.value).toBe(1);
    expect(segNode.onChange).toBeDefined();

    const tree = renderTree(
      jsxs(NotchIsland, {
        id: "island-seg",
        defaultMode: "music",
        children: [jsx(TimerTab, {}), jsx(OffTab, {})],
      }),
    );
    await flush();
    const findSegmented = (n: UINode | undefined): UINode | undefined => {
      if (!n) return undefined;
      if (n.type === "segmented") return n;
      for (const c of n.children ?? []) {
        const hit = findSegmented(c);
        if (hit) return hit;
      }
      return undefined;
    };
    const switcher = findSegmented(tree.surfaces[0]!.root);
    expect(switcher).toBeDefined();
    expect(switcher!.icons).toEqual(["timer", "eye.slash.fill"]);
    expect(switcher!.value).toBe(0);
    await handleMessage({ type: "event", surfaceId: "island-seg", handlerId: switcher!.onChange!, value: 1 });
    await flush();
    const updated = findSegmented(tree.surfaces[0]!.root);
    expect(updated!.value).toBe(1);
  });

  test("core runtime stays decoupled from NotchIsland and serializes generic cursor prop", () => {
    expect("NotchIsland" in coreRuntime).toBe(false);
    expect("NotchIsland" in coreComponents).toBe(false);

    const tree = renderTree(
      inSurface(
        jsx(Box, {
          cursor: "default",
          earRadius: 10,
          children: jsx(Button, { icon: "play.fill", onClick: () => {} }),
        }),
      ),
    );
    const root = tree.surfaces[0]!.root!;
    expect(root.cursor).toBe("default");
    expect(root.earRadius).toBe(10);
  });

  test("Surface serializes showInFullscreen and popover/normal/desktop levels", () => {
    try {
      setStylesheet(`
        #css-bar { level: normal; show-in-fullscreen: false; }
      `);
      const tree = renderTree(
        jsxs(Shell, {
          children: [
            jsx(Surface, { id: "bar", level: "floating", showInFullscreen: false, children: jsx(Text, { children: "ok" }) }),
            jsx(Surface, { id: "pop", level: "popover", children: jsx(Text, { children: "pop" }) }),
            jsx(Surface, { id: "css-bar", children: jsx(Text, { children: "css" }) }),
          ],
        }),
      );
      expect(tree.surfaces[0]!.surface).toMatchObject({ level: "floating", showInFullscreen: false });
      expect(tree.surfaces[1]!.surface).toMatchObject({ level: "popover" });
      expect(tree.surfaces[2]!.surface).toMatchObject({ level: "normal", showInFullscreen: false });
    } finally {
      setStylesheet("");
    }
  });

  test("TextInput serializes props and dispatches text events without breaking numeric events", async () => {
    const events: Array<[string, unknown]> = [];
    function Form() {
      const [query, setQuery] = useState("hello");
      const [sliderVal, setSliderVal] = useState(0.5);
      return jsx(Surface, {
        id: "form",
        children: jsxs(Column, {
          color: "#eeeeee",
          font: "Menlo",
          children: [
            jsx(TextInput, {
              value: query,
              placeholder: "Search…",
              placeholderColor: "#777777",
              multiline: true,
              autoFocus: true,
              size: 14,
              weight: "medium",
              monospace: true,
              onChange: (next) => {
                events.push(["change", next]);
                setQuery(next);
              },
              onSubmit: (next) => events.push(["submit", next]),
              onEscape: () => events.push(["escape", undefined]),
              onFocus: () => events.push(["focus", undefined]),
              onBlur: () => events.push(["blur", undefined]),
            }),
            jsx(Slider, {
              value: sliderVal,
              onChange: (next) => {
                events.push(["slider", next]);
                setSliderVal(next);
              },
            }),
          ],
        }),
      });
    }

    const tree = renderTree(jsx(Form, {}));
    const [inputNode, sliderNode] = tree.surfaces[0]!.root!.children!;
    expect(inputNode).toMatchObject({
      type: "text-input",
      value: "hello",
      placeholder: "Search…",
      placeholderColor: "#777777",
      multiline: true,
      autoFocus: true,
      color: "#eeeeee",
      font: "Menlo",
      size: 14,
      weight: "medium",
      monospace: true,
    });
    expect(typeof inputNode!.onChange).toBe("string");
    expect(typeof inputNode!.onSubmit).toBe("string");
    expect(typeof inputNode!.onEscape).toBe("string");
    expect(typeof inputNode!.onFocus).toBe("string");
    expect(typeof inputNode!.onBlur).toBe("string");

    await handleMessage({ type: "event", surfaceId: "form", handlerId: inputNode!.onFocus });
    await handleMessage({ type: "event", surfaceId: "form", handlerId: inputNode!.onChange, text: "hello world" });
    await handleMessage({ type: "event", surfaceId: "form", handlerId: inputNode!.onChange, text: "" });
    await handleMessage({ type: "event", surfaceId: "form", handlerId: inputNode!.onSubmit, text: "final" });
    await handleMessage({ type: "event", surfaceId: "form", handlerId: inputNode!.onBlur });
    await handleMessage({ type: "event", surfaceId: "form", handlerId: inputNode!.onEscape });
    await handleMessage({ type: "event", surfaceId: "form", handlerId: sliderNode!.onChange, value: 0.75 });
    await flush();

    expect(events).toEqual([
      ["focus", undefined],
      ["change", "hello world"],
      ["change", ""],
      ["submit", "final"],
      ["blur", undefined],
      ["escape", undefined],
      ["slider", 0.75],
    ]);

    const built = renderTree(surface(textInput("abc")).id("built"));
    expect(built.surfaces[0]!.root).toMatchObject({ type: "text-input", value: "abc" });
  });

  test("experimental.useSpaces subscribes lazily to spaces without re-rendering useScreen consumers", async () => {
    expect("useSpaces" in coreRuntime).toBe(false);
    expect(coreRuntime.experimental.useSpaces).toBe(experimental.useSpaces);

    const messages: RuntimeMessage[] = [];
    let screenRenders = 0;

    function ScreenOnly() {
      screenRenders++;
      const screen = useScreen();
      return jsx(Surface, { id: "layout", children: jsx(Text, { children: `${screen.width}` }) });
    }
    function SpaceBar() {
      const spaces = experimental.useSpaces();
      const summary = spaces
        .map((s) => `${s.displayId}:${s.spaceId ?? "null"}:${s.desktopNumber ?? "null"}/${s.desktopCount}:${s.isFullscreen}`)
        .join("|");
      return jsx(Surface, { id: "spaces", children: jsx(Text, { children: summary }) });
    }

    render(jsxs(Box, { children: [jsx(ScreenOnly, {}), jsx(SpaceBar, {})] }), (m) => messages.push(m));
    expect(messages.find((m) => m.type === "subscribe")).toEqual({
      type: "subscribe",
      topics: ["screen", "spaces"],
    });
    expect(screenRenders).toBe(1);

    await handleMessage({
      type: "system",
      topic: "spaces",
      data: {
        spaces: [
          { displayId: 1, spaceId: 3, desktopNumber: 2, desktopCount: 4, isFullscreen: false },
          { displayId: 2, spaceId: null, desktopNumber: null, desktopCount: 0, isFullscreen: false },
        ],
      },
    });
    await flush();

    expect(screenRenders).toBe(1);
    const commit = messages.findLast((m) => m.type === "commit") as Extract<RuntimeMessage, { type: "commit" }>;
    expect(commit.surfaces.find((s) => s.id === "spaces")!.root!.text).toBe("1:3:2/4:false|2:null:null/0:false");
  });

  test("numeric Surface screen, placeWindow displayId, and WindowSnapshot metadata serialize cleanly", async () => {
    const messages: RuntimeMessage[] = [];
    setStylesheet("#css-mon { screen: 4242; }");
    try {
      function App() {
        const windows = useWindows();
        const first = windows.apps[0]?.windows[0];
        return jsxs(Box, {
          children: [
            jsx(Surface, {
              id: "mon-a",
              screen: 69733248,
              children: jsx(Text, {
                children: first
                  ? `${first.id}:${first.cgWindowId}:${first.displayId}:${first.bounds?.join(",")}`
                  : "none",
              }),
            }),
            surface(text("b")).id("mon-b").screen(99),
            jsx(Surface, { id: "css-mon", children: jsx(Text, { children: "c" }) }),
          ],
        });
      }

      render(jsx(App, {}), (m) => messages.push(m));
      const initial = messages.findLast((m) => m.type === "commit") as Extract<RuntimeMessage, { type: "commit" }>;
      expect(initial.surfaces[0]!.surface!.screen).toBe(69733248);
      expect(initial.surfaces[1]!.surface!.screen).toBe(99);
      expect(initial.surfaces[2]!.surface!.screen).toBe(4242);

      await handleMessage({
        type: "system",
        topic: "windows",
        data: {
          windows: {
            trusted: true,
            apps: [
              {
                pid: 123,
                name: "Safari",
                path: "/Applications/Safari.app",
                active: true,
                hidden: false,
                windows: [
                  {
                    id: 7,
                    cgWindowId: 4091,
                    title: "Docs",
                    focused: true,
                    minimized: false,
                    fullscreen: false,
                    bounds: [100, 50, 1200, 800],
                    displayId: 69733248,
                  },
                ],
              },
            ],
          },
        },
      });
      await flush();

      const updated = messages.findLast((m) => m.type === "commit") as Extract<RuntimeMessage, { type: "commit" }>;
      expect(updated.surfaces[0]!.root!.text).toBe("7:4091:69733248:100,50,1200,800");

      placeWindow(7, [0, 0, 0.5, 1]);
      placeWindow(7, [0.5, 0, 0.5, 1], 69733248);
      const windowMsgs = messages.filter((m) => m.type === "window");
      expect(windowMsgs).toEqual([
        { type: "window", action: "place", windowId: 7, frame: [0, 0, 0.5, 1] },
        { type: "window", action: "place", windowId: 7, frame: [0.5, 0, 0.5, 1], displayId: 69733248 },
      ]);
    } finally {
      setStylesheet("");
    }
  });

  test("useHotkeyErrors reflects host shortcut errors and clears on recovery or unmount", async () => {
    const messages: RuntimeMessage[] = [];
    function HotkeyStatus() {
      const errors = useHotkeyErrors();
      return jsx(Surface, {
        id: "hk",
        children: jsx(Text, { children: errors.map((e) => `${e.hotkey}:${e.reason}`).join(",") || "ok" }),
      });
    }

    render(jsx(HotkeyStatus, {}), (m) => messages.push(m));
    expect((messages.findLast((m) => m.type === "commit") as Extract<RuntimeMessage, { type: "commit" }>).surfaces[0]!.root!.text).toBe("ok");

    await handleMessage({
      type: "hotkeyErrors",
      hotkeyErrors: [
        { hotkey: "bad+key", reason: "invalid" },
        { hotkey: "cmd+space", reason: "conflict" },
      ],
    });
    await flush();
    expect((messages.findLast((m) => m.type === "commit") as Extract<RuntimeMessage, { type: "commit" }>).surfaces[0]!.root!.text).toBe(
      "bad+key:invalid,cmd+space:conflict",
    );

    await handleMessage({ type: "hotkeyErrors", hotkeyErrors: [] });
    await flush();
    expect((messages.findLast((m) => m.type === "commit") as Extract<RuntimeMessage, { type: "commit" }>).surfaces[0]!.root!.text).toBe("ok");
  });

  test("eventSeq emits eventAck on commits/patches and standalone ack when controlled updates have no diff", async () => {
    const prevPatchEnv = process.env.QUICKZSH_PATCH;
    process.env.QUICKZSH_PATCH = "1";
    try {
      const messages: RuntimeMessage[] = [];
      function SearchBox() {
        const [query, setQuery] = useState("");
        return jsx(Surface, {
          id: "search",
          children: jsx(TextInput, {
            value: query,
            onChange: (next) => setQuery(next.slice(0, 3)),
            onSubmit: () => setQuery(""),
          }),
        });
      }

      render(jsx(SearchBox, {}), (m) => messages.push(m));
      const initial = messages.findLast((m) => m.type === "commit") as Extract<RuntimeMessage, { type: "commit" }>;
      const input = initial.surfaces[0]!.root!;

      void handleMessage({ type: "event", surfaceId: "search", handlerId: input.onChange, text: "a", eventSeq: 1 });
      void handleMessage({ type: "event", surfaceId: "search", handlerId: input.onSubmit, text: "a", eventSeq: 2 });
      await flush();
      expect(messages.at(-1)).toEqual({ type: "ack", eventAck: 2 });

      await handleMessage({ type: "event", surfaceId: "search", handlerId: input.onChange, text: "abc", eventSeq: 3 });
      await flush();
      const patchMsg = messages.at(-1) as Extract<RuntimeMessage, { type: "patch" }>;
      expect(patchMsg.type).toBe("patch");
      expect(patchMsg.eventAck).toBe(3);

      await handleMessage({ type: "event", surfaceId: "search", handlerId: input.onChange, text: "abcd", eventSeq: 4 });
      await flush();
      expect(messages.at(-1)).toEqual({ type: "ack", eventAck: 4 });
    } finally {
      if (prevPatchEnv === undefined) delete process.env.QUICKZSH_PATCH;
      else process.env.QUICKZSH_PATCH = prevPatchEnv;
    }
  });

  test("useHotkeys sends empty-string hotkeys instead of skipping them as unchanged", async () => {
    const messages: RuntimeMessage[] = [];
    function BadShortcut() {
      useHotkeys({ "": () => {} });
      return jsx(Surface, { id: "bad", children: jsx(Text, { children: "x" }) });
    }

    render(jsx(BadShortcut, {}), (m) => messages.push(m));
    expect(messages.filter((m) => m.type === "hotkeys")).toEqual([{ type: "hotkeys", hotkeys: [""] }]);

    unmount();
    expect(messages.filter((m) => m.type === "hotkeys")).toEqual([
      { type: "hotkeys", hotkeys: [""] },
      { type: "hotkeys", hotkeys: [] },
    ]);
  });

  test("eventSeq received while unmounted during in-process entry reload is acknowledged on next render", async () => {
    const messages: RuntimeMessage[] = [];
    render(jsx(Surface, { id: "reload", children: jsx(TextInput, { value: "" }) }), (m) => messages.push(m));

    unmount(true);
    await handleMessage({ type: "event", surfaceId: "reload", handlerId: "stale:onChange", text: "x", eventSeq: 9 });
    await flush();

    render(jsx(Surface, { id: "reload", children: jsx(TextInput, { value: "" }) }), (m) => messages.push(m));
    const commitAfterReload = messages.findLast((m) => m.type === "commit") as Extract<RuntimeMessage, { type: "commit" }>;
    expect(commitAfterReload.eventAck).toBe(9);

    unmount();
    await handleMessage({ type: "event", surfaceId: "reload", handlerId: "stale:onChange", text: "y", eventSeq: 10 });
    unmount();
    const freshMessages: RuntimeMessage[] = [];
    render(jsx(Surface, { id: "reload", children: jsx(TextInput, { value: "" }) }), (m) => freshMessages.push(m));
    const cleanCommit = freshMessages.findLast((m) => m.type === "commit") as Extract<RuntimeMessage, { type: "commit" }>;
    expect(cleanCommit.eventAck).toBeUndefined();
  });
});
