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
const MONITOR_DIVIDER_WIDTH = 9;
const AGENT_DIVIDER_WIDTH = 11;

function dividerKind(previous: Workspace | undefined, current: Workspace): "agent" | "monitor" | null {
  if (!previous) return null;
  if (!previous.agent && current.agent) return "agent";
  if (!previous.agent && !current.agent && previous.output && current.output && previous.output !== current.output) {
    return "monitor";
  }
  return null;
}

function workspaceLabel(workspace: Workspace): string {
  if (workspace.agent && workspace.name.startsWith("agent-")) {
    const slot = workspace.name.slice("agent-".length);
    return slot ? `A:${slot}` : workspace.label;
  }
  return workspace.label;
}

export function HomeBar({ height = 30, colors }: { height?: number; colors: HomeColors }) {
  const keepWindowsClear = useReservedBottom(height);
  const wm = useWindowManager();
  const { name: app } = useFrontApp();
  const stats = useSystemStats();
  const battery = useBattery();
  const audio = useAudio();
  const network = useNetwork();
  const { now } = useClock(60_000);
  const [open, setOpen] = useState(false);

  const workspaceItems: {
    workspace: Workspace;
    label: string;
    x: number;
    width: number;
    divider: "agent" | "monitor" | null;
  }[] = [];
  let cursor = 0;
  let previous: Workspace | undefined;
  for (const workspace of wm.workspaces) {
    const divider = dividerKind(previous, workspace);
    previous = workspace;
    if (divider === "agent") cursor += AGENT_DIVIDER_WIDTH;
    else if (divider === "monitor") cursor += MONITOR_DIVIDER_WIDTH;
    const label = workspaceLabel(workspace);
    const width = label.length <= 1 ? WORKSPACE_WIDTH : Math.min(96, label.length * 8 + 14);
    workspaceItems.push({ workspace, label, x: cursor, width, divider });
    cursor += width;
  }
  const focusedItem = workspaceItems.find((item) => item.workspace.focused);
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
                {focusedItem && (
                  <Box
                    position="absolute"
                    x={focusedItem.x + 1}
                    y={4}
                    width={focusedItem.width - 2}
                    height={22}
                    radius={7}
                    background={colors.selected}
                    spring="snappy"
                  />
                )}
                {workspaceItems.flatMap(({ workspace, label, width, divider }) => {
                  const button = (
                    <Row
                      key={workspace.name}
                      width={width}
                      height={height}
                      align="center"
                      justify="center"
                      opacity={workspace.focused || workspace.urgent ? 1 : 0.65}
                      hover={{ opacity: 1 }}
                      onClick={() => wm.focusWorkspace(workspace.name)}
                    >
                      <Text
                        size={12.5}
                        weight={workspace.focused ? "semibold" : "medium"}
                        color={workspace.urgent ? colors.warning : colors.text}
                        maxWidth={width - 6}
                        tabular
                      >
                        {label}
                      </Text>
                      {workspace.urgent && (
                        <Box
                          position="absolute"
                          x={width - 8}
                          y={6}
                          width={5}
                          height={5}
                          radius={2.5}
                          background={colors.warning}
                        />
                      )}
                    </Row>
                  );
                  if (!divider) return [button];
                  const separator =
                    divider === "agent" ? (
                      <Row
                        key={`agent-divider-${workspace.name}`}
                        width={AGENT_DIVIDER_WIDTH}
                        height={height}
                        align="center"
                        justify="center"
                      >
                        <Box width={1} height={16} background={colors.text} opacity={0.28} />
                      </Row>
                    ) : (
                      <Row
                        key={`monitor-divider-${workspace.name}`}
                        width={MONITOR_DIVIDER_WIDTH}
                        height={height}
                        align="center"
                        justify="center"
                      >
                        <Box width={1} height={12} background={colors.lines} />
                      </Row>
                    );
                  return [separator, button];
                })}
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
