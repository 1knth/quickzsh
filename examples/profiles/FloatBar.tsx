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

const BAR_HEIGHT = 44;
const MODULE_BG = "#181a26f0";
const SURFACE = "#31354a";
const TEXT = "#cdd6f4";
const DIM = "#9399b2";
const BLUE = "#89b4fa";
const MAUVE = "#cba6f7";
const GREEN = "#a6e3a1";
const RED = "#f38ba8";
const SAMPLES = 36;
const GRAPH_WIDTH = 56;
const GRAPH_HEIGHT = 16;

const PALETTE = {
  background: "#161822f4",
  borderColor: "#89b4fa38",
  accent: BLUE,
  badge: BLUE,
  onBadge: "#11131c",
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
      height={32}
      align="center"
      gap={12}
      paddingX={12}
      radius={10}
      background={active ? "#25293bf5" : MODULE_BG}
      borderColor={active ? "#89b4fa55" : "#ffffff14"}
      borderWidth={1}
      hover={onClick ? { background: "#232738f5" } : undefined}
      onClick={onClick}
    >
      {children}
    </Row>
  );
}

function CpuSparkline({ history }: { history: number[] }) {
  const step = GRAPH_WIDTH / (SAMPLES - 1);
  const start = GRAPH_WIDTH - (history.length - 1) * step;
  const points = history.map(
    (cpu, index) =>
      `${start + index * step} ${GRAPH_HEIGHT - 1 - (cpu / 100) * (GRAPH_HEIGHT - 2)}`,
  );
  const line = `M${points.join("L")}`;
  const color = history[history.length - 1] >= 85 ? RED : BLUE;
  return (
    <Stack width={GRAPH_WIDTH} height={GRAPH_HEIGHT}>
      <Path
        position="absolute"
        d={`${line}V${GRAPH_HEIGHT}H${start}Z`}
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
        strokeWidth={1.3}
        lineJoin="round"
      />
    </Stack>
  );
}

export function FloatBar() {
  const { width } = useScreen();
  const ringState = useRing();
  const { name: app } = useFrontApp();
  const stats = useSystemStats();
  const audio = useAudio();
  const network = useNetwork();
  const battery = useBattery();
  const { now } = useClock();
  const [open, setOpen] = useState(false);
  const [cpuHistory, setCpuHistory] = useState([stats.cpu]);

  useEffect(() => {
    setCpuHistory((history) => [...history.slice(1 - SAMPLES), stats.cpu]);
  }, [stats]);

  if (ringState.fullscreen) return null;

  const lowBattery = battery.hasBattery && battery.percent <= 15 && !battery.charging;

  return (
    <>
      <Surface
        id="float-bar"
        at="top-left"
        screen="all"
        marginX={0}
        marginY={0}
        width="100%"
        height={BAR_HEIGHT}
        radius={0}
        background="clear"
        clickThrough="auto"
        rememberPosition={false}
      >
        <Row width={width} height={BAR_HEIGHT} align="center" gap={8} paddingX={10}>
          <Module>
            <Icon name="apple.logo" size={13.5} color={MAUVE} />
            <Text size={12.5} weight="semibold" color={TEXT} maxWidth={180}>
              {app || "Desktop"}
            </Text>
          </Module>
          {ringState.workspaces.length > 0 && (
            <Row
              height={32}
              align="center"
              gap={4}
              paddingX={5}
              radius={10}
              background={MODULE_BG}
              borderColor="#ffffff14"
              borderWidth={1}
              onScroll={(deltaY) => ring.cycleWorkspace(deltaY)}
            >
              {ringState.workspaces.map(({ name, label, focused, urgent }) => (
                <Stack
                  key={name}
                  width={focused ? 36 : 24}
                  height={22}
                  radius={6}
                  background={focused ? BLUE : "clear"}
                  hover={{ background: focused ? BLUE : SURFACE }}
                  spring="snappy"
                  onClick={() => ring.focusWorkspace(name)}
                >
                  <Text
                    size={12}
                    weight="semibold"
                    color={focused ? "#11131c" : urgent ? RED : TEXT}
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
            <Text size={12} weight="semibold" color={stats.cpu >= 85 ? RED : BLUE} tabular>
              {`${Math.round(stats.cpu)}%`}
            </Text>
            <Text size={12} weight="semibold" color={GREEN} tabular>
              {`${stats.memoryUsedGB.toFixed(1)}G`}
            </Text>
          </Module>
          <Module active={open} onClick={() => setOpen((wasOpen) => !wasOpen)}>
            <Icon
              name={network.connected ? "wifi" : "wifi.slash"}
              size={12.5}
              weight="semibold"
              color={network.connected ? TEXT : RED}
            />
            <Icon
              name={speakerIcon(audio.volume, audio.muted)}
              size={12.5}
              weight="semibold"
              color={TEXT}
            />
            {battery.hasBattery && (
              <Row align="center" gap={4}>
                <Icon
                  name={batteryIcon(battery.percent, battery.charging)}
                  width={20}
                  size={12.5}
                  weight="semibold"
                  color={lowBattery ? RED : GREEN}
                />
                <Text size={12} weight="semibold" color={lowBattery ? RED : TEXT} tabular>
                  {`${battery.percent}%`}
                </Text>
              </Row>
            )}
            <Text size={12} weight="medium" color={DIM}>
              {shortDate(now)}
            </Text>
            <Text size={12} weight="semibold" color={TEXT} tabular>
              {shortTime(now)}
            </Text>
            <Icon name="switch.2" size={12} weight="semibold" color={BLUE} />
          </Module>
        </Row>
      </Surface>
      {open && (
        <ControlCenter
          at="top-right"
          marginY={BAR_HEIGHT + 4}
          palette={PALETTE}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
