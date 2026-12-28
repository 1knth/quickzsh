import { afterEach, expect, spyOn, test } from "bun:test";
import { AppsMenu, searchApps } from "../examples/themes/gruvbox/components/menus/AppsMenu";
import { CalendarMenu } from "../examples/themes/gruvbox/components/menus/CalendarMenu";
import type { MenuStyle } from "../examples/themes/gruvbox/components/menus/Menu";
import { readBluetooth, readBusyApps } from "./hooks";
import { handleMessage, render, Surface, unmount, type RuntimeMessage, type UINode } from "./index";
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
