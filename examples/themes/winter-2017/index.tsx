import { useScreen } from "quickzsh";
import { LakeClock } from "./components/LakeClock";
import { MusicTab, NotchIsland, OffTab, TimerTab, WeatherTab } from "./components/NotchIsland";
import { WinterBar } from "./components/WinterBar";

export interface WinterColors {
  bar: string;
  menus: string;
  card: string;
  track: string;
  clock: string;
  text: string;
  mutedText: string;
  hover: string;
  selected: string;
  lines: string;
  warning: string;
  accent: string;
  onAccent: string;
}

export const colors: WinterColors = {
  bar: "#141c23dc",
  menus: "#12191ff5",
  card: "#cbd6df14",
  track: "#0000004d",
  clock: "#141c238a",
  text: "#eef3f7",
  mutedText: "#9aaab8",
  hover: "#cbd6df1e",
  selected: "#cbd6df30",
  lines: "#cbd6df24",
  warning: "#d99b91",
  accent: "#dfe8ef",
  onAccent: "#1b2831",
};

export const summary = "Misty pill bar & desktop clock";

export default function Winter2017Theme() {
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
      <LakeClock colors={colors} />
      <WinterBar colors={colors} />
    </>
  );
}
