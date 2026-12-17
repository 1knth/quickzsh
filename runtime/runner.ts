import { existsSync, readdirSync, readFileSync, realpathSync, watch } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { setStylesheet } from "./css";
import { Fragment } from "./jsx-runtime";
import type { HostMessage } from "./protocol";
import { handleMessage, sendToHost, setWidgets, unmount, type LoadedWidget } from "./reconciler";

const RELOAD_DEBOUNCE_MS = 80;

const argument = process.argv[2];
if (!argument) {
  console.error("usage: bun run runner.ts <entry.tsx>");
  process.exit(1);
}
const resolvedArgument = resolve(argument);
if (!existsSync(resolvedArgument)) {
  sendToHost({ type: "log", level: "error", message: `Config file not found: ${resolvedArgument}` });
  process.exit(1);
}
const entry = realpathSync(resolvedArgument);
const entryDirectory = dirname(entry);

console.log = console.info = console.debug = console.error;

function logError(error: unknown) {
  sendToHost({ type: "log", level: "error", message: Bun.inspect(error) });
}

async function loadWidgets(): Promise<LoadedWidget[]> {
  const widgetsDir = join(entryDirectory, "widgets");
  if (!existsSync(widgetsDir)) return [];

  const files = readdirSync(widgetsDir)
    .filter((file) => !file.startsWith(".") && !file.startsWith("_") && /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .sort();

  const loaded: LoadedWidget[] = [];
  for (const file of files) {
    const fullPath = join(widgetsDir, file);
    try {
      const mod = await import(fullPath);
      const name = basename(file, extname(file));
      if (typeof mod.default === "function") {
        loaded.push({ name, Component: mod.default });
      } else if (Array.isArray(mod.default)) {
        const items = mod.default;
        loaded.push({ name, Component: () => ({ type: Fragment, props: { children: items } }) });
      } else if (mod.default && typeof mod.default === "object" && "type" in mod.default) {
        const element = mod.default;
        loaded.push({ name, Component: () => element });
      } else {
        sendToHost({
          type: "log",
          level: "warn",
          message: `Widget '${file}' skipped: missing default export (component or element)`,
        });
      }
    } catch (error) {
      logError(error);
    }
  }
  return loaded;
}

async function load() {
  try {
    const cssPath = join(entryDirectory, "style.css");
    setStylesheet(existsSync(cssPath) ? readFileSync(cssPath, "utf8") : "");
    setWidgets(await loadWidgets());
    await import(entry);
  } catch (error) {
    logError(error);
  }
}

process.on("uncaughtException", logError);
process.on("unhandledRejection", logError);

let reloadTimer: ReturnType<typeof setTimeout> | undefined;
watch(entryDirectory, { recursive: true }, (_event, filename) => {
  if (!filename || filename.includes("node_modules")) return;
  if (!/\.(tsx?|css)$/.test(filename) && filename !== "widgets") return;
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => {
    sendToHost({ type: "reloadRequest" });
  }, RELOAD_DEBOUNCE_MS);
});

await load();

for await (const line of createInterface({ input: process.stdin })) {
  let message: HostMessage;
  try {
    message = JSON.parse(line);
  } catch (error) {
    logError(error);
    continue;
  }
  if (message.type === "shutdown") break;
  if (message.type === "reload") sendToHost({ type: "reloadRequest" });
  else handleMessage(message);
}

unmount();
process.exit(0);
