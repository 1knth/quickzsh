import { Fragment, jsx, type Child, type VNode } from "./jsx-runtime";
import type { FontWeight, GenericSurfaceSpec, NodeStyle, NodeType } from "./protocol";

export type TextContent = string | number | boolean | null | undefined | TextContent[];

export interface BoxProps extends NodeStyle {
  onClick?: () => void;
  onHoverStart?: () => void;
  onHoverEnd?: () => void;
  children?: Child;
}

export interface TextProps extends Omit<BoxProps, "children"> {
  text?: string;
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

export interface SurfaceProps extends GenericSurfaceSpec {
  id: string;
  children?: Child;
}

function primitive<Props extends object>(type: NodeType) {
  return (props: Props): VNode => jsx(type, props);
}

function flattenText(content: TextContent): string {
  if (Array.isArray(content)) return content.map(flattenText).join("");
  if (content === null || content === undefined || typeof content === "boolean") return "";
  return String(content);
}

function textPrimitive(type: NodeType) {
  return ({ children, text, ...props }: TextProps): VNode =>
    jsx(type, { ...props, text: text ?? flattenText(children) });
}

export function Shell({ children }: { children?: Child }): VNode {
  return jsx(Fragment, { children });
}

export function Surface(props: SurfaceProps): VNode {
  return jsx("surface", props);
}

export function Button({ children, label, ...props }: ButtonProps): VNode {
  return jsx("button", { ...props, label: label ?? (flattenText(children) || undefined) });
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
