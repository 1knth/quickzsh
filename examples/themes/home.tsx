import { useScreen, Widgets, type Theme } from "quickzsh";
import { HomeBar } from "../components/HomeBar";
import { MusicTab, NotchIsland, OffTab, TimerTab, WeatherTab } from "../components/NotchIsland";
import { HomePreview } from "../components/ThemePreviews";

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

function Island() {
  const { hasNotch } = useScreen();
  if (!hasNotch) return null;
  return (
    <NotchIsland
      id="island"
      defaultMode="music"
      weather={{ location: "San Francisco", latitude: 37.7749, longitude: -122.4194 }}
      timerPresets={[5, 15, 25]}
    >
      <MusicTab />
      <WeatherTab />
      <TimerTab />
      <OffTab />
    </NotchIsland>
  );
}

function Bar() {
  return <HomeBar height={30} colors={colors} />;
}

export default {
  name: "Home",
  summary: "Notch island & bottom bar",
  components: [Island, Bar, Widgets],
  preview: <HomePreview colors={colors} />,
  css: `
    :root { --accent: #7fb8a0; --glass: hud; --border: #ffffff1f; --radius: 14px; }
    #themes { background: #131b1cf2; border-color: #ffffff26; }
    #themes .ring { border-color: #7fb8a0; }
  `,
} satisfies Theme;
