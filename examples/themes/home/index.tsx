import { useScreen } from "quickzsh";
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

export const summary = "Notch island & bottom bar";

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
