import { getWindowManager } from "quickzsh";
import { WorkspaceDock } from "./components/WorkspaceDock";

export interface DockColors {
  bar: string;
  menus: string;
  text: string;
  mutedText: string;
  hover: string;
  selected: string;
  lines: string;
  warning: string;
  accent: string;
}

export const colors: DockColors = {
  bar: "#1c1f24f2",
  menus: "#1c1f24fa",
  text: "#eef0f3",
  mutedText: "#a4acb8",
  hover: "#ffffff14",
  selected: "#ffffff1f",
  lines: "#ffffff24",
  warning: "#ff8f7d",
  accent: "#2f6ea3",
};

export const available = () => Boolean(getWindowManager());
export const summary = "Workspaces as cards";

export default function WorkspaceDockTheme() {
  return <WorkspaceDock hideDock={false} colors={colors} />;
}
