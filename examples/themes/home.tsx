import { useScreen } from "quickzsh";
import { HomeBar, HomePreview, MusicTab, NotchIsland, OffTab, TimerTab, WeatherTab } from "quickzsh/parts";

const colors = {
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
