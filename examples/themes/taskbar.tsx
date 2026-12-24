import { Widgets, type Theme } from "quickzsh";
import { Taskbar } from "../components/Taskbar";
import { TaskbarPreview } from "../components/ThemePreviews";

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

function Bar() {
  return <Taskbar height={44} hideDock={false} colors={colors} />;
}

export default {
  name: "Taskbar",
  summary: "App buttons with window control",
  components: [Bar, Widgets],
  preview: <TaskbarPreview colors={colors} />,
  css: `
    :root { --accent: #7aa7f7; --glass: hud; --border: #ffffff1f; --radius: 12px; }
    #themes { background: #17181cf2; border-color: #ffffff22; }
  `,
} satisfies Theme;
