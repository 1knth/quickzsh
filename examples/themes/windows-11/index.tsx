import { useControl, usePopup } from "quickzsh";
import { CONTENT_WIDTH, Flyout } from "./components/Flyout";
import { QuickSettings } from "./components/QuickSettings";
import { Taskbar } from "./components/Taskbar";
import { AppsMenu } from "./components/menus/AppsMenu";
import { CalendarMenu } from "./components/menus/CalendarMenu";
import type { MenuStyle } from "./components/menus/Menu";
import { PowerMenu } from "./components/menus/PowerMenu";

export const colors = {
  frost: "#eef4ff8c",
  edge: "#ffffff90",
  text: "#10131a",
  mutedText: "#10131a99",
  button: "#ffffffb0",
  hover: "#ffffff80",
  track: "#10131a2e",
  footer: "#10131a0d",
  accent: "#0a63d1",
  onAccent: "#ffffff",
};

export const menuStyle: MenuStyle = {
  text: colors.text,
  mutedText: colors.mutedText,
  accent: colors.accent,
  onAccent: colors.onAccent,
  warning: "#b3261e",
  card: colors.hover,
  hover: colors.button,
  track: colors.track,
  radius: 10,
};

export const summary = "Frosted taskbar with quick settings";

export default function Windows11Theme() {
  const popup = usePopup<string>();
  const { open, toggle, close } = popup;
  useControl("windows-11", () => toggle("settings"));
  const menu = (name: string) => ({ style: menuStyle, width: CONTENT_WIDTH, onClose: () => close(name) });

  return (
    <>
      <Taskbar popup={popup} />
      {open === "start" && (
        <Flyout name="start" anchor="bottom" onClose={() => close("start")}>
          <AppsMenu {...menu("start")} />
          <PowerMenu {...menu("start")} />
        </Flyout>
      )}
      {open === "calendar" && (
        <Flyout name="calendar" onClose={() => close("calendar")}>
          <CalendarMenu {...menu("calendar")} />
        </Flyout>
      )}
      {open === "settings" && <QuickSettings onClose={() => close("settings")} />}
    </>
  );
}
