import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, spyOn, test } from "bun:test";
import { AppsMenu, searchApps } from "../examples/themes/gruvbox/components/menus/AppsMenu";
import { CalendarMenu } from "../examples/themes/gruvbox/components/menus/CalendarMenu";
import type { MenuStyle } from "../examples/themes/gruvbox/components/menus/Menu";
import { deleteLastGrapheme, readBatteryHealth, readBluetooth, readBusyApps, readInstalledApps } from "./hooks";
import { handleMessage, render, Surface, unmount, useHotkeys, useState, useTextInput, type RuntimeMessage, type UINode } from "./index";
import { jsx, type ComponentFn } from "./jsx-runtime";

const style: MenuStyle = {
  text: "#ffffff",
  mutedText: "#aaaaaa",
  accent: "#0000ff",
  onAccent: "#ffffff",
  warning: "#ff0000",
  card: "#111111",
  hover: "#222222",
  track: "#333333",
};

const flush = () => Bun.sleep(0);

afterEach(unmount);

function mount(Menu: ComponentFn<any>, onClose = () => {}) {
  const messages: RuntimeMessage[] = [];
  render(jsx(Surface, { id: "menu", children: jsx(Menu, { style, width: 300, onClose }) }), (message) => messages.push(message));
  const root = () => {
    const commit = messages.findLast((message) => message.type === "commit");
    return (commit as Extract<RuntimeMessage, { type: "commit" }>).surfaces[0]!.root!;
  };
  return { messages, root };
}

function texts(node: UINode): string[] {
  return [...(node.text ? [String(node.text)] : []), ...(node.children ?? []).flatMap(texts)];
}

async function press(...hotkeys: string[]) {
  for (const hotkey of hotkeys) {
    await handleMessage({ type: "hotkey", hotkey });
    await flush();
  }
}

test("typing in the apps menu finds an app and Return opens it", async () => {
  let closed = 0;
  const { messages, root } = mount(AppsMenu, () => closed++);
  await flush();
  await press("c", "a", "l", "shift+c", "x");
  expect(texts(root())).toContain("No app called “calcx”");
  await press("delete");
  expect(texts(root())).toEqual(["calc", "Calculator"]);
  const spawn = spyOn(Bun, "spawn").mockImplementation((() => {}) as unknown as typeof Bun.spawn);
  await press("return");
  expect(spawn.mock.calls.map(([command]) => command as unknown)).toEqual([["open", "/System/Applications/Calculator.app"]]);
  spawn.mockRestore();
  expect(closed).toBe(1);
  await press("escape");
  expect(closed).toBe(1);
  await press("escape");
  expect(closed).toBe(2);
  unmount();
  await flush();
  expect(messages.findLast((message) => message.type === "hotkeys")).toMatchObject({ hotkeys: [] });
});

test("the apps menu scrolls by whole rows and stops at both ends", async () => {
  const { root } = mount(AppsMenu);
  await flush();
  const [, list] = root().children!;
  const names = () => texts(root().children![1]!);
  const top = names();
  await handleMessage({ type: "event", surfaceId: "menu", handlerId: list!.onScroll!, value: -72 });
  await flush();
  expect(names()[0]).toBe(top[2]!);
  await handleMessage({ type: "event", surfaceId: "menu", handlerId: list!.onScroll!, value: 5000 });
  await flush();
  expect(names()).toEqual(top);
});

test("apps whose name starts with the search come before other matches", () => {
  const apps = ["Digital Color Meter", "Color Picker", "Recolor"].map((name) => ({ name }));
  expect(searchApps(apps, "color").map(({ name }) => name)).toEqual(["Color Picker", "Digital Color Meter", "Recolor"]);
  expect(searchApps(apps, "met").map(({ name }) => name)).toEqual(["Digital Color Meter"]);
});

test("busy apps add up their helper processes", () => {
  const cores = navigator.hardwareConcurrency;
  const apps = readBusyApps(
    [
      ` ${cores * 2}.0  1024 /Applications/Zen.app/Contents/MacOS/zen`,
      ` ${cores}.0  2048 /Applications/Zen.app/Contents/Zen Helper.app/Contents/MacOS/Zen Helper`,
      ` ${cores * 9}.0  4096 /usr/sbin/coreaudiod`,
      ` ${cores * 5}.0  1024 /Applications/My App.app/Contents/MacOS/My App`,
    ].join("\n"),
  );
  expect(apps).toEqual([
    { name: "My App", path: "/Applications/My App.app", cpu: 5, memoryMB: 1 },
    { name: "Zen", path: "/Applications/Zen.app", cpu: 3, memoryMB: 3 },
  ]);
});

test("bluetooth lists connected devices first and leaves out strangers nearby", () => {
  const report = {
    SPBluetoothDataType: [
      {
        controller_properties: { controller_state: "attrib_on" },
        device_connected: [{ Keys: { device_minorType: "Keyboard", device_batteryLevelMain: "80%" } }],
        device_not_connected: [{ "AA-BB": { device_rssi: "-60" } }, { Pods: { device_minorType: "Headphones" } }],
      },
    ],
  };
  expect(readBluetooth(JSON.stringify(report))).toEqual({
    on: true,
    devices: [
      { name: "Keys", kind: "Keyboard", connected: true, battery: "80%" },
      { name: "Pods", kind: "Headphones", connected: false, battery: undefined },
    ],
  });
});

