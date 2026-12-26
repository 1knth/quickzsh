import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { jsx } from "../jsx-runtime";
import { CARD_WIDTH, PREVIEW_HEIGHT, ThemePreviewContext } from "../components/Themes";
import { Icon, Image, Stack } from "../primitives";
import { useContext } from "../reconciler";
import { colors as floatColors, type FloatColors } from "../../examples/themes/float";
import { FloatBar as ThemeFloatBar } from "../../examples/themes/float/components/FloatBar";
import { colors as homeColors, type HomeColors } from "../../examples/themes/home";
import { HomeBar as ThemeHomeBar } from "../../examples/themes/home/components/HomeBar";
import { colors as taskbarColors, type TaskbarColors } from "../../examples/themes/taskbar";
import { Taskbar as ThemeTaskbar } from "../../examples/themes/taskbar/components/Taskbar";
import { colors as dockColors, type DockColors } from "../../examples/themes/workspace-dock";
import { WorkspaceDock as ThemeWorkspaceDock } from "../../examples/themes/workspace-dock/components/WorkspaceDock";

const PREVIEWS_DIR = join(homedir(), "Library", "Application Support", "quickzsh", "previews");

function autoPreview(fallbackId: string) {
  return (_props?: { colors?: unknown }) => {
    const ctx = useContext(ThemePreviewContext);
    const id = ctx?.id ?? fallbackId;
    const dir = ctx?.previewsDir ?? PREVIEWS_DIR;
    const file = join(dir, `${id}.png`);
    return existsSync(file)
      ? jsx(Image, { src: file, width: CARD_WIDTH, height: PREVIEW_HEIGHT, radius: 10 })
      : jsx(Stack, {
          width: 52,
          height: 52,
          radius: 16,
          background: "#ffffff0f",
          children: jsx(Icon, { name: "rectangle.stack", size: 24, color: "#f2f4f8" }),
        });
  };
}

export { Welcome } from "../components/Welcome";
export * from "../../examples/themes/home/components/NotchIsland";
export type { DockColors, FloatColors, HomeColors as AccentColors, TaskbarColors as BarColors };
export const HomePreview = autoPreview("home");
export const FloatPreview = autoPreview("float");
export const TaskbarPreview = autoPreview("taskbar");
export const WorkspaceDockPreview = autoPreview("workspace-dock");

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
