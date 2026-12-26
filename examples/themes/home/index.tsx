import { Box, Row, Spacer, Stack, useScreen } from "quickzsh";
import { HomeBar } from "./components/HomeBar";
import { MusicTab, NotchIsland, OffTab, TimerTab, WeatherTab } from "./components/NotchIsland";

export interface HomeColors {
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
}

export const colors: HomeColors = {
  bar: "#22383a",
  menus: "#1b2d2ff2",
  text: "#f0f4f0",
  mutedText: "#aebfbb",
  hover: "#ffffff17",
  selected: "#ffffff26",
  lines: "#ffffff2b",
  warning: "#ff9f8a",
  accent: "#7fb8a0",
  badge: "#d5e8df",
  badgeText: "#1d3133",
};

export function HomePreview({ colors: previewColors = colors }: { colors?: HomeColors }) {
  return (
    <Stack width={216} height={122} gradient={["#1b2d2f", "#263f42"]} gradientDirection="diagonal">
      <Box
        position="absolute"
        top={0}
        left={70}
        width={76}
        height={14}
        radius={6}
        background="#000000"
        borderColor={previewColors.accent}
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
        background={previewColors.bar}
        borderColor="#ffffff24"
        borderWidth={1}
      >
        <Box width={34} height={6} radius={3} background={previewColors.badge} />
        <Spacer />
        <Box width={64} height={6} radius={3} background={previewColors.badge} />
      </Row>
    </Stack>
  );
}

export const summary = "Notch island & bottom bar";
export const preview = <HomePreview colors={colors} />;

export default function HomeTheme() {
  const { hasNotch } = useScreen();
  return (
    <>
      {hasNotch && (
        <NotchIsland
          defaultMode="music"
          weather={{ location: "San Francisco", latitude: 37.7749, longitude: -122.4194 }}
          timerPresets={[5, 15, 25]}
        >
          <MusicTab />
          <WeatherTab />
          <TimerTab />
          <OffTab />
        </NotchIsland>
      )}
      <HomeBar height={30} colors={colors} />
    </>
  );
}
