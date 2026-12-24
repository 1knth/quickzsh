import { afterEach, beforeEach, expect, test } from "bun:test";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handleMessage, render, unmount, type RuntimeMessage, type UINode } from "./index";
import { jsx } from "./jsx-runtime";
import { Welcome } from "./parts";

const STARTING_COLOR = "#34d399";
let configDir: string;
let file: string;
let messages: RuntimeMessage[];

beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), "quickzsh-welcome-test-"));
  mkdirSync(join(configDir, "widgets"));
  mkdirSync(join(configDir, "themes"));
  file = join(configDir, "widgets", "welcome.tsx");
  copyFileSync(join(import.meta.dir, "../examples/widgets/welcome.tsx"), file);
  copyFileSync(join(import.meta.dir, "../examples/themes/taskbar.tsx"), join(configDir, "themes", "taskbar.tsx"));
  messages = [];
});

afterEach(() => {
  unmount();
  rmSync(configDir, { recursive: true });
});

function show(color = STARTING_COLOR) {
  render(jsx(Welcome, { color, file }), (message) => messages.push(message));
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

test("a copied theme counts once it has been edited", () => {
  const copy = join(configDir, "themes", "mybar.tsx");
  copyFileSync(join(configDir, "themes", "taskbar.tsx"), copy);
  show();
  expect(isDone("Make your own theme")).toBe(false);
  unmount();
  writeFileSync(copy, "export default () => null;\n");
  show();
  expect(isDone("Make your own theme")).toBe(true);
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
