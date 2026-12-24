/** @jsxImportSource quickzsh */
import { Box, Icon, Row, Spacer, Stack } from "quickzsh";
import type { AccentColors, BarColors, DockColors } from "./colors";

export function HomePreview({ colors }: { colors: AccentColors }) {
  return (
    <Stack
      width={216}
      height={122}
      gradient={["#1b2d2f", "#263f42"]}
      gradientDirection="diagonal"
    >
      <Box
        position="absolute"
        top={0}
        left={70}
        width={76}
        height={14}
        radius={6}
        background="#000000"
        borderColor={colors.accent}
        borderWidth={1}
      />
      <Row
        position="absolute"
        left={0}
        bottom={0}
        width={216}
        height={18}
        align="center"
        paddingX={8}
        background={colors.bar}
        borderColor="#ffffff24"
        borderWidth={1}
      >
        <Box width={34} height={6} radius={3} background={colors.badge} />
        <Spacer />
        <Box width={64} height={6} radius={3} background={colors.badge} />
      </Row>
    </Stack>
  );
}

export function FloatPreview({ colors }: { colors: AccentColors }) {
  return (
    <Stack width={216} height={122} gradient={["#101319", "#1a1f2c"]} gradientDirection="diagonal">
      <Box
        position="absolute"
        top={0}
        left={76}
        width={64}
        height={12}
        radius={5}
        background="#000000"
      />
      <Row position="absolute" top={4} left={6} width={204} height={12} align="center">
        <Box
          width={54}
          height={12}
          radius={4}
          background={colors.bar}
          borderColor="#ffffff24"
          borderWidth={1}
        />
        <Spacer />
        <Box
          width={68}
          height={12}
          radius={4}
          background={colors.bar}
          borderColor={colors.accent}
          borderWidth={1}
        />
      </Row>
    </Stack>
  );
}

export function TaskbarPreview({ colors }: { colors: BarColors }) {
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
        background={colors.bar}
      >
        <Icon name="square.grid.2x2.fill" size={9} color={colors.text} />
        <Box width={11} height={11} radius={3} background="#5b9cf5" />
        <Box width={11} height={11} radius={3} background="#f0b35a" />
        <Box width={11} height={11} radius={3} background="#69c08b" />
        <Spacer />
        <Box width={30} height={5} radius={2.5} background={colors.mutedText} />
      </Row>
    </Stack>
  );
}

export function WorkspaceDockPreview({ colors }: { colors: DockColors }) {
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
        background={colors.bar}
        borderColor={colors.lines}
        borderWidth={1}
      >
        <Row width={36} height={17} radius={4} align="center" justify="center" gap={3} background={colors.accent}>
          <Box width={9} height={9} radius={2.5} background="#5b9cf5" />
          <Box width={9} height={9} radius={2.5} background="#69c08b" />
        </Row>
        <Row width={36} height={17} align="center" justify="center">
          <Box width={9} height={9} radius={2.5} background="#f0b35a" />
        </Row>
        <Box width={36} height={17} radius={4} background={colors.selected} />
      </Row>
    </Stack>
  );
}
