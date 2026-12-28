import {
  Box,
  Column,
  controlWindow,
  Icon,
  Image,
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
  useReservedBottom,
  useScreen,
  useState,
  type WindowSnapshot,
} from "quickzsh";
import type { TaskbarColors } from "..";
import { openPath, useTaskbarApps, type TaskbarApp } from "../apps";
import { batteryIcon, shortDate, shortTime, speakerIcon } from "../system";
import { ControlCenter } from "./ControlCenter";
import { AccessPrompt, AppMenu, CalendarPopup, StartMenu, WindowList } from "./Popups";

const EDGE = 6;
const START_WIDTH = 44;
const MAX_BUTTON_WIDTH = 46;
const MIN_BUTTON_WIDTH = 28;
const TRAY_WIDTH = 250;
const ACCESS_BUTTON_WIDTH = 176;
const SHOW_DESKTOP_WIDTH = 14;
const HOVER_OPEN_MS = 350;
const HOVER_CLOSE_MS = 250;

type Popup =
  | { kind: "start" }
  | { kind: "tray" }
  | { kind: "calendar" }
  | { kind: "access" }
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
  colors,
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
  colors: TaskbarColors;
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
  const iconSize = Math.max(18, Math.min(28, width - 8));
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
  colors,
  open,
  calendarOpen,
  onClick,
  onCalendar,
}: {
  height: number;
  accent: string;
  colors: TaskbarColors;
  open: boolean;
  calendarOpen: boolean;
  onClick: () => void;
  onCalendar: () => void;
}) {
  const audio = useAudio();
  const battery = useBattery();
  const network = useNetwork();
  const { now } = useClock(60_000);
  const lowBattery = battery.percent <= 15 && !battery.charging;
  return (
    <Row align="center">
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
        <Icon
          name={network.connected ? "wifi" : "wifi.slash"}
          size={13}
          color={network.connected ? colors.text : colors.warning}
        />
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
      </Row>
      <Column
        height={height - 8}
        align="end"
        justify="center"
        gap={1}
        paddingX={8}
        radius={8}
        background={calendarOpen ? colors.selected : "clear"}
        hover={{ background: calendarOpen ? colors.selected : colors.hover }}
        onClick={onCalendar}
      >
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
  colors,
}: {
  height?: number;
  hideDock?: boolean;
  colors: TaskbarColors;
}) {
  const { trusted, apps, togglePin } = useTaskbarApps();
  const { accentColor } = useAppearance();
  const { displays, width: fallbackWidth } = useScreen();
  const keepWindowsClear = useReservedBottom(height);
  const [popup, setPopup] = useState<Popup | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const screenWidth = displays.find(({ x, y }) => x === 0 && y === 0)?.width ?? fallbackWidth;
  const appsLeft = EDGE + START_WIDTH;
  const rightWidth = TRAY_WIDTH + SHOW_DESKTOP_WIDTH + (trusted ? 0 : ACCESS_BUTTON_WIDTH);
  const availableWidth = Math.max(0, screenWidth - appsLeft - rightWidth);
  const buttonWidth = Math.max(
    MIN_BUTTON_WIDTH,
    Math.min(MAX_BUTTON_WIDTH, Math.floor(availableWidth / Math.max(1, apps.length))),
  );
  const visibleApps = apps.slice(0, Math.max(1, Math.floor(availableWidth / buttonWidth)));

  const popupPath = popup?.kind === "windows" || popup?.kind === "menu" ? popup.path : undefined;
  const popupIndex = visibleApps.findIndex((app) => app.path === popupPath);
  const popupApp = visibleApps[popupIndex];
  const popupCenter = appsLeft + (popupIndex + 0.5) * buttonWidth;

  const show = (next: Popup | null) => {
    clearTimeout(hoverTimer.current);
    setPopup(next);
  };
  const closeOwn = (kind: Popup["kind"]) => () => {
    clearTimeout(hoverTimer.current);
    setPopup((current) => (current?.kind === kind ? null : current));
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
    <>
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
            {visibleApps.map((app) => (
              <AppButton
                key={app.path}
                app={app}
                width={buttonWidth}
                height={height}
                accent={accentColor}
                colors={colors}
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
                background={popup?.kind === "access" ? colors.selected : colors.hover}
                hover={{ background: colors.selected }}
                press={{ scale: 0.96 }}
                onClick={() => show(popup?.kind === "access" ? null : { kind: "access" })}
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
              colors={colors}
              open={popup?.kind === "tray"}
              calendarOpen={popup?.kind === "calendar"}
              onClick={() => show(popup?.kind === "tray" ? null : { kind: "tray" })}
              onCalendar={() => show(popup?.kind === "calendar" ? null : { kind: "calendar" })}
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
          colors={colors}
          onHoverStart={() => clearTimeout(hoverTimer.current)}
          onHoverEnd={closeSoon}
          onMenu={(windowId) => show({ kind: "menu", path: popupApp.path, windowId })}
          onClose={closeOwn("windows")}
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
          colors={colors}
          onTogglePin={() => togglePin(popupApp)}
          onClose={closeOwn("menu")}
        />
      )}
      {popup?.kind === "start" && (
        <StartMenu marginY={height + 6} accent={accentColor} colors={colors} onClose={closeOwn("start")} />
      )}
      {popup?.kind === "calendar" && (
        <CalendarPopup marginY={height + 6} accent={accentColor} colors={colors} onClose={closeOwn("calendar")} />
      )}
      {popup?.kind === "access" && !trusted && (
        <AccessPrompt marginY={height + 6} accent={accentColor} colors={colors} onClose={closeOwn("access")} />
      )}
      {popup?.kind === "tray" && (
        <ControlCenter
          at="bottom-right"
          screen="primary"
          marginY={height + 6}
          colors={{ ...colors, accent: accentColor, badge: accentColor, badgeText: "#ffffff" }}
          onClose={closeOwn("tray")}
        />
      )}
    </>
  );
}
