import {
  Circle,
  Column,
  Icon,
  setLevel,
  Spacer,
  Stack,
  Surface,
  Text,
  useAudio,
  useBattery,
  useClock,
  useDisk,
  useNetwork,
  useReservedSpace,
  useScreen,
  useSystemStats,
  useWindowManager,
} from "quickzsh";
import { colors } from "..";

export const MARGIN = 16;
export const BAR_WIDTH = 68;
const ITEM_WIDTH = 46;
const ITEM_RADIUS = 14;

export type CardName = "apps" | "system" | "battery" | "music" | "wifi" | "sound" | "calendar";

interface BarProps {
  open: CardName | null;
  onOpen: (card: CardName) => void;
}

function Gauge({
  icon,
  percent,
  color,
  open,
  onClick,
}: {
  icon: string;
  percent: number;
  color: string;
  open: boolean;
  onClick: () => void;
}) {
  return (
    <Stack
      width={ITEM_WIDTH}
      height={ITEM_WIDTH}
      radius={ITEM_WIDTH / 2}
      background={open ? colors.raised : "clear"}
      hover={{ background: colors.raised }}
      press={{ scale: 0.94 }}
      onClick={onClick}
    >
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

function Gauges({ open, onOpen }: BarProps) {
  const { cpu, memoryPercent } = useSystemStats();
  const { usedPercent } = useDisk();
  const battery = useBattery();
  const system = { open: open === "system", onClick: () => onOpen("system") };
  return (
    <Column gap={12}>
      <Gauge icon="cpu" percent={cpu} color={colors.red} {...system} />
      <Gauge icon="memorychip" percent={memoryPercent} color={colors.green} {...system} />
      <Gauge icon="internaldrive" percent={usedPercent} color={colors.blue} {...system} />
      {battery.hasBattery && (
        <Gauge
          icon="bolt.fill"
          percent={battery.percent}
          color={colors.aqua}
          open={open === "battery"}
          onClick={() => onOpen("battery")}
        />
      )}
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

function ControlButton({
  icon,
  color,
  open,
  onClick,
  onScroll,
}: {
  icon: string;
  color: string;
  open: boolean;
  onClick: () => void;
  onScroll?: (deltaY: number) => void;
}) {
  return (
    <Stack
      width={ITEM_WIDTH - 8}
      height={32}
      radius={10}
      background={open ? colors.track : "clear"}
      hover={{ background: colors.track }}
      press={{ scale: 0.92 }}
      onClick={onClick}
      onScroll={onScroll}
    >
      <Icon name={icon} size={15} weight="semibold" color={color} />
    </Stack>
  );
}

function Controls({ open, onOpen }: BarProps) {
  const { connected } = useNetwork();
  const { volume, muted } = useAudio();
  return (
    <Column width={ITEM_WIDTH} align="center" paddingY={6} radius={ITEM_RADIUS} background={colors.raised}>
      <ControlButton icon="music.note" color={colors.text} open={open === "music"} onClick={() => onOpen("music")} />
      <ControlButton
        icon={connected ? "wifi" : "wifi.slash"}
        color={colors.blue}
        open={open === "wifi"}
        onClick={() => onOpen("wifi")}
      />
      <ControlButton
        icon={muted ? "speaker.slash.fill" : "speaker.wave.2.fill"}
        color={colors.orange}
        open={open === "sound"}
        onClick={() => onOpen("sound")}
        onScroll={(delta) => setLevel("volume", Math.max(0, Math.min(100, volume + Math.sign(delta) * 5)))}
      />
    </Column>
  );
}

function Clock({ onClick }: { onClick: () => void }) {
  const { now } = useClock(60_000);
  const [hours, minutes] = now.toLocaleTimeString("en-GB").split(":");
  return (
    <Column
      width={ITEM_WIDTH}
      align="center"
      paddingY={8}
      radius={ITEM_RADIUS}
      background={colors.yellow}
      press={{ scale: 0.94 }}
      onClick={onClick}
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

export function Bar({ open, onOpen }: BarProps) {
  const { visibleHeight } = useScreen();
  const height = visibleHeight - MARGIN * 2;
  useReservedSpace({ left: MARGIN + BAR_WIDTH });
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
          onClick={() => onOpen("apps")}
        >
          <Icon name="apple.logo" size={21} color={colors.background} />
        </Stack>
        <Workspaces />
        <Spacer />
        <Gauges open={open} onOpen={onOpen} />
        <Spacer />
        <Controls open={open} onOpen={onOpen} />
        <Clock onClick={() => onOpen("calendar")} />
      </Column>
    </Surface>
  );
}
