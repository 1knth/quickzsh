/** @jsxImportSource quickzsh */
import {
  Box,
  Column,
  controlWindow,
  Icon,
  Image,
  requestWindowAccess,
  Row,
  Spacer,
  Stack,
  Surface,
  Text,
  useAppearance,
  useAudio,
  useBattery,
  useClock,
  useNetwork,
  useRef,
  useScreen,
  useState,
  useWindowManager,
  type WindowSnapshot,
} from "quickzsh";
import { ControlCenter } from "./ControlCenter";
import { batteryIcon, shortDate, shortTime, speakerIcon } from "./system";
import { openPath, useTaskbarApps, type TaskbarApp } from "./taskbar-apps";
import { AppMenu, StartMenu, WindowList } from "./TaskbarPopups";
import { ALERT, BACKGROUND, DIM, HIDE_DOCK, HOVER, LINE, PANEL, SELECTED, TEXT } from "./taskbar-theme";

export const BAR_HEIGHT = 44;
const EDGE = 6;
const START_WIDTH = 44;
const MAX_BUTTON_WIDTH = 46;
const TRAY_WIDTH = 330;
const HOVER_OPEN_MS = 350;
const HOVER_CLOSE_MS = 250;

type Popup =
  | { kind: "start" }
  | { kind: "tray" }
  | { kind: "windows"; path: string }
  | { kind: "menu"; path: string; windowId?: number };

function currentWindow(windows: WindowSnapshot[]): WindowSnapshot | undefined {
  const open = windows.filter((window) => !window.minimized);
  return open.find((window) => window.focused) ?? open[0] ?? windows[0];
}

function AppButton({
  app,
  width,
  accent,
  highlighted,
  onClick,
  onRightClick,
  onHoverStart,
  onHoverEnd,
}: {
  app: TaskbarApp;
  width: number;
  accent: string;
  highlighted: boolean;
  onClick: () => void;
  onRightClick: () => void;
  onHoverStart: () => void;
  onHoverEnd: () => void;
}) {
  const { running } = app;
  const active = running?.active ?? false;
  const windowCount = running?.windows.length ?? 0;
  const tucked = running && (running.hidden || (windowCount > 0 && running.windows.every((window) => window.minimized)));
  const markerWidth = active ? 18 : windowCount > 1 ? 10 : 5;
  const iconSize = Math.min(28, width - 6);
  return (
    <Stack
      width={width}
      height={BAR_HEIGHT}
      onClick={onClick}
      onRightClick={onRightClick}
      onHoverStart={onHoverStart}
      onHoverEnd={onHoverEnd}
    >
      <Stack
        width={width - 4}
        height={36}
        radius={8}
        background={active || highlighted ? SELECTED : "clear"}
        hover={{ background: active || highlighted ? SELECTED : HOVER }}
        press={{ scale: 0.94 }}
      >
        <Image src={app.path} width={iconSize} height={iconSize} opacity={tucked ? 0.5 : 1} />
      </Stack>
      {running && (
        <Box
          position="absolute"
          x={(width - markerWidth) / 2}
          y={BAR_HEIGHT - 4}
          width={markerWidth}
          height={3}
          radius={1.5}
          background={active ? accent : "#ffffff80"}
          spring="snappy"
        />
      )}
    </Stack>
  );
}

function Tray({ accent, open, onClick }: { accent: string; open: boolean; onClick: () => void }) {
  const audio = useAudio();
  const battery = useBattery();
  const network = useNetwork();
  const { now } = useClock();
  const lowBattery = battery.percent <= 15 && !battery.charging;
  return (
    <Row
      height={36}
      align="center"
      gap={11}
      paddingX={10}
      radius={8}
      background={open ? SELECTED : "clear"}
      hover={{ background: open ? SELECTED : HOVER }}
      onClick={onClick}
    >
      <Icon name={network.connected ? "wifi" : "wifi.slash"} size={13} color={network.connected ? TEXT : ALERT} />
      <Icon name={speakerIcon(audio.volume, audio.muted)} size={13} color={TEXT} />
      {battery.hasBattery && (
        <Row align="center" gap={5}>
          <Icon
            name={batteryIcon(battery.percent, battery.charging)}
            width={22}
            size={13}
            color={lowBattery ? ALERT : battery.charging ? accent : TEXT}
          />
          <Text size={12} color={lowBattery ? ALERT : TEXT} tabular>
            {`${battery.percent}%`}
          </Text>
        </Row>
      )}
      <Column align="end" gap={1}>
        <Text size={12} weight="semibold" color={TEXT} tabular>
          {shortTime(now)}
        </Text>
        <Text size={11} color={DIM} tabular>
          {shortDate(now)}
        </Text>
      </Column>
    </Row>
  );
}

