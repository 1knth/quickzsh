import { isSurfaceCssKey, resolveCssForNode, type CssElementInfo } from "./css";
import { Fragment, jsx, type Child, type ComponentFn, type VNode } from "./jsx-runtime";
import type {
  BatterySnapshot,
  FrontAppSnapshot,
  HostMessage,
  RuntimeMessage,
  SurfaceDescriptor,
  SystemStatsSnapshot,
  UINode,
} from "./protocol";

const EVENT_PROPS = new Set(["onClick", "onRightClick", "onScroll", "onHoverStart", "onHoverEnd", "onChange", "onCommit"]);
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

export interface LoadedWidget {
  name: string;
  Component: ComponentFn<Record<string, never>>;
}

let registeredWidgets: LoadedWidget[] = [];

export function setWidgets(widgets: LoadedWidget[]) {
  registeredWidgets = widgets;
}

export function Widgets(): VNode {
  return jsx(Fragment, {
    children: registeredWidgets.map(({ name, Component }) =>
      jsx("widget-scope", { name, children: jsx(Component, {}) }, name),
    ),
  });
}

type Cleanup = void | (() => void);
type EventHandler = (value?: number) => void;
export type ControlHandler = (args: string[]) => string | void | Promise<string | void>;
export type Send = (message: RuntimeMessage) => void;

interface HostNode {
  type: string;
  key?: string | number;
  props: Record<string, any>;
  children: HostNode[];
}

interface EffectHook {
  deps?: unknown[];
  cleanup?: Cleanup;
  pending?: { effect: () => Cleanup; deps?: unknown[] };
}

interface Instance {
  hooks: any[];
  effects: EffectHook[];
}

const instances = new Map<string, Instance>();
let handlers = new Map<string, EventHandler>();
let pendingHandlers: Map<string, EventHandler> | null = null;
const controls = new Map<string, { current: ControlHandler }>();
const systemListeners = new Map<string, Set<(value: any) => void>>();
const systemCache = new Map<string, any>();
let lastSubscribedTopics = "";
const componentIds = new WeakMap<ComponentFn, number>();
const visited = new Set<string>();

let nextComponentId = 0;
let root: { vnode: VNode; send: Send } | null = null;
let currentInstance: Instance | null = null;
let currentWidgetScope: string | undefined = undefined;
let currentAncestors: CssElementInfo[] = [];
let hookIndex = 0;
let effectIndex = 0;
let scheduled = false;
let lastCommit = "";

export function getCurrentWidgetId(): string | undefined {
  return currentWidgetScope ? `widget:${currentWidgetScope}` : undefined;
}

