import {
  Box,
  Icon,
  Path,
  Row,
  Spacer,
  Stack,
  Surface,
  Text,
  useAudio,
  useBattery,
  useClock,
  useEffect,
  useFrontApp,
  useNetwork,
  useScreen,
  useState,
  useSystemStats,
  useWindowManager,
  type Child,
  type Workspace,
} from "quickzsh";
import type { FloatColors } from "..";
import { batteryIcon, shortDate, shortTime, speakerIcon } from "../system";
import { ControlCenter } from "./ControlCenter";

const SAMPLES = 24;
const GRAPH_WIDTH = 44;
const GRAPH_HEIGHT = 13;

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

function Module({
  colors,
  active = false,
  onClick,
  children,
}: {
  colors: FloatColors;
  active?: boolean;
  onClick?: () => void;
  children?: Child;
}) {
  return (
    <Row
      height={24}
      align="center"
      gap={9}
      paddingX={10}
      radius={7}
      background={active ? colors.selected : colors.bar}
      borderColor={active ? colors.accent : colors.lines}
      borderWidth={1}
      hover={onClick ? { background: colors.selected } : undefined}
      onClick={onClick}
    >
      {children}
    </Row>
  );
}

function CpuSparkline({ history, colors }: { history: number[]; colors: FloatColors }) {
  const step = GRAPH_WIDTH / Math.max(1, history.length - 1);
  const points = history.map(
    (cpu, index) =>
      `${(index * step).toFixed(1)} ${(GRAPH_HEIGHT - 1 - (Math.min(100, Math.max(0, cpu)) / 100) * (GRAPH_HEIGHT - 2)).toFixed(1)}`,
  );
  const line = `M${points.join("L")}`;
  const color = history[history.length - 1] >= 85 ? colors.warning : colors.accent;
  return (
    <Stack width={GRAPH_WIDTH} height={GRAPH_HEIGHT}>
      <Path
        position="absolute"
        d={`${line}V${GRAPH_HEIGHT}H0Z`}
        width={GRAPH_WIDTH}
        height={GRAPH_HEIGHT}
        fill={`${color}2b`}
      />
      <Path
        position="absolute"
        d={line}
        width={GRAPH_WIDTH}
        height={GRAPH_HEIGHT}
        stroke={color}
        strokeWidth={1.25}
        lineJoin="round"
      />
    </Stack>
  );
}

export function FloatBar({ colors }: { colors: FloatColors }) {
  const { menuBarHeight } = useScreen();
  const height = Math.max(28, menuBarHeight || 32);
  const wm = useWindowManager();
  const { name: app } = useFrontApp();
  const stats = useSystemStats();
  const audio = useAudio();
  const network = useNetwork();
  const battery = useBattery();
  const { now } = useClock(60_000);
  const [open, setOpen] = useState(false);
  const [cpuHistory, setCpuHistory] = useState<number[]>(() => Array(SAMPLES).fill(stats.cpu));

  useEffect(() => {
    setCpuHistory((history) => {
      if (stats.cpu > 0 && history.every((value) => value === 0)) {
        return Array(SAMPLES).fill(stats.cpu);
      }
      return [...history.slice(1 - SAMPLES), stats.cpu];
    });
  }, [stats]);

  const lowBattery = battery.hasBattery && battery.percent <= 15 && !battery.charging;

  return (
    <>
      <Surface
        id="float-bar"
        x={0}
        y={0}
        screen="all"
        width="100%"
        height={height}
        level="above-menu"
        showInFullscreen={false}
        radius={0}
        background="clear"
        clickThrough="auto"
        rememberPosition={false}
      >
        <Stack height={height} align="stretch">
          <Row height={height} align="center" gap={6} paddingX={8}>
            <Module colors={colors}>
              <Icon name="apple.logo" size={12} color={colors.text} />
              <Text size={12} weight="semibold" color={colors.text} maxWidth={160}>
                {app || "Desktop"}
              </Text>
            </Module>
            {wm.workspaces.length > 0 && (
              <Row
                height={24}
                align="center"
                gap={2}
                paddingX={3}
                radius={7}
                background={colors.bar}
                borderColor={colors.lines}
                borderWidth={1}
                onScroll={(deltaY) => wm.cycleWorkspace(deltaY)}
              >
                {wm.workspaces.flatMap((workspace, index) => {
                  const { name, focused, urgent } = workspace;
                  const label = workspaceLabel(workspace);
                  const kind = dividerKind(wm.workspaces[index - 1], workspace);
                  const single = label.length === 1;
                  const pill = (
                    <Stack
                      key={name}
                      width={single ? (focused ? 28 : 22) : undefined}
                      paddingX={single ? 0 : 6}
                      height={18}
                      radius={5}
                      background={focused ? colors.accent : "clear"}
                      hover={{ background: focused ? colors.accent : colors.hover }}
                      spring="snappy"
                      onClick={() => wm.focusWorkspace(name)}
                    >
                      <Text
                        size={11.5}
                        weight="semibold"
                        color={focused ? colors.badgeText : urgent ? colors.warning : colors.text}
                        maxWidth={96}
                        tabular
                      >
                        {label}
                      </Text>
                    </Stack>
                  );
                  if (!kind) return [pill];
                  const divider =
                    kind === "agent" ? (
                      <Stack key={`agent-divider-${name}`} width={7} height={18}>
                        <Box width={1} height={14} background={colors.text} opacity={0.28} />
                      </Stack>
                    ) : (
                      <Stack key={`monitor-divider-${name}`} width={5} height={18}>
                        <Box width={1} height={10} background={colors.lines} />
                      </Stack>
                    );
                  return [divider, pill];
                })}
              </Row>
            )}
            <Spacer />
            <Module colors={colors}>
              <CpuSparkline history={cpuHistory} colors={colors} />
              <Text size={11.5} weight="semibold" color={stats.cpu >= 85 ? colors.warning : colors.accent} tabular>
                {`${Math.round(stats.cpu)}%`}
              </Text>
              <Text size={11.5} weight="semibold" color={colors.memory} tabular>
                {`${stats.memoryUsedGB.toFixed(1)}G`}
              </Text>
            </Module>
            <Module colors={colors} active={open} onClick={() => setOpen((wasOpen) => !wasOpen)}>
              <Icon
                name={network.connected ? "wifi" : "wifi.slash"}
                size={12}
                weight="semibold"
                color={network.connected ? colors.text : colors.warning}
              />
              <Icon
                name={speakerIcon(audio.volume, audio.muted)}
                size={12}
                weight="semibold"
                color={colors.text}
              />
              {battery.hasBattery && (
                <Row align="center" gap={4}>
                  <Icon
                    name={batteryIcon(battery.percent, battery.charging)}
                    width={19}
                    size={12}
                    weight="semibold"
                    color={lowBattery ? colors.warning : colors.memory}
                  />
                  <Text size={11.5} weight="semibold" color={lowBattery ? colors.warning : colors.text} tabular>
                    {`${battery.percent}%`}
                  </Text>
                </Row>
              )}
              <Text size={11.5} weight="medium" color={colors.mutedText}>
                {shortDate(now)}
              </Text>
              <Text size={11.5} weight="semibold" color={colors.text} tabular>
                {shortTime(now)}
              </Text>
              <Icon name="switch.2" size={11.5} weight="semibold" color={colors.accent} />
            </Module>
          </Row>
        </Stack>
      </Surface>
      {open && (
        <ControlCenter
          at="top-right"
          marginY={6}
          colors={colors}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