export function Taskbar() {
  const { trusted, apps, togglePin } = useTaskbarApps();
  const { accentColor } = useAppearance();
  const { displays, width: fallbackWidth } = useScreen();
  const wm = useWindowManager();
  const [popup, setPopup] = useState<Popup | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const screenWidth = displays.find(({ x, y }) => x === 0 && y === 0)?.width ?? fallbackWidth;
  const appsLeft = EDGE + START_WIDTH;
  const buttonWidth = Math.min(MAX_BUTTON_WIDTH, Math.floor((screenWidth - appsLeft - TRAY_WIDTH) / apps.length));

  const popupPath = popup?.kind === "windows" || popup?.kind === "menu" ? popup.path : undefined;
  const popupIndex = apps.findIndex((app) => app.path === popupPath);
  const popupApp = apps[popupIndex];
  const popupCenter = appsLeft + (popupIndex + 0.5) * buttonWidth;

  const show = (next: Popup | null) => {
    clearTimeout(hoverTimer.current);
    setPopup(next);
  };
  const closeSoon = () => {
    clearTimeout(hoverTimer.current);
    if (popup === null || popup.kind === "windows") {
      hoverTimer.current = setTimeout(() => setPopup(null), HOVER_CLOSE_MS);
    }
  };
  const hoverApp = (app: TaskbarApp) => {
    clearTimeout(hoverTimer.current);
    const next: Popup = { kind: "windows", path: app.path };
    if (popup === null) {
      hoverTimer.current = setTimeout(() => setPopup(next), HOVER_OPEN_MS);
    } else if (popup.kind === "windows") {
      setPopup(next);
    }
  };
  const clickApp = (app: TaskbarApp) => {
    const windows = app.running?.windows ?? [];
    const target = currentWindow(windows);
    if (!target) {
      openPath(app.path);
      show(null);
    } else if (!app.running!.active || target.minimized) {
      controlWindow(target.id, "focus");
      show(null);
    } else if (windows.length === 1) {
      controlWindow(target.id, "minimize");
      show(null);
    } else {
      show({ kind: "windows", path: app.path });
    }
  };

  return (
    <>
      <Surface
        id="taskbar"
        anchor="bottom-left"
        screen="primary"
        marginX={0}
        marginY={0}
        width="100%"
        height={BAR_HEIGHT}
        radius={0}
        level="status"
        background={BACKGROUND}
        rememberPosition={false}
        replacesDock={HIDE_DOCK}
        reserveSpace={!wm.connected}
      >
        <Stack height={BAR_HEIGHT} align="stretch" justify="start">
          <Box height={1} background={LINE} />
          <Row height={BAR_HEIGHT} align="center" paddingLeft={EDGE}>
            <Stack
              width={START_WIDTH - 4}
              height={36}
              radius={8}
              background={popup?.kind === "start" ? SELECTED : "clear"}
              hover={{ background: SELECTED }}
              onClick={() => show(popup?.kind === "start" ? null : { kind: "start" })}
            >
              <Icon name="square.grid.2x2.fill" size={17} color={TEXT} />
            </Stack>
            <Spacer width={4} flex={0} />
            {apps.map((app) => (
              <AppButton
                key={app.path}
                app={app}
                width={buttonWidth}
                accent={accentColor}
                highlighted={popupApp === app}
                onClick={() => clickApp(app)}
                onRightClick={() => show({ kind: "menu", path: app.path })}
                onHoverStart={() => hoverApp(app)}
                onHoverEnd={closeSoon}
              />
            ))}
            <Spacer />
            {!trusted && (
              <Row
                height={28}
                align="center"
                gap={6}
                paddingX={10}
                radius={8}
                background={SELECTED}
                onClick={requestWindowAccess}
              >
                <Icon name="macwindow.badge.plus" size={12} color={accentColor} />
                <Text size={12} weight="medium" color={TEXT}>
                  Allow window control
                </Text>
              </Row>
            )}
            <Tray
              accent={accentColor}
              open={popup?.kind === "tray"}
              onClick={() => show(popup?.kind === "tray" ? null : { kind: "tray" })}
            />
            <Stack
              width={14}
              height={BAR_HEIGHT}
              hover={{ background: HOVER }}
              onClick={() => openPath("-a", "Mission Control", "--args", "1")}
            >
              <Box width={1} height={18} background="#ffffff40" />
            </Stack>
          </Row>
        </Stack>
      </Surface>
      {popup?.kind === "windows" && popupApp && (
        <WindowList
          app={popupApp}
          center={popupCenter}
          screenWidth={screenWidth}
          marginY={BAR_HEIGHT + 6}
          accent={accentColor}
          onHoverStart={() => clearTimeout(hoverTimer.current)}
          onHoverEnd={closeSoon}
          onMenu={(windowId) => show({ kind: "menu", path: popupApp.path, windowId })}
          onClose={() => show(null)}
        />
      )}
      {popup?.kind === "menu" && popupApp && (
        <AppMenu
          app={popupApp}
          window={
            popupApp.running?.windows.find(({ id }) => id === popup.windowId) ??
            currentWindow(popupApp.running?.windows ?? [])
          }
          center={popupCenter}
          screenWidth={screenWidth}
          marginY={BAR_HEIGHT + 6}
          hasSecondDisplay={displays.length > 1}
          onTogglePin={() => togglePin(popupApp)}
          onClose={() => show(null)}
        />
      )}
      {popup?.kind === "start" && <StartMenu marginY={BAR_HEIGHT + 6} onClose={() => show(null)} />}
      {popup?.kind === "tray" && (
        <ControlCenter
          at="bottom-right"
          screen="primary"
          marginY={BAR_HEIGHT + 6}
          palette={{
            background: PANEL,
            borderColor: LINE,
            accent: accentColor,
            badge: accentColor,
            onBadge: "#ffffff",
          }}
          onClose={() => show(null)}
        />
      )}
    </>
  );
}
