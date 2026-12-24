/** @jsxImportSource quickzsh */
import {
  Column,
  Icon,
  Image,
  Row,
  Stack,
  Surface,
  Text,
  useClock,
  useEffect,
  useReservedBottom,
  useScreen,
  useState,
  useWindowManager,
  useWindows,
  type WindowLayout,
  type Workspace,
} from "quickzsh";
import { DOCK_COLORS, type DockColors } from "./colors";
import { shortDate, shortTime } from "./system";
import { openPath } from "./taskbar-apps";

const CARD_WIDTH = 92;
const BUTTON_WIDTH = 76;
const CARD_HEIGHT = 54;
const GAP = 6;
const PADDING = 7;
const MARGIN = 8;
const DOCK_HEIGHT = CARD_HEIGHT + PADDING * 2;
const MENU_WIDTH = 236;
const MAX_ICONS = 3;
const CONNECT_MS = 1500;

const LAYOUTS: { layout: WindowLayout; icon: string; label: string }[] = [
  { layout: "columns", icon: "rectangle.split.2x1", label: "Side by side" },
  { layout: "rows", icon: "rectangle.split.1x2", label: "Top and bottom" },
  { layout: "tabbed", icon: "rectangle.topthird.inset.filled", label: "Tabs" },
];

function WorkspaceCard({
  workspace,
  appPaths,
  colors,
  onFocus,
  onFocusWindow,
}: {
  workspace: Workspace;
  appPaths: Map<number, string>;
  colors: DockColors;
  onFocus: () => void;
  onFocusWindow: (id: number) => void;
}) {
  const { label, name, focused, urgent, windows = [] } = workspace;
  const title = name.split(":")[1] ?? windows[0]?.app ?? "Empty";
  return (
    <Column
      width={CARD_WIDTH}
      height={CARD_HEIGHT}
      align="center"
      justify="center"
      gap={5}
      radius={10}
      background={focused ? colors.accent : "clear"}
      hover={{ background: focused ? colors.accent : colors.hover }}
      spring="snappy"
      onClick={onFocus}
    >
      <Row height={24} align="center" gap={2}>
        {windows.length === 0 && <Icon name="rectangle.dashed" size={16} color={colors.mutedText} />}
        {windows.slice(0, MAX_ICONS).map(({ id, pid, focused: windowFocused }) => {
          const path = appPaths.get(pid);
          return (
            <Stack
              key={id}
              width={24}
              height={24}
              opacity={focused && !windowFocused ? 0.6 : 1}
              hover={{ opacity: 1 }}
              onClick={() => onFocusWindow(id)}
            >
              {path ? <Image src={path} width={24} height={24} /> : <Icon name="macwindow" size={16} color={colors.text} />}
            </Stack>
          );
        })}
        {windows.length > MAX_ICONS && (
          <Text size={10.5} weight="semibold" color={colors.text}>
            {`+${windows.length - MAX_ICONS}`}
          </Text>
        )}
      </Row>
      <Text
        size={11.5}
        weight="medium"
        color={urgent ? colors.warning : focused ? colors.text : colors.mutedText}
        maxWidth={CARD_WIDTH - 10}
      >
        {`${label} ${title}`}
      </Text>
    </Column>
  );
}

function ArrangeRow({
  icon,
  label,
  shortcut,
  selected,
  colors,
  onClick,
}: {
  icon: string;
  label: string;
  shortcut?: string;
  selected: boolean;
  colors: DockColors;
  onClick: () => void;
}) {
  return (
    <Row
      height={32}
      align="center"
      justify="between"
      paddingX={10}
      radius={7}
      background={selected ? colors.accent : "clear"}
      hover={{ background: selected ? colors.accent : colors.hover }}
      onClick={onClick}
    >
      <Row align="center" gap={10}>
        <Icon name={icon} width={20} size={13} color={colors.text} />
        <Text size={12.5} color={colors.text}>
          {label}
        </Text>
      </Row>
      <Text size={12.5} color={selected ? colors.text : colors.mutedText}>
        {shortcut}
      </Text>
    </Row>
  );
}

function Notice({
  message,
  button,
  colors,
  onClick,
}: {
  message: string;
  button: string;
  colors: DockColors;
  onClick: () => void;
}) {
  return (
    <Row height={DOCK_HEIGHT} align="center" gap={14} paddingLeft={18} paddingRight={14}>
      <Text size={13} weight="medium" color={colors.text}>
        {message}
      </Text>
      <Stack height={30} paddingX={14} radius={8} background={colors.accent} press={{ scale: 0.96 }} onClick={onClick}>
        <Text size={12.5} weight="semibold" color={colors.text}>
          {button}
        </Text>
      </Stack>
    </Row>
  );
}

