import { FloatBar } from "./components/FloatBar";

export interface FloatColors {
  bar: string;
  menus: string;
  text: string;
  mutedText: string;
  hover: string;
  selected: string;
  lines: string;
  warning: string;
  accent: string;
  badge: string;
  badgeText: string;
  memory: string;
}

export const colors: FloatColors = {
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

export default function FloatTheme() {
  return <FloatBar colors={colors} />;
}
