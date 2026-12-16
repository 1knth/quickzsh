import { realpathSync, watch } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { createInterface } from "node:readline";
import type { HostMessage } from "./protocol";
import { handleMessage, sendToHost, unmount } from "./reconciler";

const RELOAD_DEBOUNCE_MS = 80;

const argument = process.argv[2];
if (!argument) {
  console.error("usage: bun run runner.ts <entry.tsx>");
  process.exit(1);
}
const entry = realpathSync(resolve(argument));
const entryDirectory = dirname(entry);

console.log = console.info = console.debug = console.error;

function logError(error: unknown) {
  sendToHost({ type: "log", level: "error", message: Bun.inspect(error) });
}

async function load() {
  for (const path of Object.keys(require.cache)) {
    if (
      path.startsWith(entryDirectory + sep) &&
      !path.startsWith(import.meta.dir + sep) &&
      !path.includes(`${sep}node_modules${sep}`)
    ) {
      delete require.cache[path];
    }
  }
  try {
    await import(`${entry}?v=${Date.now()}`);
  } catch (error) {
    logError(error);
  }
}

process.on("uncaughtException", logError);
process.on("unhandledRejection", logError);

let reloadTimer: ReturnType<typeof setTimeout> | undefined;
watch(entryDirectory, { recursive: true }, (_event, filename) => {
  if (!filename || !/\.tsx?$/.test(filename) || filename.includes("node_modules")) return;
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(load, RELOAD_DEBOUNCE_MS);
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
  if (message.type === "reload") load();
  else handleMessage(message);
}

unmount();
process.exit(0);
