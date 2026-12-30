import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  aerospaceConnector,
  EMPTY_WINDOW_MANAGER_STATE,
  handleMessage,
  registerWindowManager,
  render,
  ringConnector,
  setWindowManager,
  unmount,
  Welcome,
  yabaiConnector,
  type RuntimeMessage,
  type UINode,
  type WindowManagerConnector,
} from "./index";
import { jsx } from "./jsx-runtime";

let configDir: string;
let file: string;
let messages: RuntimeMessage[];

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), "quickzsh-welcome-test-"));
  mkdirSync(join(configDir, "widgets"));
  file = join(configDir, "widgets", "welcome.tsx");
  copyFileSync(join(import.meta.dir, "../examples/widgets/welcome.tsx"), file);
  cpSync(join(import.meta.dir, "../examples/themes"), join(configDir, "themes"), { recursive: true });
  messages = [];
});

afterEach(() => {
  unmount();
  setWindowManager(null);
  rmSync(configDir, { recursive: true });
});

function show() {
  render(jsx(Welcome, { color: "#34d399", file, stateDir: configDir }), (message) => messages.push(message));
}

function nodes(): UINode[] {
  const commit = messages.findLast((message) => message.type === "commit") as Extract<RuntimeMessage, { type: "commit" }>;
  const found: UINode[] = [];
  const visit = (node?: UINode) => {
    if (!node) return;
    found.push(node);
    node.children?.forEach(visit);
  };
  visit(commit.surfaces[0]!.root);
  return found;
}

function isDone(title: string): boolean {
  const row = nodes().find((node) => node.type === "row" && node.children?.some((child) => child.text === title))!;
  return row.children![0]!.name === "checkmark.circle.fill";
}

function shownText() {
  return nodes().map((node) => node.text);
}

async function openStep(title: string) {
  const row = nodes().find((node) => node.type === "row" && node.children?.some((child) => child.text === title))!;
  await handleMessage({ type: "event", handlerId: row.onClick });
  await Bun.sleep(0);
}

async function click(label: string) {
  const button = nodes().find((node) => node.type === "button" && node.label === label)!;
  await handleMessage({ type: "event", handlerId: button.onClick });
  await Bun.sleep(0);
}

const widgetFile = () => join(configDir, "widgets", "myclock.tsx");

function moveWidget() {
  writeFileSync(join(configDir, "positions.json"), JSON.stringify({ myclock: { x: 10, y: 10 } }));
}

test("making a widget counts once its color has changed", () => {
  writeFileSync(widgetFile(), '<Icon color="#34d399" />');
  show();
  expect(isDone("Make a widget")).toBe(false);
  unmount();
  writeFileSync(widgetFile(), '<Icon color="#f472b6" />');
  show();
  expect(isDone("Make a widget")).toBe(true);
});

test("deleting the moved widget keeps the earlier steps done", () => {
  writeFileSync(widgetFile(), '<Icon color="#f472b6" />');
  moveWidget();
  show();
  expect(isDone("Delete a widget")).toBe(false);
  unmount();
  rmSync(widgetFile());
  show();
  expect(isDone("Make a widget")).toBe(true);
  expect(isDone("Delete a widget")).toBe(true);
});

test("the lines to replace match the shipped files", async () => {
  show();
  await openStep("Make a widget");
  const newWidget = readFileSync(join(import.meta.dir, "../Sources/QuickZsh/main.swift"), "utf8");
  expect(shownText()).toContain('color="#34d399"');
  expect(newWidget).toContain('<Icon name="sparkles" size={12} color="#34d399" />');

  await openStep("Make your own theme");
  const taskbar = readFileSync(join(configDir, "themes", "taskbar", "index.tsx"), "utf8");
  expect(shownText()).toContain('bar: "#17181cf5",');
  expect(taskbar).toContain('bar: "#17181cf5",');
});

test("the theme step follows a setup that still has single-file themes", async () => {
  show();
  await openStep("Make your own theme");
  expect(shownText()).toContain("Duplicate the taskbar folder");
  expect(shownText()).toContain("Open mybar/index.tsx");
  unmount();
  rmSync(join(configDir, "themes", "taskbar"), { recursive: true });
  writeFileSync(join(configDir, "themes", "taskbar.tsx"), "");
  show();
  await openStep("Make your own theme");
  expect(shownText()).toContain("Duplicate taskbar.tsx");
  expect(shownText()).toContain("Open mybar.tsx");
});

