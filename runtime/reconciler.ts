import { existsSync, readFileSync, watch } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, resolve } from "node:path";
import { getCssVersion, hasCssRules, isSurfaceCssKey, resolveCssForNode, splitClassList, type CssElementInfo } from "./css";
import { Fragment, jsx, type Child, type ComponentFn, type VNode } from "./jsx-runtime";
import { NODE_TYPES } from "./protocol";
import type {
  AppearanceSnapshot,
  AudioSnapshot,
  BatterySnapshot,
  ControlsSnapshot,
  DiskSnapshot,
  FrontAppSnapshot,
  HotkeyError,
  HostMessage,
  MenuBarTheme,
  NetworkSnapshot,
  NodePatch,
  RuntimeMessage,
  ScreenSnapshot,
  SpaceSnapshot,
  SurfaceDescriptor,
  SurfacePatch,
  SystemStatsSnapshot,
  SystemTopic,
  UINode,
  WindowsSnapshot,
} from "./protocol";

const EVENT_PROPS = new Set([
  "onClick",
  "onRightClick",
  "onScroll",
  "onHoverStart",
  "onHoverEnd",
  "onChange",
  "onCommit",
  "onSubmit",
  "onEscape",
  "onFocus",
  "onBlur",
  "onClickOutside",
]);
const INHERITED_TEXT_PROPS = ["color", "font", "size", "weight", "letterSpacing", "textAlign"] as const;
const SURFACE_CONTAINER_PROPS = new Set([
  "padding",
  "paddingX",
  "paddingY",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "gap",
  "align",
  "justify",
  "gradient",
  "gradientDirection",
  "opacity",
]);
const STRUCTURAL_TAGS = new Set(["surface", "widget-scope"]);
const NODE_TAGS = new Set<string>(NODE_TYPES);
const INHERITED_TEXT_SET = new Set<string>(INHERITED_TEXT_PROPS);
const CONTAINER_TAGS = new Set(["surface", "row", "column", "box", "stack"]);

type Cleanup = void | (() => void);
type EventHandler = (value?: any) => void;
export type ControlHandler = (args: string[]) => string | void | Promise<string | void>;
export type Send = (message: RuntimeMessage) => void;

interface StructuralNode {
  __structural: true;
  type: string;
  key?: string | number;
  props: Record<string, any>;
  children: RenderNode[];
}

type RenderNode = StructuralNode | UINode;

interface EffectHook {
  deps?: unknown[];
  cleanup?: Cleanup;
  pending?: { effect: () => Cleanup; deps?: unknown[] };
}

interface Instance {
  path: string;
  hooks: any[];
  effects: EffectHook[];
  parent: Instance | null;
  children: Instance[];
  selfDirty: boolean;
  childDirty: boolean;
  hasCache: boolean;
  lastProps: Record<string, any> | undefined;
  lastKey: string | number | undefined;
  lastInheritedText: Record<string, any> | null;
  lastWidgetScope: string | undefined;
  lastAncestors: CssElementInfo[];
  lastCssVersion: number;
  lastForceEpoch: number;
  lastVNode: Child;
  consumedContexts: Array<{ ctx: Context<any>; value: any }>;
  cachedNodes: RenderNode[];
  cachedHandlers: Array<[string, EventHandler]>;
  cachedProviders: string[];
}

const instances = new Map<string, Instance>();
const providerValues = new Map<string, any>();
let handlers = new Map<string, EventHandler>();
let pendingHandlers: Map<string, EventHandler> | null = null;
let commitHandlers: Array<[string, EventHandler]> = [];
let commitProviders: string[] = [];
const controls = new Map<string, { current: ControlHandler }>();
const systemListeners = new Map<string, Set<(value: any) => void>>();
const systemCache = new Map<string, any>();
let lastSubscribedTopics = "";
const hotkeyHandlers = new Map<string, { owner: object; fn: () => void }[]>();
const hotkeyErrorListeners = new Set<(errors: HotkeyError[]) => void>();
let currentHotkeyErrors: HotkeyError[] = [];
let lastSentHotkeys = "[]";
let pendingEventAck = 0;
let menuBar: { menuBarIcon: boolean; themes: MenuBarTheme[]; windowManagers?: MenuBarTheme[] } = {
  menuBarIcon: true,
  themes: [],
};
let lastSentMenuBar = "";
let lastSentFullscreen = false;
const componentIds = new WeakMap<ComponentFn, number>();
const visited = new Set<string>();
const visitedProviders = new Set<string>();
const ancestorStack: CssElementInfo[] = [];
const reportedWidgetProblems = new Map<string, string>();

let nextComponentId = 0;
let forceEpoch = 0;
let commitCssVersion = 0;
let root: { vnode: VNode; send: Send } | null = null;
let currentInstance: Instance | null = null;
let currentParentInstance: Instance | null = null;
let currentWidgetScope: string | undefined = undefined;
let hookIndex = 0;
let effectIndex = 0;
let scheduled = false;
let lastSurfaces: SurfaceDescriptor[] | null = null;
let hasSentInitialCommit = false;

let timeFmt: Intl.DateTimeFormat | null = null;
let timeSecFmt: Intl.DateTimeFormat | null = null;
let weekdayFmt: Intl.DateTimeFormat | null = null;
let dateFmt: Intl.DateTimeFormat | null = null;
let cachedMinuteKey = -1;
let cachedMinuteTime = "";
let cachedMinuteWeekday = "";
let cachedMinuteDate = "";
let cachedSecondKey = -1;
let cachedSecondTime = "";

function syncMinuteBucket(now: Date) {
  const minuteKey = Math.floor(now.getTime() / 60000);
  if (minuteKey !== cachedMinuteKey) {
    cachedMinuteKey = minuteKey;
    cachedMinuteTime = "";
    cachedMinuteWeekday = "";
    cachedMinuteDate = "";
  }
}

