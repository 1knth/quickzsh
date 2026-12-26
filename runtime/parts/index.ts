import { jsx } from "../jsx-runtime";
import { colors as floatColors, FloatPreview, type FloatColors } from "../../examples/themes/float";
import { FloatBar as ThemeFloatBar } from "../../examples/themes/float/components/FloatBar";
import { colors as homeColors, HomePreview, type HomeColors } from "../../examples/themes/home";
import { HomeBar as ThemeHomeBar } from "../../examples/themes/home/components/HomeBar";
import { colors as taskbarColors, TaskbarPreview, type TaskbarColors } from "../../examples/themes/taskbar";
import { Taskbar as ThemeTaskbar } from "../../examples/themes/taskbar/components/Taskbar";
import { colors as dockColors, WorkspaceDockPreview, type DockColors } from "../../examples/themes/workspace-dock";
import { WorkspaceDock as ThemeWorkspaceDock } from "../../examples/themes/workspace-dock/components/WorkspaceDock";

export { Welcome } from "../components/Welcome";
export * from "../../examples/themes/home/components/NotchIsland";
export { FloatPreview, HomePreview, TaskbarPreview, WorkspaceDockPreview };
export type { DockColors, FloatColors, HomeColors as AccentColors, TaskbarColors as BarColors };

export function HomeBar({ height = 30, colors }: { height?: number; colors?: Partial<HomeColors> }) {
  return jsx(ThemeHomeBar, { height, colors: { ...homeColors, ...colors } });
}

export function FloatBar({ colors }: { colors?: Partial<FloatColors> }) {
  return jsx(ThemeFloatBar, { colors: { ...floatColors, ...colors } });
}

export function Taskbar({
  height = 44,
  hideDock = false,
  colors,
}: {
  height?: number;
  hideDock?: boolean;
  colors?: Partial<TaskbarColors>;
}) {
  return jsx(ThemeTaskbar, { height, hideDock, colors: { ...taskbarColors, ...colors } });
}

export function WorkspaceDock({
  hideDock = false,
  colors,
}: {
  hideDock?: boolean;
  colors?: Partial<DockColors>;
}) {
  return jsx(ThemeWorkspaceDock, { hideDock, colors: { ...dockColors, ...colors } });
}
