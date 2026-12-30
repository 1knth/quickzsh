import { useScreen } from "quickzsh";
import { MusicTab, NotchIsland, OffTab, TimerTab, WeatherTab } from "./components/NotchIsland";
import { Taskbar } from "./components/Taskbar";
import type { MenuStyle } from "./components/menus/Menu";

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

export function menuStyle({ text, mutedText, warning, hover, lines }: TaskbarColors, accent: string): MenuStyle {
  return { text, mutedText, accent, onAccent: "#ffffff", warning, card: hover, hover, track: lines, radius: 10 };
}

export const summary = "App buttons with window control";

export default function TaskbarTheme() {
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
      <Taskbar height={44} hideDock={false} colors={colors} />
    </>
  );
}
