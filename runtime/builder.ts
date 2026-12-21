import { Fragment, jsx, type Child, type VNode } from "./jsx-runtime";
import { Badge, Bar, Card, Pill, Ring } from "./components/Kit";
import {
  Box,
  Button,
  Circle,
  Column,
  Equalizer,
  Icon,
  Image,
  Line,
  Marquee,
  normalizeVisualPatch,
  Overlay,
  Path,
  Row,
  Slider,
  Spacer,
  Stack,
  Surface,
  Text,
  type AtPosition,
  type VisualPatchInput,
} from "./primitives";
import type { AnimateMode, BlurMaterial, ClickThroughMode, CoordValue, FontWeight, SpringSpec, TransitionPreset } from "./protocol";

export type AlignMode = "start" | "center" | "end" | "stretch";
export type JustifyMode = "start" | "center" | "end" | "between" | "around";

export class NodeBuilder implements VNode {
  readonly type: VNode["type"];
  readonly props: Record<string, any>;
  readonly key?: string | number;

  constructor(type: VNode["type"], props: Record<string, any> = {}, key?: string | number) {
    this.type = type;
    this.props = props;
    this.key = key;
  }

  private with(patch: Record<string, any>, nextKey = this.key): NodeBuilder {
    return new NodeBuilder(this.type, { ...this.props, ...patch }, nextKey);
  }

  id(value: string): NodeBuilder {
    return this.with({ id: value });
  }

  cls(value: string): NodeBuilder {
    const prev = this.props.className;
    return this.with({ className: prev ? `${prev} ${value}` : value });
  }

  keyed(value: string | number): NodeBuilder {
    return this.with({}, value);
  }

  at(position: AtPosition): NodeBuilder {
    return this.with({ at: position });
  }

  x(value: CoordValue): NodeBuilder {
    return this.with({ x: value });
  }

  y(value: CoordValue): NodeBuilder {
    return this.with({ y: value });
  }

  top(value: number): NodeBuilder {
    return this.with({ top: value });
  }

  left(value: number): NodeBuilder {
    return this.with({ left: value });
  }

  right(value: number): NodeBuilder {
    return this.with({ right: value });
  }

  bottom(value: number): NodeBuilder {
    return this.with({ bottom: value });
  }

  position(value: "relative" | "absolute"): NodeBuilder {
    return this.with({ position: value });
  }

  margin(x: number, y = x): NodeBuilder {
    return this.with({ marginX: x, marginY: y });
  }

  w(value: number): NodeBuilder {
    return this.with({ width: value });
  }

  h(value: number): NodeBuilder {
    return this.with({ height: value });
  }

  minW(value: number): NodeBuilder {
    return this.with({ minWidth: value });
  }

  maxW(value: number): NodeBuilder {
    return this.with({ maxWidth: value });
  }

  minH(value: number): NodeBuilder {
    return this.with({ minHeight: value });
  }

  maxH(value: number): NodeBuilder {
    return this.with({ maxHeight: value });
  }

  size(value: number): NodeBuilder {
    return this.with({ size: value });
  }

  flex(value = 1): NodeBuilder {
    return this.with({ flex: value });
  }

  pad(value: number): NodeBuilder {
    return this.with({ padding: value });
  }

  px(value: number): NodeBuilder {
    return this.with({ paddingX: value });
  }

  py(value: number): NodeBuilder {
    return this.with({ paddingY: value });
  }

  gap(value: number): NodeBuilder {
    return this.with({ gap: value });
  }

  align(value: AlignMode): NodeBuilder {
    return this.with({ align: value });
  }

  justify(value: JustifyMode): NodeBuilder {
    return this.with({ justify: value });
  }

  center(): NodeBuilder {
    return this.with({ align: "center", justify: "center", textAlign: "center" });
  }

  glass(material: boolean | BlurMaterial = true): NodeBuilder {
    return this.with({ glass: material });
  }

  blur(material: BlurMaterial): NodeBuilder {
    return this.with({ blur: material });
  }

  appearance(mode: "dark" | "light"): NodeBuilder {
    return this.with({ appearance: mode });
  }