function formatTime(now: Date): string {
  syncMinuteBucket(now);
  if (!cachedMinuteTime) {
    timeFmt ??= new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
    cachedMinuteTime = timeFmt.format(now);
  }
  return cachedMinuteTime;
}

function formatTimeWithSeconds(now: Date): string {
  const secKey = Math.floor(now.getTime() / 1000);
  if (secKey !== cachedSecondKey) {
    cachedSecondKey = secKey;
    timeSecFmt ??= new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    cachedSecondTime = timeSecFmt.format(now);
  }
  return cachedSecondTime;
}

function formatWeekday(now: Date): string {
  syncMinuteBucket(now);
  if (!cachedMinuteWeekday) {
    weekdayFmt ??= new Intl.DateTimeFormat(undefined, { weekday: "long" });
    cachedMinuteWeekday = weekdayFmt.format(now);
  }
  return cachedMinuteWeekday;
}

function formatDate(now: Date): string {
  syncMinuteBucket(now);
  if (!cachedMinuteDate) {
    dateFmt ??= new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });
    cachedMinuteDate = dateFmt.format(now);
  }
  return cachedMinuteDate;
}

export function getCurrentWidgetId(): string | undefined {
  return currentWidgetScope;
}

export function getCurrentAncestors(): CssElementInfo[] {
  return ancestorStack;
}

export function sendToHost(message: RuntimeMessage) {
  process.stdout.write(JSON.stringify(message) + "\n");
}

function scheduleRender() {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    commit();
  });
}

export function forceCommit() {
  forceEpoch++;
  commit();
}

function markInstanceDirty(inst: Instance) {
  inst.selfDirty = true;
  let parent = inst.parent;
  while (parent && !parent.childDirty) {
    parent.childDirty = true;
    parent = parent.parent;
  }
}

function shallowEqualRecord(a: Record<string, any> | null | undefined, b: Record<string, any> | null | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  let aCount = 0;
  for (const k in a) {
    aCount++;
    if (!Object.is(a[k], b[k])) return false;
  }
  let bCount = 0;
  for (const _ in b) bCount++;
  return aCount === bCount;
}

function sameAncestors(previous: CssElementInfo[], next: CssElementInfo[]): boolean {
  if (previous.length !== next.length) return false;
  for (let i = 0; i < next.length; i++) {
    const before = previous[i]!;
    const after = next[i]!;
    if (before.tag !== after.tag || before.id !== after.id) return false;
    if (before.classes.join(" ") !== after.classes.join(" ")) return false;
  }
  return true;
}

function contextsChanged(inst: Instance): boolean {
  const list = inst.consumedContexts;
  for (let i = 0; i < list.length; i++) {
    const entry = list[i]!;
    const stack = entry.ctx._stack;
    const current = stack.length > 0 ? stack[stack.length - 1]! : entry.ctx.defaultValue;
    if (!Object.is(entry.value, current)) return true;
  }
  return false;
}

function markSubtreeVisited(inst: Instance) {
  visited.add(inst.path);
  for (let i = 0; i < inst.children.length; i++) {
    markSubtreeVisited(inst.children[i]!);
  }
}

function useHook<T>(create: () => T): T {
  if (!currentInstance) throw new Error("Hooks can only be called while a component renders");
  const { hooks } = currentInstance;
  if (hookIndex === hooks.length) hooks.push(create());
  return hooks[hookIndex++];
}

function depsChanged(previous: unknown[] | undefined, next: unknown[] | undefined) {
  if (!previous || !next || previous.length !== next.length) return true;
  for (let i = 0; i < next.length; i++) {
    if (!Object.is(next[i], previous[i])) return true;
  }
  return false;
}

export function useState<T>(initial: T | (() => T)) {
  const state = useHook(() => {
    const owner = currentInstance!;
    const cell = {
      value: typeof initial === "function" ? (initial as () => T)() : initial,
      set(next: T | ((previous: T) => T)) {
        const value = typeof next === "function" ? (next as (previous: T) => T)(cell.value) : next;
        if (Object.is(value, cell.value)) return;
        cell.value = value;
        markInstanceDirty(owner);
        scheduleRender();
      },
    };
    return cell;
  });
  return [state.value, state.set] as const;
}

export function useEffect(effect: () => Cleanup, deps?: unknown[]) {
  const hook = (currentInstance!.effects[effectIndex++] ??= {});
  hook.pending = depsChanged(hook.deps, deps) ? { effect, deps } : undefined;
}

export function useMemo<T>(factory: () => T, deps: unknown[]): T {
  const memo = useHook(() => ({ deps, value: factory() }));
  if (depsChanged(memo.deps, deps)) {
    memo.deps = deps;
    memo.value = factory();
  }
  return memo.value;
}

export function useRef<T>(initial: T) {
  return useHook(() => ({ current: initial }));
}

export function useCallback<T extends (...args: any[]) => unknown>(callback: T, deps: unknown[]): T {
  return useMemo(() => callback, deps);
}