test("a copied theme counts once any file in it has been edited", () => {
  const copy = join(configDir, "themes", "mybar");
  cpSync(join(configDir, "themes", "taskbar"), copy, { recursive: true });
  cpSync(join(configDir, "themes", "gruvbox"), join(configDir, "themes", "gruvbox copy"), { recursive: true });
  writeFileSync(join(configDir, "themes", "notes.txt"), "not a theme\n");
  show();
  expect(isDone("Make your own theme")).toBe(false);
  unmount();
  writeFileSync(join(copy, "components", "Taskbar.tsx"), "export function Taskbar() { return null; }\n");
  show();
  expect(isDone("Make your own theme")).toBe(true);
});

test("editing the layout counts once the widget has moved and editing has stopped", async () => {
  const status = (text: string) => ({ stdout: Buffer.from(text) }) as ReturnType<typeof Bun.spawnSync>;
  const quickzsh = spyOn(Bun, "spawnSync").mockReturnValue(status("surfaces=1 edit=on"));
  try {
    show();
    moveWidget();
    await Bun.sleep(1100);
    expect(isDone("Edit the layout")).toBe(false);
    unmount();
    show();
    expect(isDone("Edit the layout")).toBe(false);

    quickzsh.mockReturnValue(status("surfaces=1"));
    await Bun.sleep(1000);
    expect(isDone("Edit the layout")).toBe(true);
  } finally {
    quickzsh.mockRestore();
  }
});

test("skipping shows the essentials and closing turns the file off", async () => {
  show();
  await click("Skip");
  expect(nodes().some((node) => node.text === "Good to know")).toBe(true);
  await click("Back");
  expect(nodes().some((node) => node.text === "Welcome to QuickZsh")).toBe(true);
  await click("Skip");
  await click("Close");
  expect(existsSync(file)).toBe(false);
  expect(existsSync(join(configDir, "widgets", "_welcome.tsx"))).toBe(true);
});

test("window manager step lets the user pick Ring, AeroSpace, yabai, or No WM without clobbering state for uninstalled WMs", async () => {
  const stub = (id: string, name: string, available: boolean): WindowManagerConnector => ({
    id,
    name,
    isAvailable: () => available,
    getState: () => EMPTY_WINDOW_MANAGER_STATE,
    subscribe: (listener) => {
      listener(EMPTY_WINDOW_MANAGER_STATE);
      return () => {};
    },
    focusWorkspace: () => {},
  });
  registerWindowManager(stub("ring", "Ring", true));
  registerWindowManager(stub("aerospace", "AeroSpace", false));
  registerWindowManager(stub("yabai", "yabai", false));

  try {
    show();
    await openStep("Window manager");
    expect(shownText()).toContain("Open Ring to connect");
    expect(nodes().some((node) => node.type === "button" && node.label === "Open")).toBe(true);

    await click("AeroSpace");
    expect(nodes().some((node) => node.type === "button" && node.label === "Visit")).toBe(true);
    expect(existsSync(join(configDir, "active-wm"))).toBe(false);

    await click("yabai");
    expect(nodes().some((node) => node.type === "button" && node.label === "Visit")).toBe(true);
    expect(existsSync(join(configDir, "active-wm"))).toBe(false);

    await click("Ring");
    expect(readFileSync(join(configDir, "active-wm"), "utf8").trim()).toBe("ring");

    await click("No WM");
    expect(shownText()).toContain("Switch anytime from Window Manager in the menu bar");
    expect(readFileSync(join(configDir, "active-wm"), "utf8").trim()).toBe("none");
    expect(readFileSync(join(configDir, "active-theme"), "utf8").trim()).toBe("taskbar");
    expect(isDone("Window manager")).toBe(true);
  } finally {
    registerWindowManager(ringConnector);
    registerWindowManager(aerospaceConnector);
    registerWindowManager(yabaiConnector);
  }
});
