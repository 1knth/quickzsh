import { Fragment, jsx, type Child, type VNode } from "./jsx-runtime";
import type { BlurMaterial, CoordValue, FontWeight, GenericSurfaceSpec, NodeStyle, NodeType } from "./protocol";

export type TextContent = string | number | boolean | null | undefined | TextContent[];
export type AtPosition = string | [CoordValue, CoordValue];

export interface ShorthandStyle {
  className?: string;
  class?: string;
  p?: number;
  px?: number;
  py?: number;
  w?: number;
  h?: number;
  bg?: string;
  r?: number;
}

export interface BoxProps extends NodeStyle, ShorthandStyle {
  color?: string;
  font?: string;
  size?: number;
  weight?: FontWeight;
  letterSpacing?: number;
  textAlign?: string;
  onClick?: () => void;
  onRightClick?: () => void;
  onScroll?: (deltaY: number) => void;
  onHoverStart?: () => void;
  onHoverEnd?: () => void;
  children?: Child;
}

export interface TextProps extends Omit<BoxProps, "children"> {
  text?: string;
  font?: string;
  letterSpacing?: number;
  size?: number;
  weight?: FontWeight;
  color?: string;
  textAlign?: string;
  tabular?: boolean;
  monospace?: boolean;
  maxLines?: number;
  children?: TextContent;
}

export interface IconProps extends Omit<BoxProps, "children"> {
  name: string;
  size?: number;
  weight?: FontWeight;
  color?: string;
}

export interface ButtonProps extends Omit<BoxProps, "children"> {
  label?: string;
  icon?: string;
  size?: number;
  diameter?: number;
  active?: boolean;
  tint?: string;
  children?: TextContent;
}

export interface SliderProps extends Omit<BoxProps, "children"> {
  value: number;
  onChange?: (value: number) => void;
  onCommit?: (value: number) => void;
  baseHeight?: number;
  hoverHeight?: number;
  knobSize?: number;
  showKnobOnHover?: boolean;
  fillColor?: string;
  trackColor?: string;
}

export interface EqualizerProps extends Omit<BoxProps, "children"> {
  playing?: boolean;
  color?: string;
}

export interface ImageProps extends Omit<BoxProps, "children"> {
  src: string;
}

export interface CircleProps extends Omit<BoxProps, "children"> {
  size?: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  lineCap?: "butt" | "round" | "square";
  dash?: number[];
  progress?: number;
  trackColor?: string;
}

export interface PathProps extends Omit<BoxProps, "children"> {
  d: string;
  viewBox?: [number, number, number, number];
  size?: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  lineCap?: "butt" | "round" | "square";
  lineJoin?: "miter" | "round" | "bevel";
  dash?: number[];
  strokeStart?: number;
  strokeEnd?: number;
}

export interface LineProps extends Omit<BoxProps, "children"> {
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  stroke?: string;
  strokeWidth?: number;
  lineCap?: "butt" | "round" | "square";
  dash?: number[];
}

export interface SurfaceLayoutProps {
  padding?: number;
  paddingX?: number;
  paddingY?: number;
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  gap?: number;
  align?: string;
  justify?: string;
  borderColor?: string;
  borderWidth?: number;
  gradient?: string[];
  gradientDirection?: "vertical" | "horizontal" | "diagonal";
  opacity?: number;
}

export interface SurfaceProps extends GenericSurfaceSpec, SurfaceLayoutProps, ShorthandStyle {
  id?: string;
  at?: AtPosition;
  glass?: boolean | BlurMaterial;
  children?: Child;
}

export interface OverlayProps extends Omit<SurfaceProps, "fullscreen"> {}

export type VisualPatchInput = {
  opacity?: number;
  scale?: number;
  rotation?: number;
  rotate?: number;
  x?: number;
  y?: number;
  offsetX?: number;
  offsetY?: number;
  bg?: string;
  background?: string;
  borderColor?: string;
  r?: number;
  radius?: number;
};

export function normalizeVisualPatch(patch?: VisualPatchInput): Record<string, any> | undefined {
  if (!patch) return undefined;
  const out: Record<string, any> = {};
  if (patch.opacity !== undefined) out.opacity = patch.opacity;
  if (patch.scale !== undefined) out.scale = patch.scale;
  if (patch.rotation !== undefined || patch.rotate !== undefined) out.rotation = patch.rotation ?? patch.rotate;
  if (patch.offsetX !== undefined || patch.x !== undefined) out.offsetX = patch.offsetX ?? patch.x;
  if (patch.offsetY !== undefined || patch.y !== undefined) out.offsetY = patch.offsetY ?? patch.y;
  if (patch.background !== undefined || patch.bg !== undefined) out.background = patch.background ?? patch.bg;
  if (patch.borderColor !== undefined) out.borderColor = patch.borderColor;
  if (patch.radius !== undefined || patch.r !== undefined) out.radius = patch.radius ?? patch.r;
  return out;
}