export function useInterval(callback: () => void, intervalMs: number | null) {
  const latest = useRef(callback);
  latest.current = callback;
  useEffect(() => {
    if (intervalMs === null) return;
    const timer = setInterval(() => latest.current(), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
}

export function useClock(intervalMs = 1000) {
  const [now, setNow] = useState(() => new Date());
  useInterval(() => {
    const next = new Date();
    setNow((previous) =>
      Math.floor(previous.getTime() / intervalMs) === Math.floor(next.getTime() / intervalMs) ? previous : next,
    );
  }, Math.min(intervalMs, 1000));
  return {
    now,
    get time() {
      return formatTime(now);
    },
    get timeWithSeconds() {
      return formatTimeWithSeconds(now);
    },
    get weekday() {
      return formatWeekday(now);
    },
    get date() {
      return formatDate(now);
    },
  };
}

export function useCommand(command: string, intervalMs?: number) {
  const [result, setResult] = useState({
    stdout: "",
    stderr: "",
    exitCode: null as number | null,
    loading: true,
  });
  const running = useRef<ReturnType<typeof Bun.spawn> | null>(null);

  const refresh = useCallback(async () => {
    running.current?.kill();
    let child: ReturnType<typeof Bun.spawn>;
    try {
      child = Bun.spawn(["/bin/sh", "-c", command], { stdout: "pipe", stderr: "pipe" });
    } catch {
      running.current = null;
      return;
    }
    running.current = child;
    try {
      const [stdout, stderr, exitCode] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ]);
      if (running.current !== child) return;
      running.current = null;
      setResult((previous) => {
        const next = { stdout, stderr, exitCode, loading: false };
        return shallowEqualRecord(previous, next) ? previous : next;
      });
    } catch {
      if (running.current === child) running.current = null;
    }
  }, [command]);

  useEffect(() => {
    refresh();
    const timer = intervalMs
      ? setInterval(() => {
          if (!running.current) refresh();
        }, intervalMs)
      : undefined;
    return () => {
      clearInterval(timer);
      running.current?.kill();
      running.current = null;
    };
  }, [refresh, intervalMs]);

  return { ...result, refresh };
}

export function useControl(surfaceId: string, handler: ControlHandler) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    controls.set(surfaceId, latest);
    return () => {
      if (controls.get(surfaceId) === latest) controls.delete(surfaceId);
    };
  }, [surfaceId]);
}

export function useHotkeys(bindings: Record<string, () => void>) {
  const latest = useRef(bindings);
  latest.current = bindings;
  const hotkeys = Object.keys(bindings);
  useEffect(() => {
    for (const hotkey of hotkeys) {
      const stack = hotkeyHandlers.get(hotkey) ?? [];
      stack.push({ owner: latest, fn: () => latest.current[hotkey]?.() });
      hotkeyHandlers.set(hotkey, stack);
    }
    return () => {
      for (const hotkey of hotkeys) {
        const stack = hotkeyHandlers.get(hotkey);
        if (!stack) continue;
        const remaining = stack.filter((entry) => entry.owner !== latest);
        if (remaining.length > 0) hotkeyHandlers.set(hotkey, remaining);
        else hotkeyHandlers.delete(hotkey);
      }
    };
  }, [JSON.stringify(hotkeys)]);
}

export function useHotkeyErrors(): HotkeyError[] {
  const [errors, setErrors] = useState<HotkeyError[]>(() => currentHotkeyErrors);
  useEffect(() => {
    hotkeyErrorListeners.add(setErrors);
    setErrors((prev) => (deepEqual(prev, currentHotkeyErrors) ? prev : currentHotkeyErrors));
    return () => {
      hotkeyErrorListeners.delete(setErrors);
    };
  }, []);
  return errors;
}

export function setMenuBar(changes: Partial<typeof menuBar>) {
  menuBar = { ...menuBar, ...changes };
  if (hasSentInitialCommit) syncMenuBar();
}

export function setWindowManagerFullscreen(fullscreen: boolean) {
  if (!root || fullscreen === lastSentFullscreen) return;
  lastSentFullscreen = fullscreen;
  root.send({ type: "fullscreen", fullscreen });
}

function syncMenuBar() {
  if (!root) return;
  const payload =
    menuBar.menuBarIcon && menuBar.windowManagers && menuBar.windowManagers.length > 0
      ? { type: "menuBar" as const, menuBarIcon: true, themes: menuBar.themes, windowManagers: menuBar.windowManagers }
      : { type: "menuBar" as const, menuBarIcon: menuBar.menuBarIcon, themes: menuBar.themes };
  const key = JSON.stringify(payload);
  if (key === lastSentMenuBar) return;
  lastSentMenuBar = key;
  root.send(payload);
}

function syncHotkeys() {
  if (!root) return;
  const hotkeys = [...hotkeyHandlers.keys()].sort();
  const key = JSON.stringify(hotkeys);
  if (key === lastSentHotkeys) return;
  lastSentHotkeys = key;
  root.send({ type: "hotkeys", hotkeys });
}

function syncSubscriptions() {
  if (!root) return;
  const topics: string[] = [];
  for (const [topic, set] of systemListeners) {
    if (set.size > 0) topics.push(topic);
  }
  topics.sort();
  const key = topics.join(",");
  if (key === lastSubscribedTopics) return;
  lastSubscribedTopics = key;
  root.send({ type: "subscribe", topics });
}

export interface Context<T> {
  Provider: ComponentFn<{ value: T; children?: Child }>;
  defaultValue: T;
  _stack: T[];
}

export function createContext<T>(defaultValue: T): Context<T> {
  const stack: T[] = [];
  const Provider: ComponentFn<{ value: T; children?: Child }> = (props) =>
    jsx("context-provider", { _ctx: ctx, value: props.value, children: props.children });
  (Provider as any).__stateless = true;
  const ctx: Context<T> = { Provider, defaultValue, _stack: stack };
  return ctx;
}

export function useContext<T>(ctx: Context<T>): T {
  const stack = ctx._stack;
  const value = stack.length > 0 ? stack[stack.length - 1]! : ctx.defaultValue;
  if (currentInstance) {
    currentInstance.consumedContexts.push({ ctx, value });
  }
  return value;
}

export interface FileSnapshot {
  content: string | null;
  exists: boolean;
  error: string | null;
}

function expandHomePath(raw: string): string {
  return raw.startsWith("~/") ? resolve(homedir(), raw.slice(2)) : resolve(raw);
}

function readFileSnapshot(fullPath: string): FileSnapshot {
  if (!existsSync(fullPath)) {
    return { content: null, exists: false, error: null };
  }
  try {
    return { content: readFileSync(fullPath, "utf8"), exists: true, error: null };
  } catch (error) {
    return { content: null, exists: true, error: String(error) };
  }
}

