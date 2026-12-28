import { useControl, usePopup, useWindows } from "quickzsh";
import { Bar, useBarPosition, type PanelName } from "./components/Bar";
import { Dashboard } from "./components/Dashboard";
import { CONTENT_WIDTH, Panel } from "./components/Panel";
import { AppMenu } from "./components/menus/AppMenu";
import { AppsMenu } from "./components/menus/AppsMenu";
import { BatteryMenu } from "./components/menus/BatteryMenu";
import type { MenuStyle } from "./components/menus/Menu";
import { PowerMenu } from "./components/menus/PowerMenu";
import { SoundMenu } from "./components/menus/SoundMenu";
import { WifiMenu } from "./components/menus/WifiMenu";

export const colors = {
  glass: "#191724a0",
  edge: "#ffffff1f",
  card: "#ffffff12",
  track: "#ffffff14",
  hover: "#ffffff1a",
  base: "#191724",
  text: "#e0def4",
  mutedText: "#a5a1bd",
  empty: "#ffffff55",
  love: "#eb6f92",
  gold: "#f6c177",
  rose: "#ebbcba",
  foam: "#9ccfd8",
  iris: "#c4a7e7",
};

export const menuStyle: MenuStyle = {
  text: colors.text,
  mutedText: colors.mutedText,
  accent: colors.rose,
  onAccent: colors.base,
  warning: colors.love,
  card: colors.card,
  hover: colors.hover,
  track: colors.track,
  radius: 16,
};

export const summary = "Glass pills and dashboard";

export default function RosePineTheme() {
  const { open, toggle, close } = usePopup<PanelName>();
  const { apps } = useWindows();
  const position = useBarPosition();
  useControl("rose-pine", () => toggle("dashboard"));
  if (!position) return null;

  const frontApp = apps.find((app) => app.active);
  const panel = (name: PanelName) => ({ name, y: position.panelY, onClose: () => close(name) });
  const menu = (name: PanelName, accent: string) => ({
    style: { ...menuStyle, accent },
    width: CONTENT_WIDTH,
    onClose: () => close(name),
  });

  return (
    <>
      <Bar position={position} onOpen={toggle} />
      {open === "apps" && (
        <Panel {...panel("apps")} side="left">
          <AppsMenu {...menu("apps", colors.rose)} />
          <PowerMenu {...menu("apps", colors.rose)} />
        </Panel>
      )}
      {open === "app" && frontApp && (
        <Panel {...panel("app")} side="left">
          <AppMenu {...menu("app", colors.rose)} path={frontApp.path} name={frontApp.name} />
        </Panel>
      )}
      {open === "wifi" && (
        <Panel {...panel("wifi")}>
          <WifiMenu {...menu("wifi", colors.foam)} />
        </Panel>
      )}
      {open === "sound" && (
        <Panel {...panel("sound")}>
          <SoundMenu {...menu("sound", colors.iris)} />
        </Panel>
      )}
      {open === "battery" && (
        <Panel {...panel("battery")}>
          <BatteryMenu {...menu("battery", colors.gold)} />
        </Panel>
      )}
      {open === "dashboard" && <Dashboard {...panel("dashboard")} />}
    </>
  );
}
