/** @jsxImportSource quickzsh */
import {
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
  type Child,
} from "quickzsh";
import { ControlCenter } from "./ControlCenter";
import { ring, useRing } from "./ring";
import { batteryIcon, shortDate, shortTime, speakerIcon } from "./system";

const MODULE_BG = "#111318eb";
const MODULE_HOVER = "#1b1f29f2";
const MODULE_ACTIVE = "#222736f5";
const SURFACE = "#ffffff18";
const TEXT = "#f0f4f8";
const DIM = "#9aa3b2";
const BLUE = "#89b4fa";
const GREEN = "#a6e3a1";
const RED = "#f38ba8";
const SAMPLES = 24;
const GRAPH_WIDTH = 44;
const GRAPH_HEIGHT = 13;

const PALETTE = {
  background: "#111318f4",
  borderColor: "#ffffff20",
  accent: BLUE,
  badge: BLUE,
  onBadge: "#0f1218",
};

function Module({
  active = false,
  onClick,
  children,
}: {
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
      background={active ? MODULE_ACTIVE : MODULE_BG}
      borderColor={active ? "#89b4fa55" : "#ffffff18"}
      borderWidth={1}
      hover={onClick ? { background: active ? MODULE_ACTIVE : MODULE_HOVER } : undefined}
      onClick={onClick}
    >
      {children}
    </Row>
  );
}

function CpuSparkline({ history }: { history: number[] }) {
  const step = GRAPH_WIDTH / Math.max(1, history.length - 1);
  const points = history.map(
    (cpu, index) =>
      `${(index * step).toFixed(1)} ${(GRAPH_HEIGHT - 1 - (Math.min(100, Math.max(0, cpu)) / 100) * (GRAPH_HEIGHT - 2)).toFixed(1)}`,
  );
  const line = `M${points.join("L")}`;
  const color = history[history.length - 1] >= 85 ? RED : BLUE;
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

export function FloatBar() {
  const { menuBarHeight } = useScreen();
  const height = Math.max(28, menuBarHeight || 32);
  const ringState = useRing();
  const { name: app } = useFrontApp();
  const stats = useSystemStats();
  const audio = useAudio();
  const network = useNetwork();
  const battery = useBattery();
  const { now } = useClock();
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

  if (ringState.fullscreen) return null;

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
            <Module>
              <Icon name="apple.logo" size={12} color={TEXT} />
              <Text size={12} weight="semibold" color={TEXT} maxWidth={160}>
                {app || "Desktop"}
              </Text>
            </Module>
            {ringState.workspaces.length > 0 && (
              <Row
                height={24}
                align="center"
                gap={2}
                paddingX={3}
                radius={7}
                background={MODULE_BG}
                borderColor="#ffffff18"
                borderWidth={1}
                onScroll={(deltaY) => ring.cycleWorkspace(deltaY)}
              >
                {ringState.workspaces.map(({ name, label, focused, urgent }) => (
                  <Stack
                    key={name}
                    width={focused ? 28 : 22}
                    height={18}
                    radius={5}
                    background={focused ? BLUE : "clear"}
                    hover={{ background: focused ? BLUE : SURFACE }}
                    spring="snappy"
                    onClick={() => ring.focusWorkspace(name)}
                  >
                    <Text
                      size={11.5}
                      weight="semibold"
                      color={focused ? "#0f1218" : urgent ? RED : TEXT}
                      tabular
                    >
                      {label}
                    </Text>
                  </Stack>
                ))}
              </Row>
            )}
            <Spacer />
            <Module>
              <CpuSparkline history={cpuHistory} />
              <Text size={11.5} weight="semibold" color={stats.cpu >= 85 ? RED : BLUE} tabular>
                {`${Math.round(stats.cpu)}%`}
              </Text>
              <Text size={11.5} weight="semibold" color={GREEN} tabular>
                {`${stats.memoryUsedGB.toFixed(1)}G`}
              </Text>
            </Module>
            <Module active={open} onClick={() => setOpen((wasOpen) => !wasOpen)}>
              <Icon
                name={network.connected ? "wifi" : "wifi.slash"}
                size={12}
                weight="semibold"
                color={network.connected ? TEXT : RED}
              />
              <Icon
                name={speakerIcon(audio.volume, audio.muted)}
                size={12}
                weight="semibold"
                color={TEXT}
              />
              {battery.hasBattery && (
                <Row align="center" gap={4}>
                  <Icon
                    name={batteryIcon(battery.percent, battery.charging)}
                    width={19}
                    size={12}
                    weight="semibold"
                    color={lowBattery ? RED : GREEN}
                  />
                  <Text size={11.5} weight="semibold" color={lowBattery ? RED : TEXT} tabular>
                    {`${battery.percent}%`}
                  </Text>
                </Row>
              )}
              <Text size={11.5} weight="medium" color={DIM}>
                {shortDate(now)}
              </Text>
              <Text size={11.5} weight="semibold" color={TEXT} tabular>
                {shortTime(now)}
              </Text>
              <Icon name="switch.2" size={11.5} weight="semibold" color={BLUE} />
            </Module>
          </Row>
        </Stack>
      </Surface>
      {open && (
        <ControlCenter
          at="top-right"
          marginY={6}
          palette={PALETTE}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