export function useFile(path: string): FileSnapshot {
  const fullPath = expandHomePath(path);
  const [snapshot, setSnapshot] = useState<FileSnapshot>(() => readFileSnapshot(fullPath));

  useEffect(() => {
    const refresh = () => {
      const next = readFileSnapshot(fullPath);
      setSnapshot((prev) =>
        prev.content === next.content && prev.exists === next.exists && prev.error === next.error ? prev : next,
      );
    };
    refresh();
    const dir = dirname(fullPath);
    const targetName = basename(fullPath);
    if (!existsSync(dir)) return;
    let watcher: ReturnType<typeof watch> | undefined;
    try {
      watcher = watch(dir, (_event: string, filename: string | null) => {
        if (!filename || filename === targetName) refresh();
      });
    } catch {
      return;
    }
    return () => watcher?.close();
  }, [fullPath]);

  return snapshot;
}

function useSystemTopic<T>(topic: SystemTopic, initial: T): T {
  const [value, setValue] = useState<T>(() => (systemCache.get(topic) as T | undefined) ?? initial);
  useEffect(() => {
    let set = systemListeners.get(topic);
    if (!set) {
      set = new Set();
      systemListeners.set(topic, set);
    }
    set.add(setValue);
    if (systemCache.has(topic)) {
      setValue(systemCache.get(topic) as T);
    }
    return () => {
      set?.delete(setValue);
    };
  }, [topic]);
  return value;
}

export function useFrontApp(): FrontAppSnapshot {
  return useSystemTopic("frontApp", { name: "", bundleId: "" });
}

export function useBattery(): BatterySnapshot {
  return useSystemTopic("battery", {
    percent: 100,
    charging: false,
    pluggedIn: true,
    lowPowerMode: false,
    hasBattery: true,
  });
}

export function useSystemStats(): SystemStatsSnapshot {
  return useSystemTopic("system", {
    cpu: 0,
    memoryUsedGB: 0,
    memoryTotalGB: 0,
    memoryPercent: 0,
  });
}

export function useScreen(): ScreenSnapshot {
  return useSystemTopic("screen", {
    width: 1470,
    height: 956,
    visibleWidth: 1470,
    visibleHeight: 924,
    scale: 2,
    hasNotch: false,
    notchWidth: 179,
    notchHeight: 32,
    notchCenterX: 735,
    menuBarHeight: 32,
    displays: [],
  });
}

export function useSpaces(): SpaceSnapshot[] {
  return useSystemTopic<SpaceSnapshot[]>("spaces", []);
}

export function useDisk(): DiskSnapshot {
  return useSystemTopic("disk", {
    path: "/",
    totalGB: 0,
    usedGB: 0,
    freeGB: 0,
    usedPercent: 0,
  });
}

export function useNetwork(): NetworkSnapshot {
  return useSystemTopic("network", {
    connected: false,
    interfaceType: "none",
    interfaceName: "",
    ip: "",
    isExpensive: false,
    isConstrained: false,
  });
}

export function useAudio(): AudioSnapshot {
  return useSystemTopic("audio", {
    volume: 0,
    muted: false,
    deviceName: "",
  });
}

export function useAppearance(): AppearanceSnapshot {
  return useSystemTopic("appearance", {
    dark: true,
    accentColor: "#007aff",
  });
}

export function useWindows(): WindowsSnapshot {
  return useSystemTopic("windows", { trusted: true, apps: [] });
}

export function useControls(): ControlsSnapshot | null {
  return useSystemTopic<ControlsSnapshot | null>("controls", null);
}

export function sendMessage(message: RuntimeMessage) {
  (root?.send ?? sendToHost)(message);
}

function componentId(component: ComponentFn) {
  let id = componentIds.get(component);
  if (id === undefined) {
    id = nextComponentId++;
    componentIds.set(component, id);
  }
  return id;
}

function makeImplicitTextNode(text: string, inherited: Record<string, any> | null, cssActive: boolean): UINode {
  const node: Record<string, any> = {
    type: "text",
    size: 13,
    weight: "medium",
    tabular: true,
  };
  if (inherited) {
    for (const k in inherited) {
      if (inherited[k] !== undefined) node[k] = inherited[k];
    }
  }
  if (cssActive) {
    const css = resolveCssForNode("text", undefined, undefined, ancestorStack);
    for (const k in css) {
      if (css[k] !== undefined) node[k] = css[k];
    }
  }
  node.text = text;
  return node as UINode;
}

function extractInheritedText(source: Record<string, any>, base: Record<string, any> | null): Record<string, any> | null {
  let next: Record<string, any> | null = null;
  for (let i = 0; i < INHERITED_TEXT_PROPS.length; i++) {
    const key = INHERITED_TEXT_PROPS[i]!;
    if (source[key] !== undefined) {
      if (!next) next = base ? { ...base } : {};
      next[key] = source[key];
    }
  }
  return next ?? base;
}

function renderChildrenList(
  items: Child[],
  path: string,
  inherited: Record<string, any> | null,
  cssActive: boolean,
  contextDirty: boolean,
  widgetScope: string | undefined,
  out: RenderNode[],
) {
  let textBuf = "";
  let hasElements = false;

  const flushText = () => {
    if (!textBuf) return;
    const text = hasElements ? textBuf.trim() : textBuf;
    textBuf = "";
    if (!text) return;
    out.push(makeImplicitTextNode(text, inherited, cssActive));
  };

  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (item === null || item === undefined || typeof item === "boolean") continue;
    if (typeof item === "string" || typeof item === "number") {
      textBuf += String(item);
      continue;
    }
    if (Array.isArray(item)) {
      hasElements = true;
      flushText();
      renderChildrenList(item, `${path}/${index}`, inherited, cssActive, contextDirty, widgetScope, out);
      continue;
    }
    hasElements = true;
    flushText();
    const key = item.key;
    renderChildInto(
      item,
      `${path}/${key === undefined ? index : `key=${key}`}`,
      undefined,
      inherited,
      cssActive,
      contextDirty,
      widgetScope,
      out,
    );
  }
  flushText();
}

