import { Box, getWindowManager, Row, Stack } from "quickzsh";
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

export function WorkspaceDockPreview({ colors: previewColors = colors }: { colors?: DockColors }) {
  return (
    <Stack width={216} height={122} gradient={["#2a3038", "#48525f"]} gradientDirection="diagonal">
      <Box position="absolute" top={10} left={10} width={112} height={74} radius={5} background="#20242a" />
      <Box position="absolute" top={10} left={128} width={78} height={74} radius={5} background="#20242a" />
      <Row
        position="absolute"
        left={43}
        bottom={6}
        width={130}
        height={24}
        align="center"
        justify="center"
        gap={4}
        radius={7}
        background={previewColors.bar}
        borderColor={previewColors.lines}
        borderWidth={1}
      >
        <Row width={36} height={17} radius={4} align="center" justify="center" gap={3} background={previewColors.accent}>
          <Box width={9} height={9} radius={2.5} background="#5b9cf5" />
          <Box width={9} height={9} radius={2.5} background="#69c08b" />
        </Row>
        <Row width={36} height={17} radius={4} align="center" justify="center">
          <Box width={9} height={9} radius={2.5} background="#f0b35a" />
        </Row>
        <Box width={36} height={17} radius={4} background={previewColors.selected} />
      </Row>
    </Stack>
  );
}

export const available = () => Boolean(getWindowManager());
export const summary = "Workspaces as cards";
export const preview = <WorkspaceDockPreview colors={colors} />;

export default function WorkspaceDockTheme() {
  return <WorkspaceDock hideDock={false} colors={colors} />;
}
