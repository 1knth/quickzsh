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
  useContext,
  useNetwork,
  useReservedBottom,
  useRef,
  useScreen,
  useState,
  type WindowSnapshot,
} from "quickzsh";
import { TASKBAR_COLORS, type BarColors } from "./colors";
import { ControlCenter } from "./ControlCenter";
import { batteryIcon, shortDate, shortTime, speakerIcon } from "./system";
import { openPath, useTaskbarApps, type TaskbarApp } from "./taskbar-apps";
import { AppMenu, StartMenu, TaskbarColors, WindowList } from "./TaskbarPopups";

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
  height,
  accent,
  highlighted,
  onClick,
  onRightClick,
  onHoverStart,
  onHoverEnd,
}: {
  app: TaskbarApp;
  width: number;
  height: number;
  accent: string;
  highlighted: boolean;
  onClick: () => void;
  onRightClick: () => void;
  onHoverStart: () => void;
  onHoverEnd: () => void;
}) {
  const colors = useContext(TaskbarColors);
  const { running } = app;
  const active = running?.active ?? false;
  const windowCount = running?.windows.length ?? 0;
  const tucked = running && (running.hidden || (windowCount > 0 && running.windows.every((window) => window.minimized)));
  const markerWidth = active ? 18 : windowCount > 1 ? 10 : 5;
  const iconSize = Math.min(28, width - 6);
  return (
    <Stack
      width={width}
      height={height}
      onClick={onClick}
      onRightClick={onRightClick}
      onHoverStart={onHoverStart}
      onHoverEnd={onHoverEnd}
    >
      <Stack
        width={width - 4}
        height={height - 8}
        radius={8}
        background={active || highlighted ? colors.selected : "clear"}
        hover={{ background: active || highlighted ? colors.selected : colors.hover }}
        press={{ scale: 0.94 }}
      >
        <Image src={app.path} width={iconSize} height={iconSize} opacity={tucked ? 0.5 : 1} />
      </Stack>
      {running && (
        <Box
          position="absolute"
          x={(width - markerWidth) / 2}
          y={height - 4}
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

function Tray({
  height,
  accent,
  open,
  onClick,
}: {
  height: number;
  accent: string;
  open: boolean;
  onClick: () => void;
}) {
  const colors = useContext(TaskbarColors);
  const audio = useAudio();
  const battery = useBattery();
  const network = useNetwork();
  const { now } = useClock();
  const lowBattery = battery.percent <= 15 && !battery.charging;
  return (
    <Row
      height={height - 8}
      align="center"
      gap={11}
      paddingX={10}
      radius={8}
      background={open ? colors.selected : "clear"}
      hover={{ background: open ? colors.selected : colors.hover }}
      onClick={onClick}
    >
      <Icon name={network.connected ? "wifi" : "wifi.slash"} size={13} color={network.connected ? colors.text : colors.warning} />
      <Icon name={speakerIcon(audio.volume, audio.muted)} size={13} color={colors.text} />
      {battery.hasBattery && (
        <Row align="center" gap={5}>
          <Icon
            name={batteryIcon(battery.percent, battery.charging)}
            width={22}
            size={13}
            color={lowBattery ? colors.warning : battery.charging ? accent : colors.text}
          />
          <Text size={12} color={lowBattery ? colors.warning : colors.text} tabular>
            {`${battery.percent}%`}
          </Text>
        </Row>
      )}
      <Column align="end" gap={1}>
        <Text size={12} weight="semibold" color={colors.text} tabular>
          {shortTime(now)}
        </Text>
        <Text size={11} color={colors.mutedText} tabular>
          {shortDate(now)}
        </Text>
      </Column>
    </Row>
  );
}

export function Taskbar({
  height = 44,
  hideDock = false,
  colors: customColors,
}: {
  height?: number;
  hideDock?: boolean;
  colors?: Partial<BarColors>;
}) {
  const colors = { ...TASKBAR_COLORS, ...customColors };
  const { trusted, apps, togglePin } = useTaskbarApps();
  const { accentColor } = useAppearance();
  const { displays, width: fallbackWidth } = useScreen();
  const keepWindowsClear = useReservedBottom(height);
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
    } else if (!app.running!.active || app.running!.hidden || target.minimized) {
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
    <TaskbarColors.Provider value={colors}>
      <Surface
        id="taskbar"
        anchor="bottom-left"
        screen="primary"
        marginX={0}
        marginY={0}
        width="100%"
        height={height}
        radius={0}
        level={hideDock ? "status" : "floating"}
        background={colors.bar}
        rememberPosition={false}
        replacesDock={hideDock}
        reserveSpace={keepWindowsClear}
      >
        <Stack height={height} align="stretch" justify="start">
          <Box height={1} background={colors.lines} />
          <Row height={height} align="center" paddingLeft={EDGE}>
            <Stack
              width={START_WIDTH - 4}
              height={height - 8}
              radius={8}
              background={popup?.kind === "start" ? colors.selected : "clear"}
              hover={{ background: colors.selected }}
              onClick={() => show(popup?.kind === "start" ? null : { kind: "start" })}
            >
              <Icon name="square.grid.2x2.fill" size={17} color={colors.text} />
            </Stack>
            <Spacer width={4} flex={0} />
            {apps.map((app) => (
              <AppButton
                key={app.path}
                app={app}
                width={buttonWidth}
                height={height}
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
                background={colors.selected}
                onClick={requestWindowAccess}
              >
                <Icon name="macwindow.badge.plus" size={12} color={accentColor} />
                <Text size={12} weight="medium" color={colors.text}>
                  Allow window control
                </Text>
              </Row>
            )}
            <Tray
              height={height}
              accent={accentColor}
              open={popup?.kind === "tray"}
              onClick={() => show(popup?.kind === "tray" ? null : { kind: "tray" })}
            />
            <Stack
              width={14}
              height={height}
              hover={{ background: colors.hover }}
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
          marginY={height + 6}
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
          marginY={height + 6}
          hasSecondDisplay={displays.length > 1}
          onTogglePin={() => togglePin(popupApp)}
          onClose={() => show(null)}
        />
      )}
      {popup?.kind === "start" && <StartMenu marginY={height + 6} onClose={() => show(null)} />}
      {popup?.kind === "tray" && (
        <ControlCenter
          at="bottom-right"
          screen="primary"
          marginY={height + 6}
          colors={{ ...colors, accent: accentColor, badge: accentColor, badgeText: "#ffffff" }}
          onClose={() => show(null)}
        />
      )}
    </TaskbarColors.Provider>
  );
}
