import { existsSync, readdirSync, readFileSync, realpathSync, statSync, watch } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { format } from "node:util";
import { setStylesheet } from "./css";
import type { HostMessage } from "./protocol";
import { forceCommit, handleMessage, sendToHost, unmount } from "./reconciler";
import { setThemes, type Theme, type ThemeProblem } from "./components/Themes";
import { setWidgets, type LoadedWidget } from "./widgets";
import { flushWindowManagerSpaces } from "./wm/index";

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
const themesDir = join(entryDirectory, "themes");
const cssPath = join(entryDirectory, "style.css");

function logWithTime(...values: unknown[]) {
  process.stderr.write(`${new Date().toLocaleString("sv-SE")} ${format(...values)}\n`);
}
console.log = console.info = console.debug = console.warn = console.error = logWithTime;

function describeError(error: any): string {
  const first = error?.errors?.[0] ?? error;
  const message = first?.message ?? String(first);
  return first?.position ? `Line ${first.position.line}: ${message}` : message;
}

function logError(error: unknown) {
  sendToHost({ type: "log", level: "error", message: `${describeError(error)}\n${Bun.inspect(error)}` });
}

let reloadSeq = 0;
const widgetCache = new Map<string, { mtimeMs: number; widget: LoadedWidget }>();

function isActiveFile(file: string): boolean {
  return !file.startsWith(".") && !file.startsWith("_") && /\.[jt]sx?$/.test(file) && !/\.test\.[jt]sx?$/.test(file);
}

async function importWidget(file: string, cacheBust: boolean, previous?: LoadedWidget): Promise<LoadedWidget> {
  const fullPath = join(widgetsDir, file);
  const spec = cacheBust ? `${fullPath}?v=${++reloadSeq}` : fullPath;
  const name = basename(file, extname(file));
  try {
    if (readFileSync(fullPath, "utf8").trim() === "") {
      return { name, problem: `${file} is empty. Run "quickzsh new ${file}" to fill it in.` };
    }
    const exported = (await import(spec)).default;
    if (exported === undefined) {
      return { name, problem: `${file} needs an "export default" in front of the component to show.` };
    }
    return { name, Component: typeof exported === "function" ? exported : () => exported };
  } catch (error) {
    sendToHost({ type: "log", level: "warn", message: `Widget '${file}' failed to load: ${Bun.inspect(error)}` });
    return { name, Component: previous?.Component, problem: describeError(error) };
  }
}

async function loadWidgets(changedFiles?: Set<string>): Promise<LoadedWidget[]> {
  if (!existsSync(widgetsDir)) {
    widgetCache.clear();
    return [];
  }

  const files = readdirSync(widgetsDir).filter(isActiveFile).sort();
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
      const widget = await importWidget(file, changedFiles !== undefined, cached?.widget);
      widgetCache.set(file, { mtimeMs, widget });
      return widget;
    }),
  );

  const loaded: LoadedWidget[] = [];
  for (let i = 0; i < results.length; i++) {
    const item = results[i];
    if (item) loaded.push(item);
  }
  return loaded;
}

function findThemeFiles(): { id: string; path: string }[] {
  if (!existsSync(themesDir)) return [];
  const found: { id: string; path: string }[] = [];
  for (const entry of readdirSync(themesDir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name.startsWith("_")) continue;
    const path = join(themesDir, entry.name);
    if (entry.isDirectory()) {
      const index = readdirSync(path).find((file) => /^index\.[jt]sx?$/.test(file));
      if (index) found.push({ id: entry.name, path: join(path, index) });
    } else if (isActiveFile(entry.name)) {
      found.push({ id: basename(entry.name, extname(entry.name)), path });
    }
  }
  return found.sort((a, b) => a.id.localeCompare(b.id));
}

async function loadThemes() {
  const themes: Theme[] = [];
  const problems: ThemeProblem[] = [];
  for (const { id, path } of findThemeFiles()) {
    try {
      const { default: exported, summary, preview, css, available } = await import(path);
      if (available === false) continue;
      if (exported === undefined) {
        problems.push({ id, problem: `This theme needs an "export default" in front of the component to show.` });
        continue;
      }
      const Component = typeof exported === "function" ? exported : () => exported;
      themes.push({ id, Component, summary, preview, css, available });
    } catch (error) {
      sendToHost({ type: "log", level: "warn", message: `Theme '${id}' failed to load: ${Bun.inspect(error)}` });
      problems.push({ id, problem: describeError(error) });
    }
  }
  setThemes(themes, problems);
}

function loadCss() {
  setStylesheet(existsSync(cssPath) ? readFileSync(cssPath, "utf8") : "");
}

async function load() {
  try {
    loadCss();
    setWidgets(await loadWidgets());
    await loadThemes();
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
      if (!sub.includes("/") && isActiveFile(sub)) {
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
      unmount(true);
      await import(`${entry}?v=${++reloadSeq}`);
    } else {
      forceCommit();
    }
  } catch (error) {
    logError(error);
  }
}

let exiting = false;
async function shutdownAndExit(): Promise<never> {
  if (exiting) return new Promise<never>(() => {});
  exiting = true;
  unmount();
  await flushWindowManagerSpaces();
  process.exit(0);
}

process.on("uncaughtException", logError);
process.on("unhandledRejection", logError);
process.on("SIGTERM", () => {
  if (exiting) process.exit(0);
  void shutdownAndExit();
});

let reloadTimer: ReturnType<typeof setTimeout> | undefined;
const pendingChanges = new Set<string>();
watch(entryDirectory, { recursive: true }, (_event, filename) => {
  if (!filename || filename.includes("node_modules")) return;
  if (!/\.([jt]sx?|css)$/.test(filename) && filename !== "widgets") return;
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
        await shutdownAndExit();
      }
      if (message.type === "reload") sendToHost({ type: "reloadRequest" });
      else void handleMessage(message);
    }
    nl = stdinBuf.indexOf("\n");
  }
}

await shutdownAndExit();
