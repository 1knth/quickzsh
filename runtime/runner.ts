import { existsSync, readdirSync, readFileSync, realpathSync, statSync, watch } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { setStylesheet } from "./css";
import type { HostMessage } from "./protocol";
import { forceCommit, handleMessage, sendToHost, unmount } from "./reconciler";
import { setThemes, type LoadedTheme } from "./components/Themes";
import { setWidgets, type LoadedWidget } from "./widgets";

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

console.log = console.info = console.debug = console.error;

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
  return !file.startsWith(".") && !file.startsWith("_") && /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file);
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

async function importTheme(file: string): Promise<LoadedTheme> {
  const id = basename(file, extname(file));
  try {
    const theme = (await import(join(themesDir, file))).default;
    if (!theme?.name || !Array.isArray(theme.components)) {
      return { id, problem: `${file} needs an "export default" with a name and a list of components.` };
    }
    return { id, theme };
  } catch (error) {
    sendToHost({ type: "log", level: "warn", message: `Theme '${file}' failed to load: ${Bun.inspect(error)}` });
    return { id, problem: describeError(error) };
  }
}

async function loadThemes(): Promise<LoadedTheme[]> {
  if (!existsSync(themesDir)) return [];
  return Promise.all(readdirSync(themesDir).filter(isActiveFile).sort().map(importTheme));
}

function loadCss() {
  setStylesheet(existsSync(cssPath) ? readFileSync(cssPath, "utf8") : "");
}

async function load() {
  try {
    loadCss();
    setWidgets(await loadWidgets());
    setThemes(await loadThemes());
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
        await Bun.sleep(0);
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