function renderChildInto(
  child: Child,
  path: string,
  inheritedKey: string | number | undefined,
  inheritedText: Record<string, any> | null,
  cssActive: boolean,
  contextDirty: boolean,
  widgetScope: string | undefined,
  out: RenderNode[],
) {
  if (child === null || child === undefined || typeof child === "boolean") return;
  if (Array.isArray(child)) {
    renderChildrenList(child, path, inheritedText, cssActive, contextDirty, widgetScope, out);
    return;
  }
  if (typeof child !== "object") {
    const text = String(child);
    if (text) out.push(makeImplicitTextNode(text, inheritedText, cssActive));
    return;
  }

  const { type, props } = child;
  const key = child.key ?? inheritedKey;

  if (typeof type === "function") {
    if ((type as any).__stateless) {
      renderChildInto(type(props), path, key, inheritedText, cssActive, contextDirty, widgetScope, out);
      return;
    }
    const instancePath = `${path}:${componentId(type)}:${child.key ?? ""}`;
    let instance = instances.get(instancePath);
    if (!instance) {
      instance = {
        path: instancePath,
        hooks: [],
        effects: [],
        parent: currentParentInstance,
        children: [],
        selfDirty: true,
        childDirty: false,
        hasCache: false,
        lastProps: undefined,
        lastKey: undefined,
        lastInheritedText: null,
        lastWidgetScope: undefined,
        lastAncestors: [],
        lastCssVersion: -1,
        lastForceEpoch: -1,
        lastVNode: null,
        consumedContexts: [],
        cachedNodes: [],
        cachedHandlers: [],
        cachedProviders: [],
      };
      instances.set(instancePath, instance);
    }
    instance.parent = currentParentInstance;
    currentParentInstance?.children.push(instance);

    const canReuse =
      instance.hasCache &&
      !instance.selfDirty &&
      instance.lastForceEpoch === forceEpoch &&
      instance.lastCssVersion === commitCssVersion &&
      instance.lastKey === key &&
      instance.lastWidgetScope === widgetScope &&
      (!cssActive || sameAncestors(instance.lastAncestors, ancestorStack)) &&
      shallowEqualRecord(instance.lastProps, props) &&
      shallowEqualRecord(instance.lastInheritedText, inheritedText) &&
      !contextsChanged(instance);

    if (canReuse && !instance.childDirty && !contextDirty) {
      markSubtreeVisited(instance);
      const cached = instance.cachedNodes;
      for (let i = 0; i < cached.length; i++) out.push(cached[i]!);
      const activeHandlers = pendingHandlers ?? handlers;
      const savedHandlers = instance.cachedHandlers;
      for (let i = 0; i < savedHandlers.length; i++) {
        const pair = savedHandlers[i]!;
        activeHandlers.set(pair[0], pair[1]);
        commitHandlers.push(pair);
      }
      const savedProviders = instance.cachedProviders;
      for (let i = 0; i < savedProviders.length; i++) {
        const p = savedProviders[i]!;
        visitedProviders.add(p);
        commitProviders.push(p);
      }
      return;
    }

    visited.add(instancePath);
    const prevParent = currentParentInstance;
    currentParentInstance = instance;
    instance.children.length = 0;

    let output: Child;
    const outStart = out.length;
    const handlerStart = commitHandlers.length;
    const providerStart = commitProviders.length;
    try {
      if (canReuse) {
        output = instance.lastVNode;
      } else {
        const previousInstance = currentInstance;
        const previousHookIndex = hookIndex;
        const previousEffectIndex = effectIndex;
        currentInstance = instance;
        hookIndex = 0;
        effectIndex = 0;
        instance.consumedContexts.length = 0;
        try {
          output = type(props);
        } finally {
          currentInstance = previousInstance;
          hookIndex = previousHookIndex;
          effectIndex = previousEffectIndex;
        }
        commitCssVersion = getCssVersion();
      }
      renderChildInto(output, instancePath, key, inheritedText, cssActive || hasCssRules(), contextDirty, widgetScope, out);
    } finally {
      currentParentInstance = prevParent;
    }

    instance.selfDirty = false;
    instance.childDirty = false;
    instance.hasCache = true;
    instance.lastProps = props;
    instance.lastKey = key;
    instance.lastInheritedText = inheritedText;
    instance.lastWidgetScope = widgetScope;
    instance.lastAncestors = ancestorStack.slice();
    instance.lastCssVersion = commitCssVersion;
    instance.lastForceEpoch = forceEpoch;
    instance.lastVNode = output;
    instance.cachedNodes = out.slice(outStart);
    instance.cachedHandlers = commitHandlers.slice(handlerStart);
    instance.cachedProviders = commitProviders.slice(providerStart);
    return;
  }

  if (type === Fragment) {
    renderChildInto(props.children, path, undefined, inheritedText, cssActive, contextDirty, widgetScope, out);
    return;
  }

  const tag = String(type);
  if (tag === "context-provider") {
    const ctx = props._ctx as Context<any>;
    visitedProviders.add(path);
    commitProviders.push(path);
    const valChanged = !providerValues.has(path) || !Object.is(providerValues.get(path), props.value);
    providerValues.set(path, props.value);
    ctx._stack.push(props.value);
    try {
      renderChildInto(
        props.children,
        path,
        inheritedKey,
        inheritedText,
        cssActive,
        contextDirty || valChanged,
        widgetScope,
        out,
      );
    } finally {
      ctx._stack.pop();
    }
    return;
  }
  if (tag === "widget-scope") {
    const scopeName: string = props.name;
    const contentPath = `${path}:widget:${scopeName}`;
    const renderInScope = (content: Child, renderPath: string) => {
      const nodes: RenderNode[] = [];
      renderChildInto(content, renderPath, undefined, inheritedText, cssActive, contextDirty, scopeName, nodes);
      return nodes;
    };
    const previousScope = currentWidgetScope;
    currentWidgetScope = scopeName;
    let children: RenderNode[];
    try {
      children = renderInScope(props.children, contentPath);
      if (children.length > 0 && !children.some(containsSurface)) {
        const content = jsx("widget-content", { path: contentPath, children: props.children });
        children = renderInScope(jsx(props.frame, { children: content }), `${contentPath}:frame`);
      }
      reportedWidgetProblems.delete(scopeName);
    } catch (thrown) {
      const { message, stack } = thrown instanceof Error ? thrown : new Error(String(thrown));
      if (reportedWidgetProblems.get(scopeName) !== message) {
        reportedWidgetProblems.set(scopeName, message);
        root!.send({ type: "log", level: "warn", message: `Widget '${scopeName}' failed: ${stack}` });
      }
      children = renderInScope(jsx(props.problem, { name: scopeName, message }), `${contentPath}:problem`);
    } finally {
      currentWidgetScope = previousScope;
    }
    out.push({ __structural: true, type: "widget-scope", key, props: { name: scopeName }, children });
    return;
  }
  if (tag === "widget-content") {
    renderChildInto(props.children, props.path, undefined, inheritedText, cssActive, contextDirty, widgetScope, out);
    return;
  }
  if (tag !== "surface" && !NODE_TAGS.has(tag)) {
    throw new Error(`<${tag}> isn't a quickzsh component. Use Row, Column, Box or Text.`);
  }

  const hostPath = `${path}:${tag}`;
  const isStructural = STRUCTURAL_TAGS.has(tag);
  const effectiveId = props.id ?? (tag === "surface" ? widgetScope : undefined);

  let rawClassName: string | undefined;
  let parsedClasses: string[] | undefined;
  let cssProps: Record<string, any> | null = null;
  if (cssActive) {
    const c1 = props.class;
    const c2 = props.className;
    rawClassName = c1 && c2 ? `${c1} ${c2}` : c1 || c2 || undefined;
    parsedClasses = splitClassList(rawClassName);
    cssProps = resolveCssForNode(tag, effectiveId, undefined, ancestorStack, parsedClasses);
  }

  const isContainer = CONTAINER_TAGS.has(tag);
  let nextInheritedText = inheritedText;
  let inheritedCloned = false;

  const target: Record<string, any> = isStructural ? {} : { type: tag };
  if (!isStructural && key !== undefined) target.key = String(key);

  if (inheritedText && (tag === "text" || tag === "marquee" || tag === "text-input")) {
    for (const k in inheritedText) {
      if (inheritedText[k] !== undefined) target[k] = inheritedText[k];
    }
  }
  if (cssProps) {
    for (const name in cssProps) {
      const value = cssProps[name];
      if (value === undefined) continue;
      if (isContainer && INHERITED_TEXT_SET.has(name)) {
        if (!inheritedCloned) {
          nextInheritedText = nextInheritedText ? { ...nextInheritedText } : {};
          inheritedCloned = true;
        }
        nextInheritedText![name] = value;
      } else {
        target[name] = value;
      }
    }
  }
  const activeHandlers = pendingHandlers ?? handlers;
  for (const name in props) {
    if (name === "children" || name === "key" || name === "class" || name === "className") continue;
    const value = props[name];
    if (value === undefined) continue;
    if (EVENT_PROPS.has(name)) {
      const handlerId = `${hostPath}:${name}`;
      activeHandlers.set(handlerId, value as EventHandler);
      commitHandlers.push([handlerId, value as EventHandler]);
      target[name] = handlerId;
    } else if (isContainer && INHERITED_TEXT_SET.has(name)) {
      if (!inheritedCloned) {
        nextInheritedText = nextInheritedText ? { ...nextInheritedText } : {};
        inheritedCloned = true;
      }
      nextInheritedText![name] = value;
    } else if ((name === "hover" || name === "press") && target[name] && typeof value === "object") {
      target[name] = { ...target[name], ...value };
    } else {
      target[name] = value;
    }
  }

  if (!isContainer && tag !== "text" && tag !== "marquee" && tag !== "text-input") {
    nextInheritedText = extractInheritedText(target, nextInheritedText);
  }

  const rawChildren = props.children;
  if (rawChildren === undefined || rawChildren === null || typeof rawChildren === "boolean") {
    if (isStructural) {
      out.push({ __structural: true, type: tag, key, props: target, children: [] });
    } else {
      out.push(target as UINode);
    }
    return;
  }

  if (cssActive) {
    ancestorStack.push({ tag: tag.toLowerCase(), id: effectiveId, classes: parsedClasses! });
  }
  const children: RenderNode[] = [];
  try {
    renderChildInto(rawChildren, hostPath, undefined, nextInheritedText, cssActive, contextDirty, widgetScope, children);
  } finally {
    if (cssActive) ancestorStack.pop();
  }

  if (isStructural) {
    out.push({ __structural: true, type: tag, key, props: target, children });
  } else {
    if (children.length > 0) target.children = children;
    out.push(target as UINode);
  }
}

