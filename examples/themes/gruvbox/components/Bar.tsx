import {
  Circle,
  Column,
  Icon,
  setLevel,
  setSwitch,
  Spacer,
  Stack,
  Surface,
  Text,
  useAudio,
  useBattery,
  useClock,
  useDisk,
  useNetwork,
  useScreen,
  useSystemStats,
  useWindowManager,
} from "quickzsh";
import { colors } from "..";
import { openApp, openAppLauncher, openSettings } from "../system";

export const MARGIN = 16;
export const BAR_WIDTH = 68;
const ITEM_WIDTH = 46;
const ITEM_RADIUS = 14;

function Gauge({ icon, percent, color }: { icon: string; percent: number; color: string }) {
  return (
    <Stack width={ITEM_WIDTH} height={ITEM_WIDTH} press={{ scale: 0.94 }} onClick={() => openApp("Activity Monitor")}>
      <Circle
        size={44}
        progress={percent / 100}
        stroke={color}
        trackColor={colors.track}
        strokeWidth={4.5}
        lineCap="round"
      />
      <Icon name={icon} size={14} weight="semibold" color={color} />
    </Stack>
  );
}

function Gauges() {
  const { cpu, memoryPercent } = useSystemStats();
  const { usedPercent } = useDisk();
  const battery = useBattery();
  return (
    <Column gap={12}>
      <Gauge icon="cpu" percent={cpu} color={colors.red} />
      <Gauge icon="memorychip" percent={memoryPercent} color={colors.green} />
      <Gauge icon="internaldrive" percent={usedPercent} color={colors.blue} />
      {battery.hasBattery && <Gauge icon="bolt.fill" percent={battery.percent} color={colors.aqua} />}
    </Column>
  );
}

function Workspaces() {
  const { workspaces, focusWorkspace, cycleWorkspace } = useWindowManager();
  if (workspaces.length === 0) return null;
  return (
    <Column
      align="center"
      gap={9}
      width={ITEM_WIDTH}
      paddingY={12}
      radius={ITEM_RADIUS}
      background={colors.raised}
      onScroll={cycleWorkspace}
    >
      {workspaces.map(({ name, focused, windows = [] }) => (
        <Stack
          key={name}
          width={12}
          height={focused ? 38 : 12}
          radius={6}
          background={focused ? colors.yellow : windows.length > 0 ? colors.text : colors.track}
          spring="snappy"
          onClick={() => focusWorkspace(name)}
        />
      ))}
    </Column>
  );
}

function Controls({ musicOpen, onMusic }: { musicOpen: boolean; onMusic: () => void }) {
  const { connected } = useNetwork();
  const { volume, muted } = useAudio();
  return (
    <Column width={ITEM_WIDTH} align="center" paddingY={6} radius={ITEM_RADIUS} background={colors.raised}>
      <Stack width={ITEM_WIDTH} height={32} onClick={onMusic}>
        <Icon name="music.note" size={16} weight="semibold" color={musicOpen ? colors.yellow : colors.text} />
      </Stack>
      <Stack width={ITEM_WIDTH} height={32} onClick={() => openSettings("com.apple.wifi-settings-extension")}>
        <Icon name={connected ? "wifi" : "wifi.slash"} size={15} weight="semibold" color={colors.blue} />
      </Stack>
      <Stack
        width={ITEM_WIDTH}
        height={32}
        onClick={() => setSwitch("muted", !muted)}
        onScroll={(delta) => setLevel("volume", Math.max(0, Math.min(100, volume + Math.sign(delta) * 5)))}
      >
        <Icon name={muted ? "speaker.slash.fill" : "speaker.wave.2.fill"} size={14} color={colors.orange} />
      </Stack>
    </Column>
  );
}

function Clock() {
  const { now } = useClock(60_000);
  const [hours, minutes] = now.toLocaleTimeString("en-GB").split(":");
  return (
    <Column
      width={ITEM_WIDTH}
      align="center"
      paddingY={8}
      radius={ITEM_RADIUS}
      background={colors.yellow}
      onClick={() => openApp("Calendar")}
    >
      <Text size={22} weight="bold" color={colors.background} tabular>
        {hours}
      </Text>
      <Text size={22} weight="bold" color={colors.background} tabular>
        {minutes}
      </Text>
    </Column>
  );
}

export function Bar({ musicOpen, onMusic }: { musicOpen: boolean; onMusic: () => void }) {
  const { visibleHeight } = useScreen();
  const height = visibleHeight - MARGIN * 2;
  return (
    <Surface
      id="gruvbox"
      anchor="bottom-left"
      marginX={MARGIN}
      marginY={MARGIN}
      width={BAR_WIDTH}
      height={height}
      radius={22}
      background={colors.background}
      shadow
      rememberPosition={false}
    >
      <Column width={BAR_WIDTH} height={height} align="center" gap={12} paddingY={11}>
        <Stack
          width={ITEM_WIDTH}
          height={ITEM_WIDTH}
          radius={ITEM_RADIUS}
          background={colors.orange}
          press={{ scale: 0.94 }}
          onClick={openAppLauncher}
        >
          <Icon name="apple.logo" size={21} color={colors.background} />
        </Stack>
        <Workspaces />
        <Spacer />
        <Gauges />
        <Spacer />
        <Controls musicOpen={musicOpen} onMusic={onMusic} />
        <Clock />
      </Column>
    </Surface>
  );
}