  bg(value: string): NodeBuilder {
    return this.with({ background: value });
  }

  gradient(colors: string[], direction: "vertical" | "horizontal" | "diagonal" = "vertical"): NodeBuilder {
    return this.with({ gradient: colors, gradientDirection: direction });
  }

  color(value: string): NodeBuilder {
    return this.with({ color: value });
  }

  tint(value: string): NodeBuilder {
    return this.with({ tint: value });
  }

  accent(value: string): NodeBuilder {
    return this.with({ accent: value });
  }

  fillColor(value: string): NodeBuilder {
    return this.with({ fillColor: value });
  }

  dim(): NodeBuilder {
    return this.with({ color: "dim" });
  }

  radius(value: number): NodeBuilder {
    return this.with({ radius: value });
  }

  earRadius(value: number): NodeBuilder {
    return this.with({ earRadius: value });
  }

  border(color: string, width = 1): NodeBuilder {
    return this.with({ borderColor: color, borderWidth: width });
  }

  shadow(enabled = true): NodeBuilder {
    return this.with({ shadow: enabled });
  }

  opacity(value: number): NodeBuilder {
    return this.with({ opacity: value });
  }

  scale(value: number): NodeBuilder {
    return this.with({ scale: value });
  }

  rotate(degrees: number): NodeBuilder {
    return this.with({ rotation: degrees });
  }

  spring(spec: SpringSpec = "snappy"): NodeBuilder {
    return this.with({ spring: spec });
  }

  delay(seconds: number): NodeBuilder {
    return this.with({ delay: seconds });
  }

  enter(spec: TransitionPreset | VisualPatchInput): NodeBuilder {
    return this.with({ enter: typeof spec === "string" ? spec : normalizeVisualPatch(spec) });
  }

  exit(spec: TransitionPreset | VisualPatchInput): NodeBuilder {
    return this.with({ exit: typeof spec === "string" ? spec : normalizeVisualPatch(spec) });
  }

  hover(patch: VisualPatchInput): NodeBuilder {
    return this.with({ hover: normalizeVisualPatch(patch) });
  }

  press(patch: VisualPatchInput): NodeBuilder {
    return this.with({ press: normalizeVisualPatch(patch) });
  }

  animate(mode: AnimateMode, durationSeconds?: number): NodeBuilder {
    return this.with(durationSeconds !== undefined ? { animate: mode, animateDuration: durationSeconds } : { animate: mode });
  }

  clip(enabled = true): NodeBuilder {
    return this.with({ clip: enabled });
  }

  draggable(enabled = true): NodeBuilder {
    return this.with({ draggable: enabled });
  }

  rememberPosition(enabled = true): NodeBuilder {
    return this.with({ rememberPosition: enabled });
  }

  clickThrough(enabled: ClickThroughMode = true): NodeBuilder {
    return this.with({ clickThrough: enabled });
  }

  suppressMenuBar(enabled = true): NodeBuilder {
    return this.with({ suppressMenuBar: enabled });
  }

  showInFullscreen(enabled = true): NodeBuilder {
    return this.with({ showInFullscreen: enabled });
  }

  onClickOutside(handler: () => void): NodeBuilder {
    return this.with({ onClickOutside: handler });
  }

  screen(target: "main" | "builtin" | "all"): NodeBuilder {
    return this.with({ screen: target });
  }

  level(
    value: "desktop" | "normal" | "floating" | "popover" | "status" | "above-menu" | "menu" | "overlay",
  ): NodeBuilder {
    return this.with({ level: value });
  }

  weight(value: FontWeight): NodeBuilder {
    return this.with({ weight: value });
  }

  bold(): NodeBuilder {
    return this.with({ weight: "bold" });
  }

  semibold(): NodeBuilder {
    return this.with({ weight: "semibold" });
  }

  medium(): NodeBuilder {
    return this.with({ weight: "medium" });
  }

  font(family: string): NodeBuilder {
    return this.with({ font: family });
  }

  mono(): NodeBuilder {
    return this.with({ monospace: true });
  }

