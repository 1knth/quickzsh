import { existsSync } from "node:fs";
import {
  Box,
  Column,
  controlApp,
  controlWindow,
  Icon,
  Image,
  placeWindow,
  requestWindowAccess,
  Row,
  Spacer,
  Stack,
  Surface,
  Text,
  type Child,
  type WindowFrame,
  type WindowSnapshot,
} from "quickzsh";
import type { TaskbarColors } from "..";
import { openPath, type TaskbarApp } from "../apps";
import { openSettings } from "../system";

const LIST_WIDTH = 300;
const MENU_WIDTH = 232;
const ACCESS_WIDTH = 328;
const MAX_LISTED_WINDOWS = 14;
const FILL: WindowFrame = [0, 0, 1, 1];

const LAYOUTS: { icon: string; frame: WindowFrame }[] = [
  { icon: "rectangle.fill", frame: FILL },
  { icon: "rectangle.lefthalf.filled", frame: [0, 0, 0.5, 1] },
  { icon: "rectangle.righthalf.filled", frame: [0.5, 0, 0.5, 1] },
  { icon: "rectangle.center.inset.filled", frame: [0.15, 0.08, 0.7, 0.84] },
  { icon: "rectangle.inset.topleft.filled", frame: [0, 0, 0.5, 0.5] },
  { icon: "rectangle.inset.topright.filled", frame: [0.5, 0, 0.5, 0.5] },
  { icon: "rectangle.inset.bottomleft.filled", frame: [0, 0.5, 0.5, 0.5] },
  { icon: "rectangle.inset.bottomright.filled", frame: [0.5, 0.5, 0.5, 0.5] },
];

function Panel({
  id,
  x,
  marginY,
  width,
  colors,
  onClose,
  children,
}: {
  id: string;
  x: number;
  marginY: number;
  width: number;
  colors: TaskbarColors;
  onClose?: () => void;
  children?: Child;
}) {
  return (
    <Surface
      id={id}
      anchor="bottom-left"
      screen="primary"
      x={x}
      marginY={marginY}
      width={width}
      level="status"
      radius={12}
      background={colors.menus}
      borderColor={colors.lines}
      borderWidth={1}
      shadow
      rememberPosition={false}
      enter="fade"
      onClickOutside={onClose}
    >
      {children}
    </Surface>
  );
}

function centeredLeft(center: number, width: number, screenWidth: number): number {
  return Math.round(Math.max(8, Math.min(screenWidth - width - 8, center - width / 2)));
}

function MenuRow({
  icon,
  label,
  color,
  colors,
  onClick,
}: {
  icon: string;
  label: string;
  color?: string;
  colors: TaskbarColors;
  onClick: () => void;
}) {
  return (
    <Row
      height={30}
      align="center"
      gap={10}
      paddingX={9}
      radius={7}
      hover={{ background: colors.hover }}
      onClick={onClick}
    >
      <Icon name={icon} width={18} size={13} color={color ?? colors.text} />
      <Text size={12.5} color={color ?? colors.text} maxWidth={170}>
        {label}
      </Text>
    </Row>
  );
}

function Divider({ colors }: { colors: TaskbarColors }) {
  return <Box height={1} background={colors.lines} />;
}

function WindowButton({
  icon,
  colors,
  onClick,
}: {
  icon: string;
  colors: TaskbarColors;
  onClick: () => void;
}) {
  return (
    <Stack width={26} height={26} radius={6} hover={{ background: colors.selected }} onClick={onClick}>
      <Icon name={icon} size={10.5} weight="semibold" color={colors.mutedText} />
    </Stack>
  );
}

