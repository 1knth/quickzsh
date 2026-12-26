import { Box, Icon, Row, Spacer, Stack } from "quickzsh";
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

export function TaskbarPreview({ colors: previewColors = colors }: { colors?: TaskbarColors }) {
  return (
    <Stack width={216} height={122} gradient={["#20242c", "#363d49"]} gradientDirection="diagonal">
      <Box
        position="absolute"
        top={16}
        left={34}
        width={148}
        height={76}
        radius={6}
        background="#f4f5f71f"
        borderColor="#ffffff2e"
        borderWidth={1}
      />
      <Row
        position="absolute"
        left={0}
        bottom={0}
        width={216}
        height={20}
        align="center"
        gap={5}
        paddingX={7}
        background={previewColors.bar}
      >
        <Icon name="square.grid.2x2.fill" size={9} color={previewColors.text} />
        <Box width={11} height={11} radius={3} background="#5b9cf5" />
        <Box width={11} height={11} radius={3} background="#f0b35a" />
        <Box width={11} height={11} radius={3} background="#69c08b" />
        <Spacer />
        <Box width={30} height={5} radius={2.5} background={previewColors.mutedText} />
      </Row>
    </Stack>
  );
}

export const summary = "App buttons with window control";
export const preview = <TaskbarPreview colors={colors} />;

export default function TaskbarTheme() {
  return <Taskbar height={44} hideDock={false} colors={colors} />;
}