export function getCurrentAncestors(): CssElementInfo[] {
  return currentAncestors;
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

function useHook<T>(create: () => T): T {
  if (!currentInstance) throw new Error("Hooks can only be called while a component renders");
  const { hooks } = currentInstance;
  if (hookIndex === hooks.length) hooks.push(create());
  return hooks[hookIndex++];
}

function depsChanged(previous: unknown[] | undefined, next: unknown[] | undefined) {
  if (!previous || !next || previous.length !== next.length) return true;
  return next.some((value, index) => !Object.is(value, previous[index]));
}

export function useState<T>(initial: T | (() => T)) {
  const state = useHook(() => {
    const cell = {
      value: typeof initial === "function" ? (initial as () => T)() : initial,
      set(next: T | ((previous: T) => T)) {
        const value = typeof next === "function" ? (next as (previous: T) => T)(cell.value) : next;
        if (Object.is(value, cell.value)) return;
        cell.value = value;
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

export function useInterval(callback: () => void, intervalMs: number) {
  const latest = useRef(callback);
  latest.current = callback;
  useEffect(() => {
    const timer = setInterval(() => latest.current(), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
}

export function useClock(intervalMs = 1000) {
  const [now, setNow] = useState(() => new Date());
  useInterval(() => setNow(new Date()), intervalMs);
  return {
    now,
    time: now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    timeWithSeconds: now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
    weekday: now.toLocaleDateString([], { weekday: "long" }),
    date: now.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }),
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
    const child = Bun.spawn(["/bin/sh", "-c", command], { stdout: "pipe", stderr: "pipe" });
    running.current = child;
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (running.current !== child) return;
    running.current = null;
    setResult({ stdout, stderr, exitCode, loading: false });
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

function syncSubscriptions() {
  if (!root) return;
  const topics = Array.from(systemListeners.entries())
    .filter(([, set]) => set.size > 0)
    .map(([topic]) => topic)
    .sort();
  const key = topics.join(",");
  if (key === lastSubscribedTopics) return;
  lastSubscribedTopics = key;
  root.send({ type: "subscribe", topics });
}

function useSystemTopic<T>(topic: "frontApp" | "battery" | "system", initial: T): T {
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

function componentId(component: ComponentFn) {
  let id = componentIds.get(component);
  if (id === undefined) {
    id = nextComponentId++;
    componentIds.set(component, id);
  }
  return id;
}

function makeImplicitTextNode(
  text: string,
  inherited: Record<string, any>,
  ancestors: CssElementInfo[],
): HostNode {
  const css = resolveCssForNode("text", undefined, undefined, ancestors);
  return {
    type: "text",
    props: {
      size: 13,
      weight: "medium",
      tabular: true,
      ...inherited,
      ...css,
      text,
    },
    children: [],
  };
}

function extractInheritedText(source: Record<string, any>, base: Record<string, any>): Record<string, any> {
  let next: Record<string, any> | null = null;
  for (const key of INHERITED_TEXT_PROPS) {
    if (source[key] !== undefined) {
      if (!next) next = { ...base };
      next[key] = source[key];
    }
  }
  return next ?? base;
}

function renderChildrenList(
  items: Child[],
  path: string,
  inherited: Record<string, any>,
  ancestors: CssElementInfo[],
  widgetScope?: string,
): HostNode[] {
  const out: HostNode[] = [];
  let textBuf = "";
  let hasElements = false;

  const flushText = () => {
    if (!textBuf) return;
    const text = hasElements ? textBuf.trim() : textBuf;
    textBuf = "";
    if (!text) return;
    out.push(makeImplicitTextNode(text, inherited, ancestors));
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
      out.push(...renderChildrenList(item, `${path}/${index}`, inherited, ancestors, widgetScope));
      continue;
    }
    hasElements = true;
    flushText();
    const key = item.key;
    out.push(...renderChild(item, `${path}/${key === undefined ? index : `key=${key}`}`, undefined, inherited, ancestors, widgetScope));
  }
  flushText();
  return out;
}

function renderChild(
  child: Child,
  path: string,
  inheritedKey?: string | number,
  inheritedText: Record<string, any> = {},
  ancestors: CssElementInfo[] = [],
  widgetScope?: string,
): HostNode[] {
  if (child === null || child === undefined || typeof child === "boolean") return [];
  if (Array.isArray(child)) {
    return renderChildrenList(child, path, inheritedText, ancestors, widgetScope);
  }
  if (typeof child !== "object") {
    const text = String(child);
    return text ? [makeImplicitTextNode(text, inheritedText, ancestors)] : [];
  }

  const { type, props } = child;
  const key = child.key ?? inheritedKey;

  if (typeof type === "function") {
    const instancePath = `${path}:${componentId(type)}:${child.key ?? ""}`;
    let instance = instances.get(instancePath);
    if (!instance) {
      instance = { hooks: [], effects: [] };
      instances.set(instancePath, instance);
    }
    visited.add(instancePath);
    const previousInstance = currentInstance;
    const previousAncestors = currentAncestors;
    const previousHookIndex = hookIndex;
    const previousEffectIndex = effectIndex;
    currentInstance = instance;
    currentAncestors = ancestors;
    hookIndex = 0;
    effectIndex = 0;
    let output: VNode | null;
    try {
      output = type(props);
    } finally {
      currentInstance = previousInstance;
      currentAncestors = previousAncestors;
      hookIndex = previousHookIndex;
      effectIndex = previousEffectIndex;
    }
    return renderChild(output, instancePath, key, inheritedText, ancestors, widgetScope);
  }

  if (type === Fragment) return renderChild(props.children, path, undefined, inheritedText, ancestors, widgetScope);

  const tag = String(type);
  if (tag === "widget-scope") {
    const scopeName = String(props.name ?? "");
    const prevScope = currentWidgetScope;
    currentWidgetScope = scopeName;
    try {
      const children = renderChild(props.children, `${path}:widget:${scopeName}`, undefined, inheritedText, ancestors, scopeName);
      return [{ type: "widget-scope", key, props: { name: scopeName }, children }];
    } catch (error) {
      const send = root?.send ?? sendToHost;
      send({ type: "log", level: "error", message: `Widget '${scopeName}' failed: ${String(error)}` });
      return [];
    } finally {
      currentWidgetScope = prevScope;
    }
  }

  const hostPath = `${path}:${tag}`;
  const rawClassName = [props.class, props.className].filter(Boolean).join(" ") || undefined;
  const effectiveId = props.id ?? (tag === "surface" && widgetScope ? `widget:${widgetScope}` : undefined);
  const cssProps = resolveCssForNode(tag, effectiveId, rawClassName, ancestors);

  const mergedProps: Record<string, any> = {};
  if (tag === "text" || tag === "marquee") {
    for (const [k, v] of Object.entries(inheritedText)) {
      if (v !== undefined) mergedProps[k] = v;
    }
  }
  for (const [name, value] of Object.entries(cssProps)) {
    if (value !== undefined) mergedProps[name] = value;
  }
  for (const [name, value] of Object.entries(props)) {
    if (name === "children" || name === "key" || name === "class" || name === "className" || value === undefined) continue;
    if (EVENT_PROPS.has(name)) {
      const handlerId = `${hostPath}:${name}`;
      (pendingHandlers ?? handlers).set(handlerId, value as EventHandler);
      mergedProps[name] = handlerId;
    } else if ((name === "hover" || name === "press") && mergedProps[name] && typeof value === "object") {
      mergedProps[name] = { ...mergedProps[name], ...value };
    } else {
      mergedProps[name] = value;
    }
  }

  const nextInheritedText =
    tag === "text" || tag === "marquee" ? inheritedText : extractInheritedText(mergedProps, inheritedText);
  const nextAncestors: CssElementInfo[] = [
    ...ancestors,
    { tags: new Set([tag.toLowerCase()]), id: effectiveId, classes: new Set((rawClassName ?? "").split(/\s+/).filter(Boolean)) },
  ];

  if (tag === "surface" || tag === "row" || tag === "column" || tag === "box" || tag === "stack") {
    for (const textKey of INHERITED_TEXT_PROPS) {
      delete mergedProps[textKey];
    }
  }

  return [
    {
      type: tag,
      key,
      props: mergedProps,
      children: renderChild(props.children, hostPath, undefined, nextInheritedText, nextAncestors, widgetScope),
    },
  ];
}

function toUINode(node: HostNode): UINode {
  const uiNode = { type: node.type, ...node.props } as UINode;
  if (node.key !== undefined) uiNode.key = String(node.key);
  if (node.children.length > 0) uiNode.children = node.children.map(toUINode);
  return uiNode;
}

function toRoot(nodes: HostNode[]): UINode | undefined {
  if (nodes.length === 0) return undefined;
  if (nodes.length === 1) {
    const p = nodes[0]!.props;
    const positioned =
      p.position === "absolute" ||
      p.x !== undefined ||
      p.y !== undefined ||
      p.left !== undefined ||
      p.top !== undefined ||
      p.right !== undefined ||
      p.bottom !== undefined;
    if (!positioned) return toUINode(nodes[0]!);
    return { type: "box", children: [toUINode(nodes[0]!)] };
  }
  return { type: "column", children: nodes.map(toUINode) };
}

function toSurfaces(nodes: HostNode[], scope?: string, usedIds = new Set<string>()): SurfaceDescriptor[] {
  const allocateId = (explicitId?: string): string => {
    const base = explicitId || (scope ? `widget:${scope}` : "surface");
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

  return nodes.flatMap((node): SurfaceDescriptor[] => {
    if (node.type === "widget-scope") {
      return toSurfaces(node.children, String(node.props.name ?? ""), usedIds);
    }
    if (node.type === "surface") {
      const { id, __kitOwnedContainer, ...rest } = node.props;
      const surfaceId = allocateId(id);
      const surface: Record<string, any> = {};
      const container: Record<string, any> = {};
      for (const [key, value] of Object.entries(rest)) {
        if (value === undefined) continue;
        if (SURFACE_CONTAINER_PROPS.has(key)) {
          if (!__kitOwnedContainer) container[key] = value;
        } else if (isSurfaceCssKey(key)) {
          if (key === "blur" && value === "") continue;
          surface[key] = value;
        }
      }
      const hasContainer = Object.keys(container).length > 0;
      const rootNode = hasContainer
        ? ({
            type: "column",
            ...container,
            ...(node.children.length > 0 ? { children: node.children.map(toUINode) } : {}),
          } as UINode)
        : toRoot(node.children);
      return [{ kind: "surface", id: surfaceId, surface, root: rootNode }];
    }
    if (node.type === "notch-island") {
      const { id, ...notchIsland } = node.props;
      const tabs = node.children.map((tab) => {
        const slots = tab.children.map((slot) => [slot.props.name, toRoot(slot.children)]);
        return { ...tab.props, ...Object.fromEntries(slots) };
      });
      return [{ kind: "notch-island", id: allocateId(id), notchIsland: { ...notchIsland, tabs } }];
    }
    return toSurfaces(node.children, scope, usedIds);
  });
}

function commit() {
  if (!root) return;
  visited.clear();
  const nextHandlers = new Map<string, EventHandler>();
  pendingHandlers = nextHandlers;
  let surfaces: SurfaceDescriptor[];
  try {
    surfaces = toSurfaces(renderChild(root.vnode, "root"));
  } finally {
    pendingHandlers = null;
  }
  handlers = nextHandlers;

  const effects: EffectHook[] = [];
  for (const [path, instance] of instances) {
    if (visited.has(path)) {
      effects.push(...instance.effects.filter((hook) => hook.pending));
    } else {
      for (const hook of instance.effects) hook.cleanup?.();
      instances.delete(path);
    }
  }
  for (const hook of effects) hook.cleanup?.();
  for (const hook of effects) {
    const { effect, deps } = hook.pending!;
    hook.pending = undefined;
    hook.deps = deps;
    hook.cleanup = effect();
  }
  syncSubscriptions();

  const serialized = JSON.stringify(surfaces);
  if (serialized === lastCommit) return;
  lastCommit = serialized;
  if (root.send === sendToHost) {
    process.stdout.write(`{"type":"commit","surfaces":${serialized}}\n`);
  } else {
    root.send({ type: "commit", surfaces });
  }
}

export function render(vnode: VNode, send: Send = sendToHost) {
  unmount();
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

export function unmount() {
  root = null;
  lastCommit = "";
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
  handlers.clear();
  controls.clear();
  systemListeners.clear();
  systemCache.clear();
  lastSubscribedTopics = "";
}

export async function handleMessage(message: HostMessage) {
  if (message.type === "event") {
    handlers.get(message.handlerId!)?.(message.value);
  }
  if (message.type === "system" && message.topic && message.data) {
    const payload = (message.data as Record<string, any>)[message.topic];
    if (payload !== undefined) {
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