function normalizeTransition(spec: any) {
  return typeof spec === "object" && spec !== null ? normalizeVisualPatch(spec) : spec;
}

function normalizeStyleProps<T extends Record<string, any>>(props: T): Record<string, any> {
  const { class: cls, p, px, py, w, h, bg, r, ...rest } = props;
  const out: Record<string, any> = { ...rest };
  if (cls !== undefined) {
    out.className = out.className ? `${cls} ${out.className}` : cls;
  }
  if (p !== undefined && out.padding === undefined) out.padding = p;
  if (px !== undefined && out.paddingX === undefined) out.paddingX = px;
  if (py !== undefined && out.paddingY === undefined) out.paddingY = py;
  if (w !== undefined && out.width === undefined) out.width = w;
  if (h !== undefined && out.height === undefined) out.height = h;
  if (bg !== undefined && out.background === undefined) out.background = bg;
  if (r !== undefined && out.radius === undefined) out.radius = r;
  if (out.hover) out.hover = normalizeVisualPatch(out.hover);
  if (out.press) out.press = normalizeVisualPatch(out.press);
  if (out.enter) out.enter = normalizeTransition(out.enter);
  if (out.exit) out.exit = normalizeTransition(out.exit);
  return out;
}

function normalizeSurfaceProps(props: SurfaceProps): Record<string, any> {
  const { at, glass, ...rest } = normalizeStyleProps(props);
  const out: Record<string, any> = { ...rest };
  if (typeof at === "string" && out.anchor === undefined) {
    out.anchor = at;
  } else if (Array.isArray(at)) {
    if (out.x === undefined) out.x = at[0];
    if (out.y === undefined) out.y = at[1];
  }
  if (glass !== undefined && out.blur === undefined) {
    if (glass === false) {
      out.blur = "";
    } else if (glass === true) {
      out.blur = "hud";
      if (out.shadow === undefined) out.shadow = true;
    } else if (typeof glass === "string") {
      out.blur = glass;
      if (out.shadow === undefined) out.shadow = true;
    }
  }
  return out;
}

function primitive<Props extends object>(type: NodeType) {
  return (props: Props): VNode => jsx(type, normalizeStyleProps(props));
}

function flattenText(content: TextContent): string {
  if (Array.isArray(content)) return content.map(flattenText).join("");
  if (content === null || content === undefined || typeof content === "boolean") return "";
  return String(content);
}

function textPrimitive(type: NodeType) {
  return ({ children, text, ...props }: TextProps): VNode =>
    jsx(type, { ...normalizeStyleProps(props), text: text ?? flattenText(children) });
}

export function Shell({ children }: { children?: Child }): VNode {
  return jsx(Fragment, { children });
}

export function Surface(props: SurfaceProps): VNode {
  return jsx("surface", normalizeSurfaceProps(props));
}

export function Overlay({
  clickThrough = true,
  level = "overlay",
  background = "clear",
  radius = 0,
  ...props
}: OverlayProps): VNode {
  return jsx(
    "surface",
    normalizeSurfaceProps({
      ...props,
      fullscreen: true,
      clickThrough,
      level,
      background,
      radius,
    }),
  );
}

export function Button({ children, label, ...props }: ButtonProps): VNode {
  return jsx("button", { ...normalizeStyleProps(props), label: label ?? (flattenText(children) || undefined) });
}

export const Box = primitive<BoxProps>("box");
export const Row = primitive<BoxProps>("row");
export const Column = primitive<BoxProps>("column");
export const Stack = primitive<BoxProps>("stack");
export const Spacer = primitive<Omit<BoxProps, "children">>("spacer");
export const Text = textPrimitive("text");
export const Marquee = textPrimitive("marquee");
export const Icon = primitive<IconProps>("icon");
export const Slider = primitive<SliderProps>("slider");
export const Equalizer = primitive<EqualizerProps>("equalizer");
export const Image = primitive<ImageProps>("image");
export const Circle = primitive<CircleProps>("circle");
export const Path = primitive<PathProps>("path");
export const Line = primitive<LineProps>("line");