  tabular(enabled = true): NodeBuilder {
    return this.with({ tabular: enabled });
  }

  tracking(value: number): NodeBuilder {
    return this.with({ letterSpacing: value });
  }

  lines(count: number): NodeBuilder {
    return this.with({ maxLines: count });
  }

  title(value: string, subtitle?: string): NodeBuilder {
    return this.with(subtitle ? { title: value, subtitle } : { title: value });
  }

  icon(name: string): NodeBuilder {
    return this.with({ icon: name });
  }

  active(enabled = true): NodeBuilder {
    return this.with({ active: enabled });
  }

  diameter(value: number): NodeBuilder {
    return this.with({ diameter: value });
  }

  fill(color: string): NodeBuilder {
    return this.with({ fill: color });
  }

  stroke(color: string, width?: number): NodeBuilder {
    return width !== undefined ? this.with({ stroke: color, strokeWidth: width }) : this.with({ stroke: color });
  }

  track(color: string): NodeBuilder {
    return this.with({ trackColor: color });
  }

  progress(value: number): NodeBuilder {
    return this.with({ progress: value });
  }

  strokeStart(value: number): NodeBuilder {
    return this.with({ strokeStart: value });
  }

  strokeEnd(value: number): NodeBuilder {
    return this.with({ strokeEnd: value });
  }

  lineCap(value: "butt" | "round" | "square"): NodeBuilder {
    return this.with({ lineCap: value });
  }

  lineJoin(value: "miter" | "round" | "bevel"): NodeBuilder {
    return this.with({ lineJoin: value });
  }

  dash(pattern: number[]): NodeBuilder {
    return this.with({ dash: pattern });
  }

  onClick(handler: () => void): NodeBuilder {
    return this.with({ onClick: handler });
  }

  onRightClick(handler: () => void): NodeBuilder {
    return this.with({ onRightClick: handler });
  }

  onScroll(handler: (deltaY: number) => void): NodeBuilder {
    return this.with({ onScroll: handler });
  }

  onHover(onHoverStart?: () => void, onHoverEnd?: () => void): NodeBuilder {
    return this.with({ onHoverStart, onHoverEnd });
  }
}

function make(type: VNode["type"], props: Record<string, any> = {}): NodeBuilder {
  return new NodeBuilder(type, props);
}

export const pill = (...children: Child[]) => make(Pill, { children });
export const card = (...children: Child[]) => make(Card, { children });
export const surface = (...children: Child[]) => make(Surface, { children });
export const overlay = (...children: Child[]) => make(Overlay, { children });
export const row = (...children: Child[]) => make(Row, { children });
export const col = (...children: Child[]) => make(Column, { children });
export const stack = (...children: Child[]) => make(Stack, { children });
export const box = (...children: Child[]) => make(Box, { children });
export const spacer = () => make(Spacer, {});
export const text = (...content: (string | number)[]) => make(Text, { children: content.join("") });
export const marquee = (...content: (string | number)[]) => make(Marquee, { children: content.join("") });
export const icon = (name: string) => make(Icon, { name });
export const btn = (label: string, onClick?: () => void) => make(Button, { label, onClick });
export const iconBtn = (symbol: string, onClick?: () => void) => make(Button, { icon: symbol, onClick });
export const ring = (value: number, label?: string) => make(Ring, { value, label });
export const bar = (value: number) => make(Bar, { value });
export const badge = (content: Child, iconName?: string) => make(Badge, { icon: iconName, children: content });
export const circle = (size = 32) => make(Circle, { size });
export const path = (d: string, viewBox?: [number, number, number, number]) => make(Path, { d, viewBox });
export const line = (x1: number, y1: number, x2: number, y2: number) => make(Line, { x1, y1, x2, y2 });
export const img = (src: string) => make(Image, { src });
export const equalizer = (playing = true) => make(Equalizer, { playing });
export const slider = (value: number, onChange?: (v: number) => void, onCommit?: (v: number) => void) =>
  make(Slider, { value, onChange, onCommit });

export function fragment(...children: Child[]): VNode {
  return jsx(Fragment, { children });
}