export function WorkspaceDock({
  hideDock = false,
  colors: customColors,
}: {
  hideDock?: boolean;
  colors?: Partial<DockColors>;
}) {
  const colors = { ...DOCK_COLORS, ...customColors };
  const wm = useWindowManager();
  const { apps } = useWindows();
  const { displays, width: fallbackWidth } = useScreen();
  const { now } = useClock();
  const [arranging, setArranging] = useState(false);
  const [gaveUp, setGaveUp] = useState(false);
  useReservedBottom(DOCK_HEIGHT + MARGIN);

  useEffect(() => {
    if (wm.connected) return;
    const timer = setTimeout(() => setGaveUp(true), CONNECT_MS);
    return () => {
      clearTimeout(timer);
      setGaveUp(false);
    };
  }, [wm.connected]);

  const { name, mode } = wm;
  if (!name || wm.fullscreen || (!wm.connected && !gaveUp)) return null;

  const appPaths = new Map(apps.map(({ pid, path }) => [pid, path]));
  const screenWidth = displays.find(({ x, y }) => x === 0 && y === 0)?.width ?? fallbackWidth;
  const cardsWidth = wm.workspaces.length * (CARD_WIDTH + GAP);
  const dockWidth = PADDING * 2 + cardsWidth + BUTTON_WIDTH * 2 + GAP;
  const arrangeCenter = (screenWidth - dockWidth) / 2 + PADDING + cardsWidth + BUTTON_WIDTH / 2;
  const arrange = (action: () => void) => {
    action();
    setArranging(false);
  };

  return (
    <>
      <Surface
        id="workspace-dock"
        anchor="bottom"
        screen="primary"
        marginY={MARGIN}
        height={DOCK_HEIGHT}
        radius={16}
        level={hideDock ? "status" : "floating"}
        background={colors.bar}
        borderColor={colors.lines}
        borderWidth={1}
        shadow
        rememberPosition={false}
        replacesDock={hideDock}
      >
        {!wm.connected ? (
          <Notice
            message={`${name} isn't running`}
            button={`Open ${name}`}
            colors={colors}
            onClick={() => openPath("-a", name)}
          />
        ) : mode ? (
          <Notice
            message={`${mode.charAt(0).toUpperCase()}${mode.slice(1)} mode is on`}
            button="Done"
            colors={colors}
            onClick={wm.leaveMode}
          />
        ) : (
          <Row height={DOCK_HEIGHT} align="center" gap={GAP} paddingX={PADDING} onScroll={wm.cycleWorkspace}>
            {wm.workspaces.map((workspace) => (
              <WorkspaceCard
                key={workspace.name}
                workspace={workspace}
                appPaths={appPaths}
                colors={colors}
                onFocus={() => wm.focusWorkspace(workspace.name)}
                onFocusWindow={wm.focusWindow}
              />
            ))}
            <Column
              width={BUTTON_WIDTH}
              height={CARD_HEIGHT}
              align="center"
              justify="center"
              gap={6}
              radius={10}
              background={arranging ? colors.accent : colors.selected}
              press={{ scale: 0.96 }}
              onClick={() => setArranging(!arranging)}
            >
              <Icon name="rectangle.split.2x1" size={16} color={colors.text} />
              <Text size={11.5} weight="medium" color={colors.text}>
                Arrange
              </Text>
            </Column>
            <Column width={BUTTON_WIDTH} height={CARD_HEIGHT} align="center" justify="center" gap={4}>
              <Text size={14} weight="semibold" color={colors.text} tabular>
                {shortTime(now)}
              </Text>
              <Text size={11} color={colors.mutedText}>
                {shortDate(now)}
              </Text>
            </Column>
          </Row>
        )}
      </Surface>
      {arranging && wm.connected && !mode && (
        <Surface
          id="workspace-dock-arrange"
          anchor="bottom-left"
          screen="primary"
          x={Math.round(arrangeCenter - MENU_WIDTH / 2)}
          marginY={DOCK_HEIGHT + MARGIN + 6}
          width={MENU_WIDTH}
          level="status"
          radius={12}
          background={colors.menus}
          borderColor={colors.lines}
          borderWidth={1}
          shadow
          rememberPosition={false}
          enter="fade"
          onClickOutside={() => setArranging(false)}
        >
          <Column width={MENU_WIDTH} padding={7} gap={2}>
            {LAYOUTS.map(({ layout, icon, label }) => (
              <ArrangeRow
                key={layout}
                icon={icon}
                label={label}
                shortcut={wm.shortcuts?.[layout]}
                selected={wm.layout === layout}
                colors={colors}
                onClick={() => arrange(() => wm.setLayout(layout))}
              />
            ))}
            {wm.shortcuts?.fullscreen && (
              <ArrangeRow
                icon="arrow.up.left.and.arrow.down.right"
                label="Fill the screen"
                shortcut={wm.shortcuts.fullscreen}
                selected={false}
                colors={colors}
                onClick={() => arrange(wm.toggleFullscreen)}
              />
            )}
          </Column>
        </Surface>
      )}
    </>
  );
}