function containsSurface(node: RenderNode): boolean {
  if ("__structural" in node && node.type === "surface") return true;
  return node.children !== undefined && (node.children as RenderNode[]).some(containsSurface);
}

function toRoot(nodes: RenderNode[]): UINode | undefined {
  if (nodes.length === 0) return undefined;
  if (nodes.length === 1) {
    const only = nodes[0] as UINode;
    const positioned =
      only.position === "absolute" ||
      only.x !== undefined ||
      only.y !== undefined ||
      only.left !== undefined ||
      only.top !== undefined ||
      only.right !== undefined ||
      only.bottom !== undefined;
    if (!positioned) return only;
    return { type: "box", children: [only] };
  }
  return { type: "column", children: nodes as UINode[] };
}

function collectSurfaces(
  nodes: RenderNode[],
  scope: string | undefined,
  usedIds: Set<string>,
  out: SurfaceDescriptor[],
) {
  const allocateId = (explicitId?: string): string => {
    const base = explicitId || scope || "surface";
    if (!usedIds.has(base)) {
      usedIds.add(base);
      return base;
    }
    let idx = 2;
    while (usedIds.has(`${base}-${idx}`)) idx++;
    const next = `${base}-${idx}`;
    usedIds.add(next);
    return next;
  };

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]!;
    if (!("__structural" in node)) {
      if (node.children) collectSurfaces(node.children, scope, usedIds, out);
      continue;
    }
    if (node.type === "widget-scope") {
      collectSurfaces(node.children, String(node.props.name ?? ""), usedIds, out);
      continue;
    }
    if (node.type === "surface") {
      const rest = node.props;
      const surfaceId = allocateId(rest.id);
      const kitOwned = rest.__kitOwnedContainer;
      const surface: Record<string, any> = {};
      const container: Record<string, any> = {};
      let hasContainer = false;
      for (const key in rest) {
        if (key === "id" || key === "__kitOwnedContainer") continue;
        const value = rest[key];
        if (value === undefined) continue;
        if (SURFACE_CONTAINER_PROPS.has(key)) {
          if (!kitOwned) {
            container[key] = value;
            hasContainer = true;
          }
        } else if (isSurfaceCssKey(key) || key === "onClickOutside") {
          if (key === "blur" && value === "") continue;
          surface[key] = value;
        }
      }
      const rootNode = hasContainer
        ? ({
            type: "column",
            ...container,
            ...(node.children.length > 0 ? { children: node.children as UINode[] } : {}),
          } as UINode)
        : toRoot(node.children);
      out.push({ kind: "surface", id: surfaceId, surface, root: rootNode });
      continue;
    }
    collectSurfaces(node.children, scope, usedIds, out);
  }
}

