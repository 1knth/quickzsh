import { Box, Row, Spacer, Stack } from "quickzsh";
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

export function FloatPreview({ colors: previewColors = colors }: { colors?: Pick<FloatColors, "bar" | "accent"> }) {
  return (
    <Stack width={216} height={122} gradient={["#101319", "#1a1f2c"]} gradientDirection="diagonal">
      <Box position="absolute" top={0} left={76} width={64} height={12} radius={5} background="#000000" />
      <Row position="absolute" top={4} left={6} width={204} height={12} align="center">
        <Box
          width={54}
          height={12}
          radius={4}
          background={previewColors.bar}
          borderColor="#ffffff24"
          borderWidth={1}
        />
        <Spacer />
        <Box
          width={68}
          height={12}
          radius={4}
          background={previewColors.bar}
          borderColor={previewColors.accent}
          borderWidth={1}
        />
      </Row>
    </Stack>
  );
}

export const summary = "Flush notch-side top bar";
export const preview = <FloatPreview colors={colors} />;

export default function FloatTheme() {
  return <FloatBar colors={colors} />;
}
