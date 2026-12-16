import { afterEach, describe, expect, test } from "bun:test";
import {
  Box,
  Button,
  handleMessage,
  MusicTab,
  NotchIsland,
  NotchTab,
  OffTab,
  renderTree,
  Row,
  Slider,
  Surface,
  Text,
  unmount,
  useCommand,
  useControl,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RuntimeMessage,
  type UINode,
} from "./index";
import { jsx, jsxs, type Child } from "./jsx-runtime";
import { render } from "./reconciler";

afterEach(unmount);

const flush = () => Bun.sleep(0);
const inSurface = (children: Child) => jsx(Surface, { id: "test", children });
const click = (node: UINode) => handleMessage({ type: "event", handlerId: node.onClick });

describe("hooks", () => {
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
  const builtins = ["music", "weather", "timer", "off"].map((id) => ({ id, builtin: id }));

  test("NotchIsland defaults to the four built-in modes", () => {
    expect(renderTree(jsx(NotchIsland, {})).surfaces).toEqual([
      { kind: "notch-island", id: "island", notchIsland: { tabs: builtins } },
    ]);
  });

  test("NotchIsland follows the modes prop and passes its settings through", () => {
    const settings = {
      defaultMode: "timer",
      timerPresets: [1, 2],
      weather: { location: "Oslo" },
      spotifyEnvPath: "~/.env",
    };
    const tree = renderTree(jsx(NotchIsland, { id: "island", modes: ["timer", "off"], ...settings }));
    expect(tree.surfaces).toEqual([
      { kind: "notch-island", id: "island", notchIsland: { ...settings, tabs: [builtins[2]!, builtins[3]!] } },
    ]);
  });

  test("custom tabs keep their order and run hooks and handlers", async () => {
    function ClickTab() {
      const [clicks, setClicks] = useState(0);
      return jsx(NotchTab, {
        id: "clicks",
        icon: "star",
        panelHeight: 120,
        idle: jsx(Text, { children: clicks }),
        panel: jsx(Button, { label: "add", onClick: () => setClicks(clicks + 1) }),
      });
    }

    const tree = renderTree(
      jsxs(NotchIsland, { children: [jsx(MusicTab, {}), jsx(ClickTab, {}), jsx(OffTab, {})] }),
    );
    const tabs = () => tree.surfaces[0]!.notchIsland!.tabs!;
    expect(tabs().map((tab) => tab.id)).toEqual(["music", "clicks", "off"]);
    expect(tabs()[1]).toEqual({
      id: "clicks",
      icon: "star",
      panelHeight: 120,
      idle: { type: "text", text: "0" },
      panel: { type: "button", label: "add", onClick: expect.any(String) },
    });

    await click(tabs()[1]!.panel!);
    await flush();
    expect(tabs()[1]!.idle!.text).toBe("1");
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
    expect(writes).toHaveLength(1);
    expect(writes[0]!.endsWith("\n")).toBe(true);
    expect(JSON.parse(writes[0]!)).toStrictEqual({
      type: "commit",
      surfaces: [{ kind: "surface", id: "pill", surface: {}, root: { type: "text", text: "hi" } }],
    });
  });
});
