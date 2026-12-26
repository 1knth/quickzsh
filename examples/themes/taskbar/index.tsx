import { Taskbar } from "./components/Taskbar";

export interface TaskbarColors {
  bar: string;
  menus: string;
  text: string;
  mutedText: string;
  hover: string;
  selected: string;
  lines: string;
  warning: string;
}

export const colors: TaskbarColors = {
  bar: "#17181cf5",
  menus: "#1d1f24fa",
  text: "#f3f4f6",
  mutedText: "#a3a8b3",
  hover: "#ffffff14",
  selected: "#ffffff24",
  lines: "#ffffff1f",
  warning: "#ff8f7d",
};

export const summary = "App buttons with window control";

export default function TaskbarTheme() {
  return <Taskbar height={44} hideDock={false} colors={colors} />;
}
