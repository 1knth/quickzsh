import { getWindowManager } from "quickzsh";
import { WorkspaceDock } from "./components/WorkspaceDock";

export interface DockColors {
  bar: string;
  menus: string;
  card: string;
  track: string;
  text: string;
  mutedText: string;
  hover: string;
  selected: string;
  lines: string;
  warning: string;
  accent: string;
  agent: string;
  onAccent: string;
}

export const colors: DockColors = {
  bar: "#1c1f24f2",
  menus: "#1c1f24fa",
  card: "#ffffff0f",
  track: "#0000004d",
  text: "#eef0f3",
  mutedText: "#a4acb8",
  hover: "#ffffff14",
  selected: "#ffffff1f",
  lines: "#ffffff24",
  warning: "#ff8f7d",
  accent: "#2f6ea3",
  agent: "#4fd1a1",
  onAccent: "#ffffff",
};

export const available = () => Boolean(getWindowManager());
export const summary = "Workspaces as cards";

export default function WorkspaceDockTheme() {
  return <WorkspaceDock hideDock={false} colors={colors} />;
}