export function WindowList({
  app,
  center,
  screenWidth,
  marginY,
  accent,
  colors,
  onHoverStart,
  onHoverEnd,
  onMenu,
  onClose,
}: {
  app: TaskbarApp;
  center: number;
  screenWidth: number;
  marginY: number;
  accent: string;
  colors: TaskbarColors;
  onHoverStart: () => void;
  onHoverEnd: () => void;
  onMenu: (windowId: number) => void;
  onClose: () => void;
}) {
  const windows = app.running?.windows ?? [];
  const width = windows.length > 0 ? LIST_WIDTH : Math.min(LIST_WIDTH, app.name.length * 8 + 30);
  return (
    <Panel
      id="taskbar-windows"
      x={centeredLeft(center, width, screenWidth)}
      marginY={marginY}
      width={width}
      colors={colors}
    >
      <Column padding={6} gap={2} align="stretch" onHoverStart={onHoverStart} onHoverEnd={onHoverEnd}>
        <Row height={22} align="center" justify={windows.length > 0 ? "start" : "center"} paddingX={8}>
          <Text size={12} weight="semibold" color={windows.length > 0 ? colors.mutedText : colors.text} maxWidth={250}>
            {app.name}
          </Text>
        </Row>
        {windows.slice(0, MAX_LISTED_WINDOWS).map((window) => {
          const focused = app.running!.active && window.focused;
          return (
            <Row
              key={String(window.id)}
              height={34}
              align="center"
              gap={2}
              paddingLeft={8}
              paddingRight={4}
              radius={8}
              background={focused ? colors.hover : "clear"}
              hover={{ background: colors.selected }}
              onClick={() => {
                controlWindow(window.id, "focus");
                onClose();
              }}
              onRightClick={() => onMenu(window.id)}
            >
              <Box width={3} height={14} radius={1.5} background={focused ? accent : "clear"} />
              <Row flex={1} paddingLeft={6}>
                <Text size={12.5} color={window.minimized ? colors.mutedText : colors.text} maxWidth={176}>
                  {window.title || app.name}
                </Text>
              </Row>
              <WindowButton
                icon={window.minimized ? "arrow.up" : "minus"}
                colors={colors}
                onClick={() => controlWindow(window.id, window.minimized ? "focus" : "minimize")}
              />
              <WindowButton icon="square" colors={colors} onClick={() => placeWindow(window.id, FILL)} />
              <WindowButton icon="xmark" colors={colors} onClick={() => controlWindow(window.id, "close")} />
            </Row>
          );
        })}
        {windows.length > MAX_LISTED_WINDOWS && (
          <Row height={22} align="center" paddingX={8}>
            <Text size={11.5} color={colors.mutedText}>
              {`${windows.length - MAX_LISTED_WINDOWS} more`}
            </Text>
          </Row>
        )}
      </Column>
    </Panel>
  );
}

function LayoutPicker({ colors, onPick }: { colors: TaskbarColors; onPick: (frame: WindowFrame) => void }) {
  const rows = [LAYOUTS.slice(0, 4), LAYOUTS.slice(4)];
  return (
    <Column gap={4} align="stretch">
      {rows.map((layouts, index) => (
        <Row key={String(index)} gap={4}>
          {layouts.map(({ icon, frame }) => (
            <Stack
              key={icon}
              width={52}
              height={36}
              radius={7}
              background={colors.hover}
              hover={{ background: colors.selected }}
              onClick={() => onPick(frame)}
            >
              <Icon name={icon} size={18} color={colors.text} />
            </Stack>
          ))}
        </Row>
      ))}
    </Column>
  );
}

