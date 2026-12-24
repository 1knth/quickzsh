import { FloatBar, FloatPreview } from "quickzsh/parts";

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

export const summary = "Flush notch-side top bar";
export const preview = <FloatPreview colors={colors} />;

export default function FloatTheme() {
  return <FloatBar colors={colors} />;
}
