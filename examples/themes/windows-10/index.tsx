import { useControl, usePopup } from "quickzsh";
import { useApps } from "./apps";
import { ActionCenter } from "./components/ActionCenter";
import { CONTENT_WIDTH, Flyout } from "./components/Flyout";
import { StartMenu } from "./components/StartMenu";
import { Taskbar } from "./components/Taskbar";
import { BatteryMenu } from "./components/menus/BatteryMenu";
import { CalendarMenu } from "./components/menus/CalendarMenu";
import type { MenuStyle } from "./components/menus/Menu";
import { SoundMenu } from "./components/menus/SoundMenu";
import { WifiMenu } from "./components/menus/WifiMenu";

export const colors = {
  bar: "#05070c",
  search: "#ffffff14",
  hover: "#ffffff1f",
  text: "#ffffff",
  mutedText: "#ffffffa6",
  accent: "#0a5bd8",
  underline: "#6db6ff",
  weather: "#1140a8",
  memory: "#4d8dff",
  tile: "#0b2a6b",
  graph: "#7cc0ff",
};

export const menuStyle: MenuStyle = {
  text: colors.text,
  mutedText: colors.mutedText,
  accent: colors.accent,
  onAccent: colors.text,
  warning: "#ff8f7d",
  card: colors.search,
  hover: colors.hover,
  track: "#ffffff26",
  radius: 0,
};

export const weather = { location: "San Francisco", latitude: 37.7749, longitude: -122.4194 };

export const summary = "Start menu with live tiles";

export default function Windows10Theme() {
  const apps = useApps();
  const popup = usePopup<string>();
  const { open, toggle, close } = popup;
  useControl("windows-10", () => toggle("start"));
  const menu = (name: string) => ({ style: menuStyle, width: CONTENT_WIDTH, onClose: () => close(name) });

  return (
    <>
      <Taskbar apps={apps} popup={popup} />
      {open === "start" && <StartMenu apps={apps} onClose={() => close("start")} />}
      {open === "battery" && (
        <Flyout name="battery" onClose={() => close("battery")}>
          <BatteryMenu {...menu("battery")} />
        </Flyout>
      )}
      {open === "wifi" && (
        <Flyout name="wifi" onClose={() => close("wifi")}>
          <WifiMenu {...menu("wifi")} />
        </Flyout>
      )}
      {open === "sound" && (
        <Flyout name="sound" onClose={() => close("sound")}>
          <SoundMenu {...menu("sound")} />
        </Flyout>
      )}
      {open === "calendar" && (
        <Flyout name="calendar" onClose={() => close("calendar")}>
          <CalendarMenu {...menu("calendar")} />
        </Flyout>
      )}
      {open === "actions" && (
        <Flyout name="actions" onClose={() => close("actions")}>
          <ActionCenter {...menu("actions")} />
        </Flyout>
      )}
    </>
  );
}