export function AppMenu({
  app,
  window,
  center,
  screenWidth,
  marginY,
  hasSecondDisplay,
  colors,
  onTogglePin,
  onClose,
}: {
  app: TaskbarApp;
  window?: WindowSnapshot;
  center: number;
  screenWidth: number;
  marginY: number;
  hasSecondDisplay: boolean;
  colors: TaskbarColors;
  onTogglePin: () => void;
  onClose: () => void;
}) {
  const { running } = app;
  const windows = running?.windows ?? [];
  const choose = (action: () => void) => () => {
    action();
    onClose();
  };
  const forEachWindow = (action: "minimize" | "close") =>
    choose(() => {
      for (const { id } of windows) controlWindow(id, action);
    });

  return (
    <Panel
      id="taskbar-menu"
      x={centeredLeft(center, MENU_WIDTH, screenWidth)}
      marginY={marginY}
      width={MENU_WIDTH}
      colors={colors}
      onClose={onClose}
    >
      <Column padding={6} gap={3} align="stretch">
        <Row height={28} align="center" gap={8} paddingX={8}>
          <Image src={app.path} width={18} height={18} />
          <Text size={12.5} weight="semibold" color={colors.text} maxWidth={176}>
            {window?.title || app.name}
          </Text>
        </Row>
        {window && (
          <Column gap={3} align="stretch">
            <LayoutPicker
              colors={colors}
              onPick={(frame) => {
                placeWindow(window.id, frame);
                onClose();
              }}
            />
            <MenuRow
              icon="arrow.up.left.and.arrow.down.right"
              label={window.fullscreen ? "Exit full screen" : "Full screen"}
              colors={colors}
              onClick={choose(() => controlWindow(window.id, "fullscreen"))}
            />
            {hasSecondDisplay && (
              <MenuRow
                icon="display.2"
                label="Move to next display"
                colors={colors}
                onClick={choose(() => controlWindow(window.id, "next-display"))}
              />
            )}
            <MenuRow
              icon="xmark"
              label="Close window"
              colors={colors}
              onClick={choose(() => controlWindow(window.id, "close"))}
            />
            {windows.length > 1 && (
              <MenuRow
                icon="minus"
                label="Minimize all windows"
                colors={colors}
                onClick={forEachWindow("minimize")}
              />
            )}
            {windows.length > 1 && (
              <MenuRow
                icon="xmark.square"
                label="Close all windows"
                colors={colors}
                onClick={forEachWindow("close")}
              />
            )}
          </Column>
        )}
        <Divider colors={colors} />
        {!running && (
          <MenuRow
            icon="arrow.up.forward.app"
            label="Open"
            colors={colors}
            onClick={choose(() => openPath(app.path))}
          />
        )}
        <MenuRow
          icon={app.pinned ? "pin.slash" : "pin"}
          label={app.pinned ? "Unpin from taskbar" : "Pin to taskbar"}
          colors={colors}
          onClick={choose(onTogglePin)}
        />
        <MenuRow
          icon="folder"
          label="Show in Finder"
          colors={colors}
          onClick={choose(() => openPath("-R", app.path))}
        />
        {running && (
          <Column gap={3} align="stretch">
            <MenuRow
              icon={running.hidden ? "eye" : "eye.slash"}
              label={running.hidden ? "Show" : "Hide"}
              colors={colors}
              onClick={choose(() => controlApp(running.pid, running.hidden ? "unhide" : "hide"))}
            />
            <Divider colors={colors} />
            <MenuRow
              icon="power"
              label="Quit"
              colors={colors}
              onClick={choose(() => controlApp(running.pid, "quit"))}
            />
            <MenuRow
              icon="exclamationmark.octagon"
              label="Force quit"
              color={colors.warning}
              colors={colors}
              onClick={choose(() => controlApp(running.pid, "force-quit"))}
            />
          </Column>
        )}
      </Column>
    </Panel>
  );
}

function sendLoginWindowEvent(code: string) {
  Bun.spawn(["osascript", "-e", `tell application "loginwindow" to «event ${code}»`]);
}

