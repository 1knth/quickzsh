import { Taskbar, TaskbarPreview } from "quickzsh/parts";

const colors = {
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
export const preview = <TaskbarPreview colors={colors} />;

export default function TaskbarTheme() {
  return <Taskbar height={44} hideDock={false} colors={colors} />;
}
