/** @jsxImportSource quickzsh */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { useScreen, Widgets, type ComponentFn } from "quickzsh";
import { MusicTab, NotchIsland, OffTab, TimerTab, WeatherTab } from "../components/NotchIsland";
import Hyprland from "./hyprland";
import Noir from "./noir";
import Windows10 from "./windows-10";
import Windows11 from "./windows-11";

export interface Profile {
  id: string;
  name: string;
  summary: string;
  components: ComponentFn[];
  topSpace: number;
  bottomSpace: number;
}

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

export const PROFILES: Profile[] = [
  {
    id: "home",
    name: "Home",
    summary: "Island and widgets",
    components: [Island, Widgets],
    topSpace: 0,
    bottomSpace: 0,
  },
  {
    id: "windows-10",
    name: "Windows 10",
    summary: "Island and taskbar",
    components: [Island, Windows10],
    topSpace: 0,
    bottomSpace: 40,
  },
  {
    id: "windows-11",
    name: "Windows 11",
    summary: "Island and taskbar",
    components: [Island, Windows11],
    topSpace: 0,
    bottomSpace: 48,
  },
  {
    id: "hyprland",
    name: "Hyprland",
    summary: "Floating top bar",
    components: [Hyprland],
    topSpace: 44,
    bottomSpace: 0,
  },
  {
    id: "noir",
    name: "Noir",
    summary: "Black menu bar",
    components: [Noir],
    topSpace: 0,
    bottomSpace: 0,
  },
];

const STATE_DIR = join(homedir(), "Library", "Application Support", "quickzsh");
const ACTIVE_FILE = join(STATE_DIR, "active-profile");

export function loadProfile(filePath = ACTIVE_FILE): Profile {
  let id = "";
  try {
    id = existsSync(filePath) ? readFileSync(filePath, "utf8").trim() : "";
  } catch {}
  return PROFILES.find((profile) => profile.id === id) ?? PROFILES[0];
}

export function saveProfile(profile: Profile, filePath = ACTIVE_FILE) {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, profile.id);
}