export function StartMenu({
  marginY,
  colors,
  onClose,
}: {
  marginY: number;
  colors: TaskbarColors;
  onClose: () => void;
}) {
  const launcher = ["/System/Applications/Apps.app", "/System/Applications/Launchpad.app"].find(existsSync)!;
  const choose = (action: () => void) => () => {
    action();
    onClose();
  };
  return (
    <Panel id="taskbar-start" x={6} marginY={marginY} width={MENU_WIDTH} colors={colors} onClose={onClose}>
      <Column padding={6} gap={3} align="stretch">
        <MenuRow
          icon="square.grid.3x3.fill"
          label="All apps"
          colors={colors}
          onClick={choose(() => openPath(launcher))}
        />
        <MenuRow
          icon="rectangle.3.group"
          label="Mission Control"
          colors={colors}
          onClick={choose(() => openPath("-a", "Mission Control"))}
        />
        <MenuRow
          icon="folder"
          label="Home folder"
          colors={colors}
          onClick={choose(() => openPath(process.env.HOME!))}
        />
        <MenuRow
          icon="arrow.down.circle"
          label="Downloads"
          colors={colors}
          onClick={choose(() => openPath(`${process.env.HOME}/Downloads`))}
        />
        <MenuRow
          icon="trash"
          label="Trash"
          colors={colors}
          onClick={choose(() => openPath(`${process.env.HOME}/.Trash`))}
        />
        <Divider colors={colors} />
        <MenuRow
          icon="gearshape"
          label="System Settings"
          colors={colors}
          onClick={choose(() => openSettings())}
        />
        <MenuRow
          icon="waveform.path.ecg"
          label="Activity Monitor"
          colors={colors}
          onClick={choose(() => openPath("-a", "Activity Monitor"))}
        />
        <Divider colors={colors} />
        <MenuRow
          icon="moon"
          label="Sleep"
          colors={colors}
          onClick={choose(() => Bun.spawn(["pmset", "sleepnow"]))}
        />
        <MenuRow
          icon="rectangle.portrait.and.arrow.right"
          label="Log out…"
          colors={colors}
          onClick={choose(() => sendLoginWindowEvent("aevtlogo"))}
        />
        <MenuRow
          icon="arrow.clockwise"
          label="Restart…"
          colors={colors}
          onClick={choose(() => sendLoginWindowEvent("aevtrrst"))}
        />
        <MenuRow
          icon="power"
          label="Shut down…"
          colors={colors}
          onClick={choose(() => sendLoginWindowEvent("aevtrsdn"))}
        />
      </Column>
    </Panel>
  );
}

const ACCESS_STEPS = [
  "Click Open Accessibility below.",
  "Turn on QuickZsh (choose All Applications if asked).",
  "If QuickZsh is already on, toggle it off and back on.",
];

export function AccessPrompt({
  marginY,
  accent,
  colors,
  onClose,
}: {
  marginY: number;
  accent: string;
  colors: TaskbarColors;
  onClose: () => void;
}) {
  return (
    <Surface
      id="taskbar-access"
      anchor="bottom-right"
      screen="primary"
      marginX={12}
      marginY={marginY}
      width={ACCESS_WIDTH}
      level="status"
      radius={14}
      background={colors.menus}
      blur="hud"
      borderColor={colors.lines}
      borderWidth={1}
      shadow
      rememberPosition={false}
      enter="slide-up"
      exit="fade"
      onClickOutside={onClose}
    >
      <Column padding={14} gap={10} align="stretch">
        <Row align="center" gap={8}>
          <Icon name="macwindow.badge.plus" size={14} weight="semibold" color={accent} />
          <Text size={13.5} weight="semibold" color={colors.text}>
            Allow window control
          </Text>
        </Row>
        <Text size={12} color={colors.mutedText} maxWidth={ACCESS_WIDTH - 28} maxLines={4}>
          The taskbar uses macOS Accessibility to list each app’s windows and let you minimize, focus, close, or snap them.
        </Text>
        <Column gap={5} padding={10} radius={9} background={colors.hover} align="stretch">
          {ACCESS_STEPS.map((step, index) => (
            <Row key={String(index)} align="start" gap={8}>
              <Text size={12} weight="semibold" color={accent} width={14}>
                {`${index + 1}.`}
              </Text>
              <Text size={12} color={colors.text} maxWidth={ACCESS_WIDTH - 68} maxLines={2}>
                {step}
              </Text>
            </Row>
          ))}
        </Column>
        <Row align="center" gap={8}>
          <Spacer />
          <Stack
            height={28}
            paddingX={12}
            radius={8}
            background={colors.hover}
            hover={{ background: colors.selected }}
            press={{ scale: 0.96 }}
            onClick={onClose}
          >
            <Text size={12} weight="medium" color={colors.text}>
              Not now
            </Text>
          </Stack>
          <Stack
            height={28}
            paddingX={12}
            radius={8}
            background={accent}
            press={{ scale: 0.96 }}
            onClick={() => {
              requestWindowAccess();
              onClose();
            }}
          >
            <Text size={12} weight="semibold" color="#ffffff">
              Open Accessibility
            </Text>
          </Stack>
        </Row>
      </Column>
    </Surface>
  );
}
