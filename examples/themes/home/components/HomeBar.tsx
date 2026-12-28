import {
  Box,
  Icon,
  Row,
  Spacer,
  Stack,
  Surface,
  Text,
  useAudio,
  useBattery,
  useClock,
  useFrontApp,
  useNetwork,
  useReservedBottom,
  useState,
  useSystemStats,
  useWindowManager,
  type Workspace,
} from "quickzsh";
import type { HomeColors } from "..";
import { batteryIcon, shortDate, shortTime, speakerIcon } from "../system";
import { ControlCenter } from "./ControlCenter";

const WORKSPACE_WIDTH = 26;

function WorkspaceButton({
  workspace: { label, focused, urgent, agent },
  height,
  colors,
  onClick,
}: {
  workspace: Workspace;
  height: number;
  colors: HomeColors;
  onClick: () => void;
}) {
  const isNamedAgent = agent && label.length > 2;
  return (
    <Row
      width={isNamedAgent ? undefined : WORKSPACE_WIDTH}
      height={height}
      paddingX={isNamedAgent ? 6 : 0}
      align="center"
      justify="center"
      opacity={focused || urgent ? 1 : 0.65}
      hover={{ opacity: 1 }}
      onClick={onClick}
    >
      <Text
        size={12.5}
        weight={focused ? "semibold" : "medium"}
        color={urgent ? colors.warning : agent && focused ? colors.accent : colors.text}
        maxWidth={90}
        tabular
      >
        {label}
      </Text>
      {urgent && !isNamedAgent && (
        <Box position="absolute" x={18} y={6} width={5} height={5} radius={2.5} background={colors.warning} />
      )}
    </Row>
  );
}

export function HomeBar({ height = 30, colors }: { height?: number; colors: HomeColors }) {
  const keepWindowsClear = useReservedBottom(height);
  const wm = useWindowManager();
  const userWorkspaces = wm.workspaces.filter((workspace) => !workspace.agent);
  const agentWorkspaces = wm.workspaces.filter((workspace) => workspace.agent);
  const { name: app } = useFrontApp();
  const stats = useSystemStats();
  const battery = useBattery();
  const audio = useAudio();
  const network = useNetwork();
  const { now } = useClock(60_000);
  const [open, setOpen] = useState(false);

  const focusedIndex = userWorkspaces.findIndex((workspace) => workspace.focused);
  const lowBattery = battery.hasBattery && battery.percent <= 15 && !battery.charging;

  return (
    <>
      <Surface
        id="home-bar"
        anchor="bottom-left"
        screen="all"
        marginX={0}
        marginY={0}
        width="100%"
        height={height}
        radius={0}
        level="floating"
        background={colors.bar}
        rememberPosition={false}
        reserveSpace={keepWindowsClear}
      >
        <Stack height={height} align="stretch" justify="start">
          <Box height={1} background={colors.lines} />
          <Row height={height} align="center" gap={8} paddingLeft={8} paddingRight={6}>
            {wm.workspaces.length > 0 && (
              <Row height={height} onScroll={(deltaY) => wm.cycleWorkspace(deltaY)}>
                {focusedIndex >= 0 && (
                  <Box
                    position="absolute"
                    x={focusedIndex * WORKSPACE_WIDTH + 1}
                    y={4}
                    width={24}
                    height={22}
                    radius={7}
                    background={colors.selected}
                    spring="snappy"
                  />
                )}
                {userWorkspaces.map((workspace) => (
                  <WorkspaceButton
                    key={workspace.name}
                    workspace={workspace}
                    height={height}
                    colors={colors}
                    onClick={() => wm.focusWorkspace(workspace.name)}
                  />
                ))}
                {agentWorkspaces.length > 0 && (
                  <Row height={height} align="center" gap={8} paddingLeft={6} paddingRight={4}>
                    <Box width={1} height={14} background={colors.lines} />
                    <Icon name="sparkles" size={11.5} weight="semibold" color={colors.accent} />
                  </Row>
                )}
                {agentWorkspaces.map((workspace) => (
                  <WorkspaceButton
                    key={workspace.name}
                    workspace={workspace}
                    height={height}
                    colors={colors}
                    onClick={() => wm.focusWorkspace(workspace.name)}
                  />
                ))}
              </Row>
            )}
            <Row height={22} align="center" gap={6} paddingX={9} radius={6} background={colors.hover}>
              <Icon name="macwindow" size={11.5} weight="semibold" color={colors.accent} />
              <Text size={12.5} weight="semibold" color={colors.text} maxWidth={220}>
                {app || "Desktop"}
              </Text>
            </Row>
            <Spacer />
            {wm.mode && (
              <Row align="center" gap={5} height={20} paddingX={8} radius={6} background={colors.badge}>
                <Icon name="keyboard" size={11} weight="bold" color={colors.badgeText} />
                <Text size={11.5} weight="semibold" color={colors.badgeText}>
                  {wm.mode}
                </Text>
              </Row>
            )}
            <Row
              height={24}
              radius={7}
              align="center"
              gap={11}
              paddingX={10}
              background={open ? colors.selected : "clear"}
              hover={{ background: open ? colors.selected : colors.hover }}
              spring="snappy"
              onClick={() => setOpen((wasOpen) => !wasOpen)}
            >
              {stats.cpu >= 85 && (
                <Row align="center" gap={4}>
                  <Icon name="cpu" size={12} weight="semibold" color={colors.warning} />
                  <Text size={12} weight="semibold" color={colors.warning} tabular>
                    {`${Math.round(stats.cpu)}%`}
                  </Text>
                </Row>
              )}
              <Icon
                name={network.connected ? "wifi" : "wifi.slash"}
                size={12.5}
                weight="semibold"
                color={network.connected ? colors.text : colors.warning}
              />
              <Icon
                name={speakerIcon(audio.volume, audio.muted)}
                size={12.5}
                weight="semibold"
                color={colors.text}
              />
              {battery.hasBattery && (
                <Row align="center" gap={5}>
                  <Icon
                    name={batteryIcon(battery.percent, battery.charging)}
                    width={22}
                    size={12.5}
                    weight="semibold"
                    color={lowBattery ? colors.warning : colors.text}
                  />
                  <Text size={12.5} weight="semibold" color={lowBattery ? colors.warning : colors.text} tabular>
                    {`${battery.percent}%`}
                  </Text>
                </Row>
              )}
              <Text size={12.5} weight="medium" color={colors.mutedText}>
                {shortDate(now)}
              </Text>
              <Text size={12.5} weight="semibold" color={colors.text} tabular>
                {shortTime(now)}
              </Text>
              <Icon name="switch.2" size={12.5} weight="semibold" color={colors.text} />
            </Row>
          </Row>
        </Stack>
      </Surface>
      {open && (
        <ControlCenter
          at="bottom-right"
          marginY={height + 8}
          colors={colors}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