test("the calendar moves between months and back to today", async () => {
  const { root } = mount(CalendarMenu);
  await flush();
  const title = () => texts(root())[0];
  const today = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });
  expect(title()).toBe(today);
  const find = (node: UINode, matches: (node: UINode) => boolean): UINode | undefined =>
    matches(node) ? node : node.children?.map((child) => find(child, matches)).find(Boolean);
  const click = async (matches: (node: UINode) => boolean) => {
    const button = find(root(), (node) => Boolean(node.onClick) && node.children?.length === 1 && matches(node.children[0]!))!;
    await handleMessage({ type: "event", surfaceId: "menu", handlerId: button.onClick! });
    await flush();
  };
  await click((child) => child.name === "chevron.right");
  expect(title()).not.toBe(today);
  await click((child) => child.text === "Today");
  expect(title()).toBe(today);
});

test("battery health parses macOS 27.3 inline BatteryData and returns null when incomplete", () => {
  const inline = `"CycleCount" = 512\n"BatteryData" = {"AppleRawMaxCapacity"=5149,"DesignCapacity"=6075}`;
  expect(readBatteryHealth(inline)).toEqual({ percent: 85, cycles: 512 });
  expect(readBatteryHealth(`"CycleCount" = 10`)).toBeNull();
  expect(readBatteryHealth(`"CycleCount" = 10\n"AppleRawMaxCapacity" = 500\n"DesignCapacity" = 0`)).toBeNull();
});

test("bluetooth handles invalid output and right-earbud battery", () => {
  expect(readBluetooth("not json")).toBeNull();
  expect(readBluetooth("{}")).toBeNull();
  const report = {
    SPBluetoothDataType: [
      {
        controller_properties: { controller_state: "attrib_on" },
        device_connected: [{ Pods: { device_minorType: "Headphones", device_batteryLevelRight: "75%" } }],
      },
    ],
  };
  expect(readBluetooth(JSON.stringify(report))).toEqual({
    on: true,
    devices: [{ name: "Pods", kind: "Headphones", connected: true, battery: "75%" }],
  });
});

test("installed apps skips broken symlinks and deduplicates resolved bundles", () => {
  const dir = mkdtempSync(join(tmpdir(), "quickzsh-apps-"));
  try {
    const realApp = join(dir, "Real.app");
    mkdirSync(realApp);
    symlinkSync(realApp, join(dir, "Alias.app"));
    symlinkSync(join(dir, "Missing.app"), join(dir, "Broken.app"));
    const apps = readInstalledApps([dir]).filter((app) => app.name !== "Finder");
    expect(apps).toHaveLength(1);
    expect(apps[0]!.path).toEndWith("/Real.app");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("batched keystrokes do not drop characters in useTextInput", async () => {
  let latest = "";
  function Input() {
    const [text, setText] = useState("");
    latest = text;
    useTextInput(text, setText);
    return jsx(Surface, { id: "input" });
  }
  render(jsx(Input, {}), () => {});
  await flush();
  await handleMessage({ type: "hotkey", hotkey: "a" });
  await handleMessage({ type: "hotkey", hotkey: "b" });
  await handleMessage({ type: "hotkey", hotkey: "c" });
  await flush();
  expect(latest).toBe("abc");
});

test("closing an overlay restores underlying useHotkeys handlers", async () => {
  let baseHits = 0;
  let overlayHits = 0;
  let setOpen!: (next: boolean) => void;
  function Overlay() {
    useHotkeys({ escape: () => overlayHits++ });
    return null;
  }
  function Root() {
    const [open, updateOpen] = useState(false);
    setOpen = updateOpen;
    useHotkeys({ escape: () => baseHits++ });
    return jsx(Surface, { id: "root", children: open ? jsx(Overlay, {}) : null });
  }
  render(jsx(Root, {}), () => {});
  await flush();
  await press("escape");
  expect([baseHits, overlayHits]).toEqual([1, 0]);
  setOpen(true);
  await flush();
  await press("escape");
  expect([baseHits, overlayHits]).toEqual([1, 1]);
  setOpen(false);
  await flush();
  await press("escape");
  expect([baseHits, overlayHits]).toEqual([2, 1]);
});

test("useTextInput delete removes whole grapheme clusters cleanly", async () => {
  expect(deleteLastGrapheme("")).toBe("");
  expect(deleteLastGrapheme("a")).toBe("");
  expect(deleteLastGrapheme("abc")).toBe("ab");
  expect(deleteLastGrapheme("a🐈")).toBe("a");
  expect(deleteLastGrapheme("hi👨‍👩‍👧‍👦")).toBe("hi");
  expect(deleteLastGrapheme("👨‍👩‍👧‍👦")).toBe("");
  expect(deleteLastGrapheme("cafe\u0301")).toBe("caf");
  expect(deleteLastGrapheme("e\u0301")).toBe("");
  expect(deleteLastGrapheme("go🇺🇸")).toBe("go");
  expect(deleteLastGrapheme("ok👍🏽")).toBe("ok");

  let latest = "";
  let setExternal!: (next: string) => void;
  function Input() {
    const [text, setText] = useState("a🐈");
    latest = text;
    setExternal = setText;
    useTextInput(text, setText);
    return jsx(Surface, { id: "grapheme-input" });
  }
  render(jsx(Input, {}), () => {});
  await flush();
  await press("delete");
  expect(latest).toBe("a");

  setExternal("x👨‍👩‍👧‍👦");
  await flush();
  await press("delete");
  expect(latest).toBe("x");

  setExternal("be\u0301");
  await flush();
  await press("delete");
  expect(latest).toBe("b");

  setExternal("");
  await flush();
  await press("delete");
  expect(latest).toBe("");
});
