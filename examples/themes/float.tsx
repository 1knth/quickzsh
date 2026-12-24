import { Widgets, type Theme } from "quickzsh";
import { FloatBar } from "../components/FloatBar";
import { FloatPreview } from "../components/ThemePreviews";

const colors = {
  bar: "#111318eb",
  menus: "#111318f4",
  text: "#f0f4f8",
  mutedText: "#9aa3b2",
  hover: "#ffffff18",
  selected: "#222736f5",
  lines: "#ffffff18",
  warning: "#f38ba8",
  accent: "#89b4fa",
  badge: "#89b4fa",
  badgeText: "#0f1218",
  memory: "#a6e3a1",
};

function Bar() {
  return <FloatBar colors={colors} />;
}

export default {
  name: "Float",
  summary: "Flush notch-side top bar",
  components: [Bar, Widgets],
  preview: <FloatPreview colors={colors} />,
  css: `
    :root { --accent: #89b4fa; --glass: popover; --border: #ffffff18; --radius: 16px; }
    #themes { background: #111318f2; border-color: #ffffff22; }
    #themes .card { background: #1a1e28; }
    #themes .ring { border-color: #89b4fa; }
  `,
} satisfies Theme;
