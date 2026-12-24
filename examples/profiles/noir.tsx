/** @jsxImportSource quickzsh */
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
} from "quickzsh";
import { batteryIcon, shortTime } from "./format";
import { toggleMute, useWorkspaces } from "./mac";
import { ring } from "./ring";

const WHITE = "#ffffff";
const GREY = "#8e8e93";
const RED = "#ff453a";
const SAMPLES = 48;
const GRAPH_WIDTH = 96;
const GRAPH_HEIGHT = 18;

function CpuGraph({ history }: { history: number[] }) {
  const step = GRAPH_WIDTH / (SAMPLES - 1);
  const start = GRAPH_WIDTH - (history.length - 1) * step;
  const points = history.map(
    (cpu, index) =>
      `${start + index * step} ${GRAPH_HEIGHT - 1 - (cpu / 100) * (GRAPH_HEIGHT - 2)}`,
  );
  const line = `M${points.join("L")}`;
  const color = history[history.length - 1] > 85 ? RED : WHITE;
  return (
    <Stack width={GRAPH_WIDTH} height={GRAPH_HEIGHT}>
      <Path
        position="absolute"
        d={`${line}V${GRAPH_HEIGHT}H${start}Z`}
        width={GRAPH_WIDTH}
        height={GRAPH_HEIGHT}
        fill={`${color}2e`}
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

function Reading({ label, value }: { label: string; value: string }) {
  return (
    <Row align="center" gap={6}>
      <Text size={12.5} color={GREY}>
        {label}
      </Text>
      <Text size={12.5} weight="medium" color={WHITE} tabular>
        {value}
      </Text>
    </Row>
  );
}

export default function Noir() {
  const { menuBarHeight } = useScreen();
  const height = menuBarHeight || 28;
  const { now } = useClock();
  const { name: app } = useFrontApp();
  const stats = useSystemStats();
  const { volume, muted } = useAudio();
  const { connected } = useNetwork();
  const { percent } = useBattery();
  const workspaces = useWorkspaces();
  const [cpuHistory, setCpuHistory] = useState([stats.cpu]);
  useEffect(() => setCpuHistory((history) => [...history.slice(1 - SAMPLES), stats.cpu]), [stats]);

  const day = now.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  const time = shortTime(now);

  return (
    <Surface
      id="noir"
      x={0}
      y={0}
      width="100%"
      height={height}
      level="above-menu"
      radius={0}
      background="#000000"
      rememberPosition={false}
    >
      <Row height={height} align="center" paddingX={16} gap={20}>
        {workspaces.length > 0 && (
          <>
            <Row height={height} gap={2} onScroll={(deltaY) => ring.cycleWorkspace(deltaY)}>
              {workspaces.map(({ name, label, focused, urgent }) => (
                <Row
                  key={name}
                  height={height}
                  align="center"
                  paddingX={9}
                  onClick={() => ring.focusWorkspace(name)}
                >
                  <Text
                    size={12.5}
                    weight={focused ? "semibold" : "regular"}
                    color={urgent ? RED : focused ? WHITE : GREY}
                  >
                    {label}
                  </Text>
                </Row>
              ))}
            </Row>
            <Box width={1} height={12} background="#ffffff33" />
          </>
        )}
        <Text size={12.5} weight="semibold" color={WHITE}>
          {app}
        </Text>
        <Spacer />
        <CpuGraph history={cpuHistory} />
        <Reading label="CPU" value={`${Math.round(stats.cpu)}%`} />
        <Reading label="Memory" value={`${stats.memoryUsedGB} GB`} />
        <Row align="center" gap={13}>
          <Icon
            name={connected ? "wifi" : "wifi.slash"}
            size={13}
            weight="medium"
            color={connected ? WHITE : RED}
          />
          <Row align="center" gap={5} onClick={toggleMute}>
            <Icon
              name={muted ? "speaker.slash.fill" : "speaker.wave.2.fill"}
              size={12}
              color={WHITE}
            />
            <Text size={12.5} weight="medium" color={WHITE} tabular>
              {`${volume}`}
            </Text>
          </Row>
          <Row align="center" gap={5}>
            <Icon name={batteryIcon(percent)} size={15} color={percent > 20 ? WHITE : RED} />
            <Text size={12.5} weight="medium" color={WHITE} tabular>
              {`${percent}`}
            </Text>
          </Row>
        </Row>
        <Text size={12.5} color={GREY}>
          {day}
        </Text>
        <Text size={12.5} weight="semibold" color={WHITE} tabular>
          {time}
        </Text>
      </Row>
    </Surface>
  );
}
