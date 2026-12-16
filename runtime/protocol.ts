export type NodeType =
  | "box"
  | "row"
  | "column"
  | "stack"
  | "spacer"
  | "text"
  | "marquee"
  | "icon"
  | "button"
  | "slider"
  | "equalizer"
  | "image";

export type FontWeight =
  | "ultralight"
  | "thin"
  | "light"
  | "regular"
  | "medium"
  | "semibold"
  | "bold"
  | "heavy";

export interface NodeStyle {
  id?: string;
  width?: number;
  height?: number;
  minWidth?: number;
  minHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
  flex?: number;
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
  position?: string;
  top?: number;
  left?: number;
  right?: number;
  bottom?: number;
  background?: string;
  borderColor?: string;
  borderWidth?: number;
  radius?: number;
  opacity?: number;
  clip?: boolean;
  spring?: string;
}

export interface UINode extends NodeStyle {
  type: NodeType;
  key?: string;
  text?: string;
  size?: number;
  weight?: FontWeight;
  color?: string;
  textAlign?: string;
  tabular?: boolean;
  monospace?: boolean;
  maxLines?: number;
  name?: string;
  icon?: string;
  label?: string;
  diameter?: number;
  active?: boolean;
  tint?: string;
  value?: number;
  baseHeight?: number;
  hoverHeight?: number;
  knobSize?: number;
  showKnobOnHover?: boolean;
  fillColor?: string;
  trackColor?: string;
  playing?: boolean;
  src?: string;
  onClick?: string;
  onHoverStart?: string;
  onHoverEnd?: string;
  onChange?: string;
  onCommit?: string;
  children?: UINode[];
}

export interface WeatherConfig {
  location?: string;
  latitude?: number;
  longitude?: number;
}

export interface NotchTabSpec {
  id: string;
  builtin?: string;
  icon?: string;
  idleWingWidth?: number;
  peekWingWidth?: number;
  peekHeight?: number;
  panelHeight?: number;
  idle?: UINode;
  peek?: UINode;
  panel?: UINode;
}

export interface NotchIslandSpec {
  defaultMode?: string;
  tabs?: NotchTabSpec[];
  weather?: WeatherConfig;
  timerPresets?: number[];
  spotifyEnvPath?: string;
}

export interface GenericSurfaceSpec {
  anchor?: string;
  screen?: string;
  width?: number;
  height?: number;
  marginX?: number;
  marginY?: number;
  level?: string;
  clickThrough?: boolean;
  background?: string;
  radius?: number;
}

export interface SurfaceDescriptor {
  kind: "notch-island" | "surface";
  id: string;
  notchIsland?: NotchIslandSpec;
  surface?: GenericSurfaceSpec;
  root?: UINode;
}

export type RuntimeMessage =
  | { type: "commit"; surfaces: SurfaceDescriptor[] }
  | { type: "ctlReply"; requestId?: string; output: string }
  | { type: "log"; level: string; message: string };

export interface HostMessage {
  type: "event" | "ctl" | "reload" | "shutdown";
  surfaceId?: string;
  handlerId?: string;
  value?: number;
  requestId?: string;
  args?: string[];
}
