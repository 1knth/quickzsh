/** @jsxImportSource quickzsh */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { useScreen, Widgets, type ComponentFn } from "quickzsh";
import { MusicTab, NotchIsland, OffTab, TimerTab, WeatherTab } from "../components/NotchIsland";

export interface Profile {
  id: string;
  name: string;
  summary: string;
  components: ComponentFn[];
  icon?: string;
  accent?: string;
  preview?: string;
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
    icon: "macwindow",
    accent: "#34d399",
  },
];

const STATE_DIR = join(homedir(), "Library", "Application Support", "quickzsh");
const ACTIVE_FILE = join(STATE_DIR, "active-profile");

export function loadProfile(filePath = ACTIVE_FILE, profiles = PROFILES): Profile {
  let id = "";
  try {
    id = existsSync(filePath) ? readFileSync(filePath, "utf8").trim() : "";
  } catch {}
  return profiles.find((profile) => profile.id === id) ?? profiles[0];
}

export function saveProfile(profile: Profile, filePath = ACTIVE_FILE) {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, profile.id);
}