function deepEqual(a: any, b: any): boolean {
  if (a === b) return true;
  if (a == null || b == null || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (Array.isArray(b)) return false;
  let aCount = 0;
  for (const k in a) {
    if (a[k] === undefined) continue;
    aCount++;
    if (!deepEqual(a[k], b[k])) return false;
  }
  let bCount = 0;
  for (const k in b) {
    if (b[k] !== undefined) bCount++;
  }
  return aCount === bCount;
}

function diffNodes(prev: UINode, next: UINode, path: number[], ops: NodePatch[], maxOps: number): boolean {
  if (prev === next) return true;
  if (prev.type !== next.type) {
    ops.push({ path: path.slice(), replace: next });
    return ops.length <= maxOps;
  }

  const prevChildren = prev.children;
  const nextChildren = next.children;
  const prevLen = prevChildren ? prevChildren.length : 0;
  const nextLen = nextChildren ? nextChildren.length : 0;
  if (prevLen !== nextLen) {
    ops.push({ path: path.slice(), replace: next });
    return ops.length <= maxOps;
  }

  let set: Record<string, any> | null = null;
  let del: string[] | null = null;
  for (const k in next) {
    if (k === "children") continue;
    const nv = (next as any)[k];
    const pv = (prev as any)[k];
    if (nv === pv) continue;
    if (nv === undefined) {
      if (pv !== undefined) (del ??= []).push(k);
    } else if (!deepEqual(pv, nv)) {
      (set ??= {})[k] = nv;
    }
  }
  for (const k in prev) {
    if (k === "children") continue;
    if ((prev as any)[k] !== undefined && (next as any)[k] === undefined) {
      if (!del || !del.includes(k)) (del ??= []).push(k);
    }
  }

  if (set || del) {
    const op: NodePatch = { path: path.slice() };
    if (set) op.set = set;
    if (del) op.del = del;
    ops.push(op);
    if (ops.length > maxOps) return false;
  }

  if (prevLen > 0) {
    for (let i = 0; i < prevLen; i++) {
      path.push(i);
      const ok = diffNodes(prevChildren![i]!, nextChildren![i]!, path, ops, maxOps);
      path.pop();
      if (!ok) return false;
    }
  }
  return true;
}

function buildPatchMessage(
  prev: SurfaceDescriptor[],
  next: SurfaceDescriptor[],
): Extract<RuntimeMessage, { type: "patch" }> | null {
  const prevMap = new Map<string, SurfaceDescriptor>();
  for (let i = 0; i < prev.length; i++) prevMap.set(prev[i]!.id, prev[i]!);

  const nextIds = new Set<string>();
  const order: string[] = [];
  const replace: SurfaceDescriptor[] = [];
  const patches: SurfacePatch[] = [];
  let orderChanged = prev.length !== next.length;

  for (let i = 0; i < next.length; i++) {
    const s = next[i]!;
    order.push(s.id);
    nextIds.add(s.id);
    if (!orderChanged && prev[i]!.id !== s.id) orderChanged = true;

    const old = prevMap.get(s.id);
    if (!old) {
      replace.push(s);
      continue;
    }
    if (!deepEqual(old.surface, s.surface)) {
      replace.push(s);
      continue;
    }
    if (!old.root && !s.root) continue;
    if (!old.root || !s.root) {
      replace.push(s);
      continue;
    }
    const ops: NodePatch[] = [];
    const path: number[] = [];
    if (!diffNodes(old.root, s.root, path, ops, 64)) {
      replace.push(s);
    } else if (ops.length > 0) {
      patches.push({ id: s.id, ops });
    }
  }

  const remove: string[] = [];
  for (let i = 0; i < prev.length; i++) {
    const id = prev[i]!.id;
    if (!nextIds.has(id)) remove.push(id);
  }

  if (!orderChanged && remove.length === 0 && replace.length === 0 && patches.length === 0) {
    return null;
  }

  const msg: Extract<RuntimeMessage, { type: "patch" }> = { type: "patch", order };
  if (remove.length > 0) msg.remove = remove;
  if (replace.length > 0) msg.replace = replace;
  if (patches.length > 0) msg.patches = patches;
  return msg;
}

function commit() {
  if (!root) return;
  visited.clear();
  visitedProviders.clear();
  ancestorStack.length = 0;
  commitHandlers = [];
  commitProviders = [];
  const nextHandlers = new Map<string, EventHandler>();
  pendingHandlers = nextHandlers;
  const rendered: RenderNode[] = [];
  const surfaces: SurfaceDescriptor[] = [];
  const cssActive = hasCssRules();
  commitCssVersion = getCssVersion();
  try {
    renderChildInto(root.vnode, "root", undefined, null, cssActive, false, undefined, rendered);
    collectSurfaces(rendered, undefined, new Set(), surfaces);
  } finally {
    pendingHandlers = null;
    currentParentInstance = null;
    ancestorStack.length = 0;
    commitHandlers = [];
    commitProviders = [];
  }
  handlers = nextHandlers;

  for (const key of providerValues.keys()) {
    if (!visitedProviders.has(key)) providerValues.delete(key);
  }

  const effects: EffectHook[] = [];
  for (const [path, instance] of instances) {
    if (visited.has(path)) {
      for (let i = 0; i < instance.effects.length; i++) {
        const hook = instance.effects[i]!;
        if (hook.pending) effects.push(hook);
      }
    } else {
      for (let i = 0; i < instance.effects.length; i++) {
        try {
          instance.effects[i]!.cleanup?.();
        } catch (error) {
          console.error(error);
        }
      }
      instances.delete(path);
    }
  }
  for (let i = 0; i < effects.length; i++) {
    try {
      effects[i]!.cleanup?.();
    } catch (error) {
      console.error(error);
    }
  }
  for (let i = 0; i < effects.length; i++) {
    const hook = effects[i]!;
    const { effect, deps } = hook.pending!;
    hook.pending = undefined;
    hook.deps = deps;
    try {
      hook.cleanup = effect();
    } catch (error) {
      hook.cleanup = undefined;
      console.error(error);
    }
  }
  syncSubscriptions();
  syncHotkeys();
  syncMenuBar();

  const eventAck = pendingEventAck;
  pendingEventAck = 0;

  const usePatch = process.env.QUICKZSH_PATCH === "1" && hasSentInitialCommit && lastSurfaces !== null;
  if (usePatch) {
    const patch = buildPatchMessage(lastSurfaces!, surfaces);
    if (!patch) {
      if (eventAck > 0) root.send({ type: "ack", eventAck });
      return;
    }
    if (eventAck > 0) patch.eventAck = eventAck;
    lastSurfaces = surfaces;
    root.send(patch);
    return;
  }

  if (lastSurfaces !== null && deepEqual(lastSurfaces, surfaces)) {
    if (eventAck > 0) root.send({ type: "ack", eventAck });
    return;
  }
  lastSurfaces = surfaces;
  hasSentInitialCommit = true;
  if (root.send === sendToHost) {
    const suffix = eventAck > 0 ? `,"eventAck":${eventAck}` : "";
    process.stdout.write(`{"type":"commit","surfaces":${JSON.stringify(surfaces)}${suffix}}\n`);
  } else {
    root.send(eventAck > 0 ? { type: "commit", surfaces, eventAck } : { type: "commit", surfaces });
  }
}

export function render(vnode: VNode, send: Send = sendToHost) {
  unmount(true);
  root = { vnode, send };
  commit();
}

export function renderTree(vnode: VNode) {
  const commits: SurfaceDescriptor[][] = [];
  render(vnode, (message) => {
    if (message.type === "commit") commits.push(JSON.parse(JSON.stringify(message.surfaces)));
  });
  return {
    commits,
    get surfaces() {
      return commits.at(-1) ?? [];
    },
  };
}

export function unmount(preserveEventAck = false) {
  if (lastSentHotkeys !== "[]") root?.send({ type: "hotkeys", hotkeys: [] });
  lastSentHotkeys = "[]";
  if (!preserveEventAck) pendingEventAck = 0;
  if (lastSentFullscreen) root?.send({ type: "fullscreen", fullscreen: false });
  lastSentFullscreen = false;
  menuBar = { menuBarIcon: true, themes: [] };
  lastSentMenuBar = "";
  root = null;
  lastSurfaces = null;
  hasSentInitialCommit = false;
  for (const instance of instances.values()) {
    for (const hook of instance.effects) {
      try {
        hook.cleanup?.();
      } catch (error) {
        console.error(error);
      }
    }
  }
  instances.clear();
  reportedWidgetProblems.clear();
  providerValues.clear();
  handlers.clear();
  controls.clear();
  hotkeyHandlers.clear();
  hotkeyErrorListeners.clear();
  currentHotkeyErrors = [];
  systemListeners.clear();
  systemCache.clear();
  lastSubscribedTopics = "";
}

export async function handleMessage(message: HostMessage) {
  if (message.type === "event") {
    if (message.eventSeq !== undefined && message.eventSeq > pendingEventAck) {
      pendingEventAck = message.eventSeq;
      scheduleRender();
    }
    handlers.get(message.handlerId!)?.(message.text !== undefined ? message.text : message.value);
  }
  if (message.type === "hotkey") {
    hotkeyHandlers.get(message.hotkey!)?.at(-1)?.fn();
  }
  if (message.type === "hotkeyErrors") {
    const next = message.hotkeyErrors ?? [];
    if (!deepEqual(currentHotkeyErrors, next)) {
      currentHotkeyErrors = next;
      for (const notify of hotkeyErrorListeners) notify(next);
    }
  }
  if (message.type === "system" && message.topic && message.data) {
    const payload = (message.data as Record<string, any>)[message.topic];
    if (payload !== undefined) {
      if (systemCache.has(message.topic) && deepEqual(systemCache.get(message.topic), payload)) {
        return;
      }
      systemCache.set(message.topic, payload);
      const listeners = systemListeners.get(message.topic);
      if (listeners) {
        for (const notify of listeners) notify(payload);
      }
    }
  }
  if (message.type === "ctl") {
    const send = root?.send ?? sendToHost;
    const reply = (output: string) => send({ type: "ctlReply", requestId: message.requestId, output });
    const control = controls.get(message.surfaceId!);
    if (!control) return reply(`err no control handler for ${message.surfaceId}`);
    try {
      reply((await control.current(message.args ?? [])) ?? "ok");
    } catch (error) {
      reply(`err ${error}`);
      throw error;
    }
  }
}
