import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handleMessage, render, unmount, Welcome, type RuntimeMessage, type UINode } from "./index";
import { jsx } from "./jsx-runtime";

const STARTING_COLOR = "#34d399";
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
  rmSync(configDir, { recursive: true });
});

function show(color = STARTING_COLOR) {
  render(jsx(Welcome, { color, file, stateDir: configDir }), (message) => messages.push(message));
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

async function click(label: string) {
  const button = nodes().find((node) => node.type === "button" && node.label === label)!;
  await handleMessage({ type: "event", handlerId: button.onClick });
  await Bun.sleep(0);
}

test("changing the color in the file ticks its step", () => {
  show();
  expect(isDone("Change this card")).toBe(false);
  unmount();
  show("#f472b6");
  expect(isDone("Change this card")).toBe(true);
});

test("the lines to replace match the shipped files", () => {
  writeFileSync(join(configDir, "active-theme"), "home");
  show("#f472b6");
  const shownText = nodes().map((node) => node.text);
  const taskbar = readFileSync(join(configDir, "themes", "taskbar", "index.tsx"), "utf8");
  expect(shownText).toContain('bar: "#17181cf5",');
  expect(taskbar).toContain('bar: "#17181cf5",');
  expect(readFileSync(file, "utf8")).toContain(`const color = "${STARTING_COLOR}";`);
});

test("a copied theme counts once any file in it has been edited", () => {
  const copy = join(configDir, "themes", "mybar");
  cpSync(join(configDir, "themes", "taskbar"), copy, { recursive: true });
  cpSync(join(configDir, "themes", "home"), join(configDir, "themes", "home copy"), { recursive: true });
  writeFileSync(join(configDir, "themes", "notes.txt"), "not a theme\n");
  show();
  expect(isDone("Make your own theme")).toBe(false);
  unmount();
  writeFileSync(join(copy, "components", "Taskbar.tsx"), "export function Taskbar() { return null; }\n");
  show();
  expect(isDone("Make your own theme")).toBe(true);
});

test("editing the layout counts once the card has moved and editing has stopped", async () => {
  const status = (text: string) => ({ stdout: Buffer.from(text) }) as ReturnType<typeof Bun.spawnSync>;
  const quickzsh = spyOn(Bun, "spawnSync").mockReturnValue(status("surfaces=1 edit=on"));
  try {
    show();
    writeFileSync(join(configDir, "positions.json"), JSON.stringify({ welcome: { x: 10, y: 10 } }));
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

test("skipping shows the essentials and hiding turns the file off", async () => {
  show();
  await click("Skip");
  expect(nodes().some((node) => node.text === "Good to know")).toBe(true);
  await click("Back");
  expect(nodes().some((node) => node.text === "Welcome to QuickZsh")).toBe(true);
  await click("Skip");
  await click("Hide");
  expect(existsSync(file)).toBe(false);
  expect(existsSync(join(configDir, "widgets", "_welcome.tsx"))).toBe(true);
});
