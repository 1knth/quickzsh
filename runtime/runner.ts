import { existsSync, readdirSync, readFileSync, realpathSync, statSync, watch } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { setStylesheet } from "./css";
import { Fragment } from "./jsx-runtime";
import type { HostMessage } from "./protocol";
import { forceCommit, handleMessage, sendToHost, setWidgets, unmount, type LoadedWidget } from "./reconciler";

const RELOAD_DEBOUNCE_MS = 15;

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
const entryFilename = basename(entry);
const widgetsDir = join(entryDirectory, "widgets");
const cssPath = join(entryDirectory, "style.css");

console.log = console.info = console.debug = console.error;

function logError(error: unknown) {
  sendToHost({ type: "log", level: "error", message: Bun.inspect(error) });
}

let reloadSeq = 0;
const widgetCache = new Map<string, { mtimeMs: number; widget: LoadedWidget }>();

function isActiveWidgetFile(file: string): boolean {
  return !file.startsWith(".") && !file.startsWith("_") && /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file);
}

async function importWidget(file: string, cacheBust: boolean): Promise<LoadedWidget | null> {
  const fullPath = join(widgetsDir, file);
  const spec = cacheBust ? `${fullPath}?v=${++reloadSeq}` : fullPath;
  try {
    const mod = await import(spec);
    const name = basename(file, extname(file));
    if (typeof mod.default === "function") {
      return { name, Component: mod.default };
    }
    if (Array.isArray(mod.default)) {
      const items = mod.default;
      return { name, Component: () => ({ type: Fragment, props: { children: items } }) };
    }
    if (mod.default && typeof mod.default === "object" && "type" in mod.default) {
      const element = mod.default;
      return { name, Component: () => element };
    }
    sendToHost({
      type: "log",
      level: "warn",
      message: `Widget '${file}' skipped: missing default export (component or element)`,
    });
    return null;
  } catch (error) {
    logError(error);
    return null;
  }
}

async function loadWidgets(changedFiles?: Set<string>): Promise<LoadedWidget[]> {
  if (!existsSync(widgetsDir)) {
    widgetCache.clear();
    return [];
  }

  const files = readdirSync(widgetsDir).filter(isActiveWidgetFile).sort();
  const currentSet = new Set(files);
  for (const cachedFile of widgetCache.keys()) {
    if (!currentSet.has(cachedFile)) widgetCache.delete(cachedFile);
  }

  const results = await Promise.all(
    files.map(async (file) => {
      const fullPath = join(widgetsDir, file);
      let mtimeMs = 0;
      try {
        mtimeMs = statSync(fullPath).mtimeMs;
      } catch {
        widgetCache.delete(file);
        return null;
      }
      const cached = widgetCache.get(file);
      const mustReload = !cached || cached.mtimeMs !== mtimeMs || (changedFiles !== undefined && changedFiles.has(file));
      if (!mustReload) return cached.widget;
      const loaded = await importWidget(file, changedFiles !== undefined);
      if (loaded) widgetCache.set(file, { mtimeMs, widget: loaded });
      else widgetCache.delete(file);
      return loaded;
    }),
  );

  const loaded: LoadedWidget[] = [];
  for (let i = 0; i < results.length; i++) {
    const item = results[i];
    if (item) loaded.push(item);
  }
  return loaded;
}

function loadCss() {
  setStylesheet(existsSync(cssPath) ? readFileSync(cssPath, "utf8") : "");
}

async function load() {
  try {
    loadCss();
    setWidgets(await loadWidgets());
    await import(entry);
  } catch (error) {
    logError(error);
  }
}

async function handleFileChanges(changes: Set<string>) {
  let cssOnly = true;
  let hasHelperOrUnknown = false;
  let entryChanged = false;
  const changedWidgets = new Set<string>();
  let widgetsDirChanged = false;

  for (const raw of changes) {
    const normalized = raw.replace(/\\/g, "/");
    if (normalized.endsWith(".css")) {
      continue;
    }
    cssOnly = false;
    if (normalized === entryFilename) {
      entryChanged = true;
      continue;
    }
    if (normalized === "widgets") {
      widgetsDirChanged = true;
      continue;
    }
    if (normalized.startsWith("widgets/")) {
      const sub = normalized.slice("widgets/".length);
      if (!sub.includes("/") && isActiveWidgetFile(sub)) {
        changedWidgets.add(sub);
        continue;
      }
    }
    hasHelperOrUnknown = true;
  }

  if (hasHelperOrUnknown) {
    sendToHost({ type: "reloadRequest" });
    return;
  }

  try {
    loadCss();
    if (cssOnly) {
      forceCommit();
      return;
    }
    if (changedWidgets.size > 0 || widgetsDirChanged) {
      setWidgets(await loadWidgets(changedWidgets));
    }
    if (entryChanged) {
      unmount();
      await import(`${entry}?v=${++reloadSeq}`);
    } else {
      forceCommit();
    }
  } catch (error) {
    logError(error);
  }
}

process.on("uncaughtException", logError);
process.on("unhandledRejection", logError);

let reloadTimer: ReturnType<typeof setTimeout> | undefined;
const pendingChanges = new Set<string>();
watch(entryDirectory, { recursive: true }, (_event, filename) => {
  if (!filename || filename.includes("node_modules")) return;
  if (!/\.(tsx?|css)$/.test(filename) && filename !== "widgets") return;
  pendingChanges.add(filename);
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => {
    const batch = new Set(pendingChanges);
    pendingChanges.clear();
    void handleFileChanges(batch);
  }, RELOAD_DEBOUNCE_MS);
});

await load();

let stdinBuf = "";
process.stdin.setEncoding("utf8");
for await (const chunk of process.stdin) {
  stdinBuf += chunk;
  let nl = stdinBuf.indexOf("\n");
  while (nl !== -1) {
    const line = stdinBuf.slice(0, nl);
    stdinBuf = stdinBuf.slice(nl + 1);
    if (line.length > 0) {
      let message: HostMessage;
      try {
        message = JSON.parse(line);
      } catch (error) {
        logError(error);
        nl = stdinBuf.indexOf("\n");
        continue;
      }
      if (message.type === "shutdown") {
        unmount();
        process.exit(0);
      }
      if (message.type === "reload") sendToHost({ type: "reloadRequest" });
      else void handleMessage(message);
    }
    nl = stdinBuf.indexOf("\n");
  }
}

unmount();
process.exit(0);
