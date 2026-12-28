import {
  Circle,
  Column,
  Icon,
  Image,
  Row,
  setLevel,
  Slider,
  Spacer,
  Stack,
  Surface,
  Text,
  useAudio,
  useBattery,
  useClock,
  useMedia,
  useSystemStats,
  type Child,
} from "quickzsh";
import { colors } from "..";
import { shortTime } from "../system";
import { BAR_HEIGHT, MARGIN_X, MARGIN_Y } from "./Bar";
import { Calendar } from "./Calendar";

const WIDTH = 348;
const PADDING = 14;
const CARD_WIDTH = WIDTH - PADDING * 2;
const VOLUME_HEIGHT = 42;

function Card({ padding, children }: { padding: number; children: Child }) {
  return (
    <Column width={CARD_WIDTH} padding={padding} radius={16} align="stretch" background={colors.card}>
      {children}
    </Column>
  );
}

function Header({ now }: { now: Date }) {
  return (
    <Row width={CARD_WIDTH} height={78} align="end" paddingX={6} paddingBottom={4}>
      <Text size={76} weight="light" letterSpacing={-3} color={colors.rose} tabular>
        {shortTime(now)}
      </Text>
      <Spacer />
      <Column align="end" gap={2} paddingBottom={8}>
        <Text size={14} weight="medium" color={colors.text}>
          {now.toLocaleDateString("en-GB", { weekday: "long" })}
        </Text>
        <Text size={14} weight="medium" color={colors.mutedText}>
          {now.toLocaleDateString("en-GB", { day: "numeric", month: "long" })}
        </Text>
      </Column>
    </Row>
  );
}

function StatRing({ size, percent, color }: { size: number; percent: number; color: string }) {
  return (
    <Circle
      size={size}
      progress={percent / 100}
      stroke={color}
      trackColor={colors.track}
      strokeWidth={11}
      lineCap="round"
    />
  );
}

function StatRow({ name, percent, color }: { name: string; percent: number; color: string }) {
  return (
    <Row align="center" gap={9}>
      <Circle size={9} fill={color} />
      <Text flex={1} size={14} weight="medium" color={colors.text}>
        {name}
      </Text>
      <Text size={17} weight="bold" color={colors.text} tabular>
        {Math.round(percent)}
      </Text>
    </Row>
  );
}

function Stats() {
  const { cpu, memoryPercent } = useSystemStats();
  const battery = useBattery();
  return (
    <Card padding={14}>
      <Row align="center" gap={18}>
        <Stack width={134} height={134}>
          {battery.hasBattery && <StatRing size={132} percent={battery.percent} color={colors.iris} />}
          <StatRing size={102} percent={memoryPercent} color={colors.gold} />
          <StatRing size={72} percent={cpu} color={colors.love} />
        </Stack>
        <Column flex={1} gap={13} align="stretch">
          {battery.hasBattery && <StatRow name="Battery" percent={battery.percent} color={colors.iris} />}
          <StatRow name="Memory" percent={memoryPercent} color={colors.gold} />
          <StatRow name="CPU" percent={cpu} color={colors.love} />
        </Column>
      </Row>
    </Card>
  );
}

function NowPlaying() {
  const { status, track, turnOn, playPause } = useMedia();
  const canTurnOn = status === "ask" || status === "off";
  if (!track) {
    return (
      <Card padding={11}>
        <Row height={30} align="center" gap={11} paddingX={4}>
          <Icon name="music.note" size={15} color={colors.rose} />
          <Text flex={1} size={13} weight="medium" color={colors.text}>
            {canTurnOn ? "Show what's playing here" : "Nothing playing"}
          </Text>
          {canTurnOn && (
            <Row height={28} align="center" paddingX={12} radius={14} background={colors.rose} onClick={turnOn}>
              <Text size={12} weight="bold" color={colors.base}>
                Turn on
              </Text>
            </Row>
          )}
        </Row>
      </Card>
    );
  }
  return (
    <Card padding={11}>
      <Row height={58} align="center" gap={13}>
        {track.artUrl && <Image src={track.artUrl} width={58} height={58} radius={12} />}
        <Column flex={1} gap={2}>
          <Text size={15} weight="semibold" color={colors.text} maxWidth={176}>
            {track.title}
          </Text>
          <Text size={13} weight="medium" color={colors.mutedText} maxWidth={176}>
            {track.artist}
          </Text>
        </Column>
        <Stack
          width={38}
          height={38}
          radius={19}
          hover={{ background: colors.hover }}
          press={{ scale: 0.92 }}
          onClick={playPause}
        >
          <Icon name={track.isPlaying ? "pause.fill" : "play.fill"} size={19} color={colors.rose} />
        </Stack>
      </Row>
    </Card>
  );
}

function Volume() {
  const { volume, muted } = useAudio();
  return (
    <Stack width={CARD_WIDTH} height={VOLUME_HEIGHT} radius={14} clip>
      <Slider
        width={CARD_WIDTH}
        height={VOLUME_HEIGHT}
        baseHeight={VOLUME_HEIGHT}
        hoverHeight={VOLUME_HEIGHT}
        radius={14}
        showKnobOnHover={false}
        value={volume / 100}
        fillColor={colors.foam}
        trackColor={colors.card}
        onChange={(fraction) => setLevel("volume", fraction * 100)}
        onCommit={(fraction) => setLevel("volume", fraction * 100)}
      />
      <Icon
        name={muted ? "speaker.slash.fill" : "speaker.wave.2.fill"}
        position="absolute"
        x={14}
        y={13}
        size={15}
        color={volume > 0 ? colors.base : colors.text}
      />
      <Text
        position="absolute"
        right={14}
        y={12}
        size={14}
        weight="semibold"
        color={volume > 88 ? colors.base : colors.text}
        tabular
      >
        {volume}
      </Text>
    </Stack>
  );
}

export function Dashboard({ onClose }: { onClose: () => void }) {
  const { now } = useClock(60_000);
  return (
    <Surface
      id="rose-pine-dashboard"
      anchor="top-right"
      marginX={MARGIN_X}
      marginY={MARGIN_Y + BAR_HEIGHT + 12}
      width={WIDTH}
      radius={26}
      glass="hud"
      borderColor={colors.edge}
      borderWidth={1}
      rememberPosition={false}
      enter="slide-left"
      exit="slide-right"
      onClickOutside={onClose}
    >
      <Column width={WIDTH} padding={PADDING} gap={10} background={colors.glass}>
        <Header now={now} />
        <Stats />
        <Card padding={10}>
          <Calendar now={now} />
        </Card>
        <NowPlaying />
        <Volume />
      </Column>
    </Surface>
  );
}
