import { getWindowManager, useScreen } from "quickzsh";
import { MusicTab, NotchIsland, OffTab, TimerTab, WeatherTab } from "./components/NotchIsland";
import { WorkspaceDock } from "./components/WorkspaceDock";

export interface DockColors {
  bar: string;
  menus: string;
  card: string;
  track: string;
  text: string;
  mutedText: string;
  hover: string;
  selected: string;
  lines: string;
  warning: string;
  accent: string;
  onAccent: string;
}

export const colors: DockColors = {
  bar: "#1c1f24f2",
  menus: "#1c1f24fa",
  card: "#ffffff0f",
  track: "#0000004d",
  text: "#eef0f3",
  mutedText: "#a4acb8",
  hover: "#ffffff14",
  selected: "#ffffff1f",
  lines: "#ffffff24",
  warning: "#ff8f7d",
  accent: "#2f6ea3",
  onAccent: "#ffffff",
};

export const available = () => Boolean(getWindowManager());
export const summary = "Workspaces as cards";

export default function WorkspaceDockTheme() {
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
      <WorkspaceDock hideDock={false} colors={colors} />
    </>
  );
}
