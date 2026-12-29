import {
  Box,
  Column,
  getWindowManager,
  Icon,
  Row,
  Stack,
  Surface,
  Text,
  useClock,
  useEffect,
  usePopup,
  useReservedBottom,
  useScreen,
  useState,
  useWindowManager,
  useWindows,
  type Workspace,
} from "quickzsh";
import type { DockColors } from "..";
import { ArrangeMenu } from "./ArrangeMenu";
import { ControlCenter } from "./ControlCenter";
import { CARD_HEIGHT, CARD_WIDTH, WorkspaceCard } from "./WorkspaceCard";

const BUTTON_WIDTH = 76;
const GAP = 6;
const PADDING = 7;
const MARGIN = 8;
const DOCK_HEIGHT = CARD_HEIGHT + PADDING * 2;
const CONNECT_MS = 1500;
const MONITOR_DIVIDER_WIDTH = 1;
const AGENT_DIVIDER_WIDTH = 5;

function dividerKind(previous: Workspace | undefined, current: Workspace): "agent" | "monitor" | null {
  if (!previous) return null;
  if (!previous.agent && current.agent) return "agent";
  if (!previous.agent && !current.agent && previous.output && current.output && previous.output !== current.output) {
    return "monitor";
  }
  return null;
}

function shortTime(date: Date): string {
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function shortDate(date: Date): string {
  return date
    .toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
    .replace(",", "");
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
  colors,
}: {
  hideDock?: boolean;
  colors: DockColors;
}) {
  const wm = useWindowManager();
  const connector = wm.id ? getWindowManager(wm.id) : null;
  const canSetLayout = Boolean(connector?.setLayout);
  const canToggleFullscreen = Boolean(connector?.toggleFullscreen);
  const canArrange = canSetLayout || canToggleFullscreen;
  const { apps } = useWindows();
  const { displays, width: fallbackWidth } = useScreen();
  const { now } = useClock(60_000);
  const { open: popup, toggle, close } = usePopup<"arrange" | "controls">();
  const [gaveUp, setGaveUp] = useState(false);
  const keepWindowsClear = useReservedBottom(DOCK_HEIGHT + MARGIN);

  useEffect(() => {
    if (wm.connected) return;
    const timer = setTimeout(() => setGaveUp(true), CONNECT_MS);
    return () => {
      clearTimeout(timer);
      setGaveUp(false);
    };
  }, [wm.connected]);

  const { name, mode } = wm;
  if (!name || (!wm.connected && !gaveUp)) return null;

  const appPaths = new Map(apps.map(({ pid, path }) => [pid, path]));
  const workspaces = [
    ...wm.workspaces.filter((workspace) => !workspace.agent),
    ...wm.workspaces.filter((workspace) => workspace.agent),
  ];
  const screenWidth = displays.find(({ x, y }) => x === 0 && y === 0)?.width ?? fallbackWidth;
  const dividers = workspaces.map((workspace, index) => dividerKind(workspaces[index - 1], workspace));
  const dividersWidth = dividers.reduce(
    (sum, kind) =>
      sum + (kind === "agent" ? AGENT_DIVIDER_WIDTH + GAP : kind === "monitor" ? MONITOR_DIVIDER_WIDTH + GAP : 0),
    0,
  );
  const cardsWidth = workspaces.length * (CARD_WIDTH + GAP) + dividersWidth;
  const arrangeWidth = canArrange ? BUTTON_WIDTH + GAP : 0;
  const dockWidth = PADDING * 2 + cardsWidth + arrangeWidth + BUTTON_WIDTH;
  const arrangeCenter = (screenWidth - dockWidth) / 2 + PADDING + cardsWidth + BUTTON_WIDTH / 2;
  const clockCenter = arrangeCenter + arrangeWidth;
  const arrange = (action: () => void) => {
    action();
    close("arrange");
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
        reserveSpace={keepWindowsClear}
      >
        {!wm.connected ? (
          <Notice
            message={`${name} isn't running`}
            button={wm.id === "yabai" ? "Start yabai" : `Open ${name}`}
            colors={colors}
            onClick={() =>
              wm.id === "yabai"
                ? Bun.spawn(["/bin/sh", "-c", 'PATH="/opt/homebrew/bin:/usr/local/bin:$PATH" yabai --start-service'])
                : Bun.spawn(["open", "-a", name])
            }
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
            {workspaces.flatMap((workspace, index) => {
              const kind = dividers[index];
              const card = (
                <WorkspaceCard
                  key={workspace.name}
                  workspace={workspace}
                  appPaths={appPaths}
                  colors={colors}
                  onFocus={() => wm.focusWorkspace(workspace.name)}
                  onFocusWindow={wm.focusWindow}
                />
              );
              if (!kind) return [card];
              const divider =
                kind === "agent" ? (
                  <Stack key={`agent-divider-${workspace.name}`} width={AGENT_DIVIDER_WIDTH} height={CARD_HEIGHT}>
                    <Box width={1} height={CARD_HEIGHT - 16} radius={0.5} background={colors.text} opacity={0.28} />
                  </Stack>
                ) : (
                  <Box
                    key={`monitor-divider-${workspace.name}`}
                    width={MONITOR_DIVIDER_WIDTH}
                    height={24}
                    radius={0.5}
                    background={colors.lines}
                  />
                );
              return [divider, card];
            })}
            {canArrange && (
              <Column
                width={BUTTON_WIDTH}
                height={CARD_HEIGHT}
                align="center"
                justify="center"
                gap={6}
                radius={10}
                background={popup === "arrange" ? colors.accent : colors.selected}
                press={{ scale: 0.96 }}
                onClick={() => toggle("arrange")}
              >
                <Icon name="rectangle.split.2x1" size={16} color={colors.text} />
                <Text size={11.5} weight="medium" color={colors.text}>
                  Arrange
                </Text>
              </Column>
            )}
            <Column
              width={BUTTON_WIDTH}
              height={CARD_HEIGHT}
              align="center"
              justify="center"
              gap={4}
              radius={10}
              background={popup === "controls" ? colors.accent : "clear"}
              hover={{ background: popup === "controls" ? colors.accent : colors.hover }}
              press={{ scale: 0.96 }}
              onClick={() => toggle("controls")}
            >
              <Text size={14} weight="semibold" color={colors.text} tabular>
                {shortTime(now)}
              </Text>
              <Text size={11} color={popup === "controls" ? colors.text : colors.mutedText}>
                {shortDate(now)}
              </Text>
            </Column>
          </Row>
        )}
      </Surface>
      {popup === "arrange" && canArrange && wm.connected && !mode && (
        <ArrangeMenu
          centerX={arrangeCenter}
          screenWidth={screenWidth}
          marginY={DOCK_HEIGHT + MARGIN + 6}
          layout={wm.layout}
          shortcuts={wm.shortcuts}
          canSetLayout={canSetLayout}
          canToggleFullscreen={canToggleFullscreen}
          colors={colors}
          onSelectLayout={(layout) => arrange(() => wm.setLayout(layout))}
          onToggleFullscreen={() => arrange(wm.toggleFullscreen)}
          onClose={() => close("arrange")}
        />
      )}
      {popup === "controls" && wm.connected && !mode && (
        <ControlCenter
          centerX={clockCenter}
          screenWidth={screenWidth}
          marginY={DOCK_HEIGHT + MARGIN + 6}
          colors={colors}
          onClose={() => close("controls")}
        />
      )}
    </>
  );
}
