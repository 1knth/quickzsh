import { Fragment, type Child, type ComponentFn, type VNode } from "./jsx-runtime";
import type { HostMessage, RuntimeMessage, SurfaceDescriptor, UINode } from "./protocol";

const EVENT_PROPS = ["onClick", "onHoverStart", "onHoverEnd", "onChange", "onCommit"];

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
const componentIds = new WeakMap<ComponentFn, number>();
const visited = new Set<string>();

let nextComponentId = 0;
let root: { vnode: VNode; send: Send } | null = null;
let currentInstance: Instance | null = null;
let hookIndex = 0;
let effectIndex = 0;
let scheduled = false;
let lastCommit = "";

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

function componentId(component: ComponentFn) {
  let id = componentIds.get(component);
  if (id === undefined) {
    id = nextComponentId++;
    componentIds.set(component, id);
  }
  return id;
}

function renderChild(child: Child, path: string, inheritedKey?: string | number): HostNode[] {
  if (child === null || child === undefined || typeof child === "boolean") return [];
  if (Array.isArray(child)) {
    return child.flatMap((item, index) => {
      const key = typeof item === "object" && item && !Array.isArray(item) ? item.key : undefined;
      return renderChild(item, `${path}/${key === undefined ? index : `key=${key}`}`);
    });
  }
  if (typeof child !== "object") return [{ type: "text", props: { text: String(child) }, children: [] }];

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
    const previousHookIndex = hookIndex;
    const previousEffectIndex = effectIndex;
    currentInstance = instance;
    hookIndex = 0;
    effectIndex = 0;
    let output: VNode | null;
    try {
      output = type(props);
    } finally {
      currentInstance = previousInstance;
      hookIndex = previousHookIndex;
      effectIndex = previousEffectIndex;
    }
    return renderChild(output, instancePath, key);
  }

  if (type === Fragment) return renderChild(props.children, path);

  const hostPath = `${path}:${String(type)}`;
  const hostProps: Record<string, any> = {};
  for (const [name, value] of Object.entries(props)) {
    if (name === "children" || name === "key" || value === undefined) continue;
    if (EVENT_PROPS.includes(name)) {
      const handlerId = `${hostPath}:${name}`;
      (pendingHandlers ?? handlers).set(handlerId, value as EventHandler);
      hostProps[name] = handlerId;
    } else {
      hostProps[name] = value;
    }
  }
  return [{ type: String(type), key, props: hostProps, children: renderChild(props.children, hostPath) }];
}

function toUINode(node: HostNode): UINode {
  const uiNode = { type: node.type, ...node.props } as UINode;
  if (node.key !== undefined) uiNode.key = String(node.key);
  if (node.children.length > 0) uiNode.children = node.children.map(toUINode);
  return uiNode;
}

function toRoot(nodes: HostNode[]): UINode | undefined {
  if (nodes.length <= 1) return nodes[0] && toUINode(nodes[0]);
  return { type: "column", children: nodes.map(toUINode) };
}

function toSurfaces(nodes: HostNode[]): SurfaceDescriptor[] {
  return nodes.flatMap((node): SurfaceDescriptor[] => {
    if (node.type === "surface") {
      const { id, ...surface } = node.props;
      return [{ kind: "surface", id, surface, root: toRoot(node.children) }];
    }
    if (node.type === "notch-island") {
      const { id, ...notchIsland } = node.props;
      const tabs = node.children.map((tab) => {
        const slots = tab.children.map((slot) => [slot.props.name, toRoot(slot.children)]);
        return { ...tab.props, ...Object.fromEntries(slots) };
      });
      return [{ kind: "notch-island", id, notchIsland: { ...notchIsland, tabs } }];
    }
    return toSurfaces(node.children);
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
}

export async function handleMessage(message: HostMessage) {
  if (message.type === "event") {
    handlers.get(message.handlerId!)?.(message.value);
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
