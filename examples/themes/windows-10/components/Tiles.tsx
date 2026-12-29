import {
  Box,
  Column,
  Icon,
  Image,
  Path,
  Row,
  Stack,
  Text,
  useBattery,
  useClock,
  useEffect,
  useMedia,
  useState,
  useSystemStats,
  type Child,
} from "quickzsh";
import { colors, weather } from "..";
import type { App } from "../apps";
import { openApp } from "../system";
import { useWeather } from "../weather";

const UNIT = 92;
const GAP = 4;
const WIDE = UNIT * 2 + GAP;
export const TILES_WIDTH = WIDE * 2 + GAP;
const GRAPH_POINTS = 24;
const GRAPH_HEIGHT = 26;

export type Page = "calendar" | "weather" | "battery" | "system";

function Tile({
  label,
  width = UNIT,
  height = UNIT,
  background,
  color = colors.text,
  onClick,
  children,
}: {
  label: string;
  width?: number;
  height?: number;
  background: string;
  color?: string;
  onClick: () => void;
  children: Child;
}) {
  return (
    <Stack width={width} height={height} background={background} clip press={{ scale: 0.97 }} onClick={onClick}>
      {children}
      <Text position="absolute" x={10} bottom={7} maxWidth={width - 20} size={12} weight="medium" color={color}>
        {label}
      </Text>
    </Stack>
  );
}

function Reading({ size = 28, color = colors.text, children }: { size?: number; color?: string; children: string }) {
  return (
    <Text position="absolute" x={10} y={7} size={size} weight="bold" color={color} tabular>
      {children}
    </Text>
  );
}

function DateTile({ onClick }: { onClick: () => void }) {
  const { now } = useClock(60_000);
  return (
    <Tile
      label={now.toLocaleDateString("en-US", { weekday: "long" })}
      width={WIDE}
      height={WIDE}
      background={colors.accent}
      onClick={onClick}
    >
      <Text position="absolute" x={8} y={-10} size={132} weight="bold" letterSpacing={-6} color={colors.text}>
        {now.getDate()}
      </Text>
      <Text position="absolute" x={10} bottom={25} size={14} weight="semibold" color={colors.text}>
        {now.toLocaleDateString("en-US", { month: "long" })}
      </Text>
    </Tile>
  );
}

function MusicTile({ onClose }: { onClose: () => void }) {
  const { status, track, turnOn, playPause } = useMedia();
  if (!track) {
    const canTurnOn = status === "ask" || status === "off";
    return (
      <Tile
        label={canTurnOn ? "Show what's playing" : "Nothing playing"}
        width={WIDE}
        height={WIDE}
        background={colors.tile}
        onClick={
          canTurnOn
            ? turnOn
            : () => {
                openApp("Music");
                onClose();
              }
        }
      >
        <Icon name="music.note" size={64} color={colors.text} />
      </Tile>
    );
  }
  return (
    <Tile label={track.artist} width={WIDE} height={WIDE} background={colors.tile} onClick={playPause}>
      {track.artUrl && <Image src={track.artUrl} width={WIDE} height={WIDE} />}
      <Box
        position="absolute"
        x={0}
        bottom={0}
        width={WIDE}
        height={104}
        gradient={["#00000000", "#000000c0"]}
      />
      <Text position="absolute" x={10} bottom={25} maxWidth={WIDE - 20} size={15} weight="bold" color={colors.text}>
        {track.title}
      </Text>
      <Icon
        name={track.isPlaying ? "pause.fill" : "play.fill"}
        position="absolute"
        right={12}
        top={12}
        size={18}
        color={colors.text}
      />
    </Tile>
  );
}

function WeatherTile({ onClick }: { onClick: () => void }) {
  const { temperature, symbol } = useWeather(weather);
  return (
    <Tile label={weather.location} width={WIDE} background={colors.weather} onClick={onClick}>
      <Reading size={38}>{temperature}</Reading>
      <Icon name={symbol} position="absolute" right={18} top={14} size={34} color={colors.text} />
    </Tile>
  );
}

function BatteryTile({ onClick }: { onClick: () => void }) {
  const { percent } = useBattery();
  return (
    <Tile label="Battery" background={colors.text} color={colors.accent} onClick={onClick}>
      <Reading color={colors.accent}>{`${percent}%`}</Reading>
    </Tile>
  );
}

function MemoryTile({ onClick }: { onClick: () => void }) {
  const { memoryPercent } = useSystemStats();
  return (
    <Tile label="Memory" background={colors.memory} onClick={onClick}>
      <Reading>{`${Math.round(memoryPercent)}%`}</Reading>
    </Tile>
  );
}

function ProcessorTile({ onClick }: { onClick: () => void }) {
  const stats = useSystemStats();
  const [history, setHistory] = useState<number[]>([]);
  useEffect(() => {
    setHistory((previous) => [...previous, stats.cpu].slice(-GRAPH_POINTS));
  }, [stats]);
  const step = WIDE / (GRAPH_POINTS - 1);
  const points = history.map((cpu, index) => {
    const x = WIDE - (history.length - 1 - index) * step;
    const y = 2 + (1 - cpu / 100) * (GRAPH_HEIGHT - 4);
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  return (
    <Tile label="Processor" width={WIDE} background={colors.tile} onClick={onClick}>
      <Reading>{`${Math.round(stats.cpu)}%`}</Reading>
      {points.length > 1 && (
        <Path
          d={`M${points.join("L")}`}
          position="absolute"
          x={0}
          bottom={28}
          width={WIDE}
          height={GRAPH_HEIGHT}
          viewBox={[0, 0, WIDE, GRAPH_HEIGHT]}
          stroke={colors.graph}
          strokeWidth={2}
          lineJoin="round"
        />
      )}
    </Tile>
  );
}

function AppTile({ app, onOpen }: { app: App; onOpen: (app: App) => void }) {
  return (
    <Tile label={app.name} background={colors.tile} onClick={() => onOpen(app)}>
      <Image src={app.path} position="absolute" x={23} y={12} width={46} height={46} />
    </Tile>
  );
}

export function Tiles({
  apps,
  onOpen,
  onPage,
  onClose,
}: {
  apps: App[];
  onOpen: (app: App) => void;
  onPage: (page: Page) => void;
  onClose: () => void;
}) {
  const battery = useBattery();
  const [first, second, ...rest] = apps.slice(1, 7).map((app) => <AppTile key={app.path} app={app} onOpen={onOpen} />);
  return (
    <Column gap={GAP}>
      <Row gap={GAP}>
        <DateTile onClick={() => onPage("calendar")} />
        <MusicTile onClose={onClose} />
      </Row>
      <Row gap={GAP}>
        <WeatherTile onClick={() => onPage("weather")} />
        {battery.hasBattery && <BatteryTile onClick={() => onPage("battery")} />}
        <MemoryTile onClick={() => onPage("system")} />
      </Row>
      <Row gap={GAP}>
        <ProcessorTile onClick={() => onPage("system")} />
        {first}
        {second}
      </Row>
      <Row gap={GAP}>{rest}</Row>
    </Column>
  );
}
