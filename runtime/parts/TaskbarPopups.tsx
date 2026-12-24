/** @jsxImportSource quickzsh */
import { existsSync } from "node:fs";
import {
  Box,
  Column,
  controlApp,
  controlWindow,
  createContext,
  Icon,
  Image,
  placeWindow,
  Row,
  Stack,
  Surface,
  Text,
  useContext,
  type Child,
  type WindowFrame,
  type WindowSnapshot,
} from "quickzsh";
import { TASKBAR_COLORS, type BarColors } from "./colors";
import { openSettings } from "./system";
import { openPath, type TaskbarApp } from "./taskbar-apps";

export const TaskbarColors = createContext<BarColors>(TASKBAR_COLORS);

const LIST_WIDTH = 300;
const MENU_WIDTH = 232;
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
  onClose,
  children,
}: {
  id: string;
  x: number;
  marginY: number;
  width: number;
  onClose?: () => void;
  children?: Child;
}) {
  const colors = useContext(TaskbarColors);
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
  onClick,
}: {
  icon: string;
  label: string;
  color?: string;
  onClick: () => void;
}) {
  const colors = useContext(TaskbarColors);
  return (
    <Row height={30} align="center" gap={10} paddingX={9} radius={7} hover={{ background: colors.hover }} onClick={onClick}>
      <Icon name={icon} width={18} size={13} color={color ?? colors.text} />
      <Text size={12.5} color={color ?? colors.text} maxWidth={170}>
        {label}
      </Text>
    </Row>
  );
}

function Divider() {
  const colors = useContext(TaskbarColors);
  return <Box height={1} background={colors.lines} />;
}

function WindowButton({ icon, onClick }: { icon: string; onClick: () => void }) {
  const colors = useContext(TaskbarColors);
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
  onHoverStart: () => void;
  onHoverEnd: () => void;
  onMenu: (windowId: number) => void;
  onClose: () => void;
}) {
  const colors = useContext(TaskbarColors);
  const windows = app.running?.windows ?? [];
  const width = windows.length > 0 ? LIST_WIDTH : Math.min(LIST_WIDTH, app.name.length * 8 + 30);
  return (
    <Panel id="taskbar-windows" x={centeredLeft(center, width, screenWidth)} marginY={marginY} width={width}>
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
                onClick={() => controlWindow(window.id, window.minimized ? "focus" : "minimize")}
              />
              <WindowButton icon="square" onClick={() => placeWindow(window.id, FILL)} />
              <WindowButton icon="xmark" onClick={() => controlWindow(window.id, "close")} />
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

function LayoutPicker({ onPick }: { onPick: (frame: WindowFrame) => void }) {
  const colors = useContext(TaskbarColors);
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
  onTogglePin,
  onClose,
}: {
  app: TaskbarApp;
  window?: WindowSnapshot;
  center: number;
  screenWidth: number;
  marginY: number;
  hasSecondDisplay: boolean;
  onTogglePin: () => void;
  onClose: () => void;
}) {
  const colors = useContext(TaskbarColors);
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
              onPick={(frame) => {
                placeWindow(window.id, frame);
                onClose();
              }}
            />
            <MenuRow
              icon="arrow.up.left.and.arrow.down.right"
              label={window.fullscreen ? "Exit full screen" : "Full screen"}
              onClick={choose(() => controlWindow(window.id, "fullscreen"))}
            />
            {hasSecondDisplay && (
              <MenuRow
                icon="display.2"
                label="Move to next display"
                onClick={choose(() => controlWindow(window.id, "next-display"))}
              />
            )}
            <MenuRow
              icon="xmark"
              label="Close window"
              onClick={choose(() => controlWindow(window.id, "close"))}
            />
            {windows.length > 1 && (
              <MenuRow icon="minus" label="Minimize all windows" onClick={forEachWindow("minimize")} />
            )}
            {windows.length > 1 && (
              <MenuRow icon="xmark.square" label="Close all windows" onClick={forEachWindow("close")} />
            )}
          </Column>
        )}
        <Divider />
        {!running && <MenuRow icon="arrow.up.forward.app" label="Open" onClick={choose(() => openPath(app.path))} />}
        <MenuRow
          icon={app.pinned ? "pin.slash" : "pin"}
          label={app.pinned ? "Unpin from taskbar" : "Pin to taskbar"}
          onClick={choose(onTogglePin)}
        />
        <MenuRow icon="folder" label="Show in Finder" onClick={choose(() => openPath("-R", app.path))} />
        {running && (
          <Column gap={3} align="stretch">
            <MenuRow
              icon={running.hidden ? "eye" : "eye.slash"}
              label={running.hidden ? "Show" : "Hide"}
              onClick={choose(() => controlApp(running.pid, running.hidden ? "unhide" : "hide"))}
            />
            <Divider />
            <MenuRow icon="power" label="Quit" onClick={choose(() => controlApp(running.pid, "quit"))} />
            <MenuRow
              icon="exclamationmark.octagon"
              label="Force quit"
              color={colors.warning}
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

export function StartMenu({ marginY, onClose }: { marginY: number; onClose: () => void }) {
  const launcher = ["/System/Applications/Apps.app", "/System/Applications/Launchpad.app"].find(existsSync)!;
  const choose = (action: () => void) => () => {
    action();
    onClose();
  };
  return (
    <Panel id="taskbar-start" x={6} marginY={marginY} width={MENU_WIDTH} onClose={onClose}>
      <Column padding={6} gap={3} align="stretch">
        <MenuRow icon="square.grid.3x3.fill" label="All apps" onClick={choose(() => openPath(launcher))} />
        <MenuRow
          icon="rectangle.3.group"
          label="Mission Control"
          onClick={choose(() => openPath("-a", "Mission Control"))}
        />
        <MenuRow icon="folder" label="Home folder" onClick={choose(() => openPath(process.env.HOME!))} />
        <MenuRow icon="arrow.down.circle" label="Downloads" onClick={choose(() => openPath(`${process.env.HOME}/Downloads`))} />
        <MenuRow icon="trash" label="Trash" onClick={choose(() => openPath(`${process.env.HOME}/.Trash`))} />
        <Divider />
        <MenuRow icon="gearshape" label="System Settings" onClick={choose(() => openSettings())} />
        <MenuRow
          icon="waveform.path.ecg"
          label="Activity Monitor"
          onClick={choose(() => openPath("-a", "Activity Monitor"))}
        />
        <Divider />
        <MenuRow icon="moon" label="Sleep" onClick={choose(() => Bun.spawn(["pmset", "sleepnow"]))} />
        <MenuRow
          icon="rectangle.portrait.and.arrow.right"
          label="Log out…"
          onClick={choose(() => sendLoginWindowEvent("aevtlogo"))}
        />
        <MenuRow icon="arrow.clockwise" label="Restart…" onClick={choose(() => sendLoginWindowEvent("aevtrrst"))} />
        <MenuRow icon="power" label="Shut down…" onClick={choose(() => sendLoginWindowEvent("aevtrsdn"))} />
      </Column>
    </Panel>
  );
}
