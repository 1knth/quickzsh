import { useControl, usePopup } from "quickzsh";
import { Bar, type CardName } from "./components/Bar";
import { Card, CONTENT_WIDTH } from "./components/Card";
import { MusicCard } from "./components/MusicCard";
import { AppsMenu } from "./components/menus/AppsMenu";
import { BatteryMenu } from "./components/menus/BatteryMenu";
import { CalendarMenu } from "./components/menus/CalendarMenu";
import type { MenuStyle } from "./components/menus/Menu";
import { PowerMenu } from "./components/menus/PowerMenu";
import { SoundMenu } from "./components/menus/SoundMenu";
import { SystemMenu } from "./components/menus/SystemMenu";
import { WifiMenu } from "./components/menus/WifiMenu";

export const colors = {
  background: "#1d2021",
  raised: "#32302f",
  track: "#504945",
  text: "#ebdbb2",
  bright: "#fbf1c7",
  mutedText: "#a89984",
  red: "#fb4934",
  green: "#b8bb26",
  yellow: "#fabd2f",
  blue: "#83a598",
  aqua: "#8ec07c",
  orange: "#fe8019",
};

const menuStyle: MenuStyle = {
  text: colors.text,
  mutedText: colors.mutedText,
  accent: colors.yellow,
  onAccent: colors.background,
  warning: colors.red,
  card: colors.raised,
  hover: colors.track,
  track: colors.track,
  radius: 14,
};

export const summary = "Vertical bar with gauges and music";

export default function GruvboxTheme() {
  const { open, toggle, close } = usePopup<CardName>();
  useControl("gruvbox", () => toggle("music"));
  const menu = (name: CardName, accent: string) => ({
    style: { ...menuStyle, accent },
    width: CONTENT_WIDTH,
    onClose: () => close(name),
  });

  return (
    <>
      <Bar open={open} onOpen={toggle} />
      {open === "apps" && (
        <Card name="apps" anchor="top-left" onClose={() => close("apps")}>
          <AppsMenu {...menu("apps", colors.orange)} />
          <PowerMenu {...menu("apps", colors.orange)} />
        </Card>
      )}
      {open === "system" && (
        <Card name="system" anchor="left" onClose={() => close("system")}>
          <SystemMenu {...menu("system", colors.green)} />
        </Card>
      )}
      {open === "battery" && (
        <Card name="battery" anchor="left" onClose={() => close("battery")}>
          <BatteryMenu {...menu("battery", colors.aqua)} />
        </Card>
      )}
      {open === "music" && <MusicCard onClose={() => close("music")} />}
      {open === "wifi" && (
        <Card name="wifi" onClose={() => close("wifi")}>
          <WifiMenu {...menu("wifi", colors.blue)} />
        </Card>
      )}
      {open === "sound" && (
        <Card name="sound" onClose={() => close("sound")}>
          <SoundMenu {...menu("sound", colors.orange)} />
        </Card>
      )}
      {open === "calendar" && (
        <Card name="calendar" onClose={() => close("calendar")}>
          <CalendarMenu {...menu("calendar", colors.yellow)} />
        </Card>
      )}
    </>
  );
}
