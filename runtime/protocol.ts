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
  | "image"
  | "circle"
  | "path"
  | "line";

export type FontWeight =
  | "ultralight"
  | "thin"
  | "light"
  | "regular"
  | "medium"
  | "semibold"
  | "bold"
  | "heavy";

export type BlurMaterial =
  | "hud"
  | "popover"
  | "sidebar"
  | "menu"
  | "under-window"
  | "sheet"
  | "header";

export type CoordValue = number | `${number}%`;

export type SpringPreset = "open" | "close" | "snappy" | "crisp" | "soft" | "bouncy" | "gentle" | "wobbly" | "none";

export type SpringSpec =
  | SpringPreset
  | { stiffness?: number; damping?: number; duration?: number; bounce?: number };

export interface VisualPatch {
  opacity?: number;
  scale?: number;
  rotation?: number;
  offsetX?: number;
  offsetY?: number;
  background?: string;
  borderColor?: string;
  radius?: number;
}

export type TransitionPreset = "fade" | "pop" | "zoom" | "slide-up" | "slide-down" | "slide-left" | "slide-right";

export type TransitionSpec = TransitionPreset | VisualPatch;

export type AnimateMode = "pulse" | "breathe" | "spin" | "float" | "wiggle";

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
  x?: number;
  y?: number;
  top?: number;
  left?: number;
  right?: number;
  bottom?: number;
  background?: string;
  gradient?: string[];
  gradientDirection?: "vertical" | "horizontal" | "diagonal";
  borderColor?: string;
  borderWidth?: number;
  radius?: number;
  opacity?: number;
  scale?: number;
  rotation?: number;
  clip?: boolean;
  shadow?: boolean;
  shadowColor?: string;
  shadowRadius?: number;
  shadowOpacity?: number;
  shadowOffsetY?: number;
  spring?: SpringSpec;
  delay?: number;
  enter?: TransitionSpec;
  exit?: TransitionSpec;
  hover?: VisualPatch;
  press?: VisualPatch;
  animate?: AnimateMode;
  animateDuration?: number;
}

export interface UINode extends NodeStyle {
  type: NodeType;
  key?: string;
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
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  lineCap?: "butt" | "round" | "square";
  lineJoin?: "miter" | "round" | "bevel";
  dash?: number[];
  progress?: number;
  strokeStart?: number;
  strokeEnd?: number;
  d?: string;
  viewBox?: [number, number, number, number];
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  onClick?: string;
  onRightClick?: string;
  onScroll?: string;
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

export interface NotchTheme {
  background?: string;
  rimColor?: string;
  accentColor?: string;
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
  theme?: NotchTheme;
}

export interface GenericSurfaceSpec {
  anchor?: string;
  screen?: string;
  x?: CoordValue;
  y?: CoordValue;
  width?: number;
  height?: number;
  marginX?: number;
  marginY?: number;
  level?: string;
  fullscreen?: boolean;
  clickThrough?: boolean;
  draggable?: boolean;
  rememberPosition?: boolean;
  background?: string;
  borderColor?: string;
  borderWidth?: number;
  blur?: BlurMaterial;
  appearance?: "dark" | "light";
  shadow?: boolean;
  radius?: number;
  spring?: SpringSpec;
  enter?: TransitionSpec;
  exit?: TransitionSpec;
}

export interface SurfaceDescriptor {
  kind: "notch-island" | "surface";
  id: string;
  notchIsland?: NotchIslandSpec;
  surface?: GenericSurfaceSpec;
  root?: UINode;
}

export interface FrontAppSnapshot {
  name: string;
  bundleId: string;
}

export interface BatterySnapshot {
  percent: number;
  charging: boolean;
  pluggedIn: boolean;
  lowPowerMode: boolean;
  hasBattery: boolean;
}

export interface SystemStatsSnapshot {
  cpu: number;
  memoryUsedGB: number;
  memoryTotalGB: number;
  memoryPercent: number;
}

export interface SystemDataPayload {
  frontApp?: FrontAppSnapshot;
  battery?: BatterySnapshot;
  system?: SystemStatsSnapshot;
}

export interface NodePatch {
  path: number[];
  set?: Record<string, any>;
  del?: string[];
  replace?: UINode;
}

export interface SurfacePatch {
  id: string;
  ops: NodePatch[];
}

export type RuntimeMessage =
  | { type: "commit"; surfaces: SurfaceDescriptor[] }
  | {
      type: "patch";
      order: string[];
      remove?: string[];
      replace?: SurfaceDescriptor[];
      patches?: SurfacePatch[];
    }
  | { type: "ctlReply"; requestId?: string; output: string }
  | { type: "log"; level: string; message: string }
  | { type: "reloadRequest" }
  | { type: "subscribe"; topics: string[] };

export interface HostMessage {
  type: "event" | "ctl" | "reload" | "shutdown" | "system";
  surfaceId?: string;
  handlerId?: string;
  value?: number;
  requestId?: string;
  args?: string[];
  topic?: "frontApp" | "battery" | "system";
  data?: SystemDataPayload;
}
