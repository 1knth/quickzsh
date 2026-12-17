/** @jsxImportSource quickzsh */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import type { Child, VNode } from "../jsx-runtime";
import {
  Box,
  Button,
  Column,
  Equalizer,
  Icon,
  Image,
  Marquee,
  Row,
  Slider,
  Spacer,
  Stack,
  Surface,
  Text,
} from "../primitives";
import {
  createContext,
  useCallback,
  useContext,
  useControl,
  useEffect,
  useInterval,
  useRef,
  useScreen,
  useState,
} from "../reconciler";

export type BuiltinMode = "music" | "weather" | "timer" | "off";
export type IslandExpansion = "idle" | "peek" | "panel";

export interface WeatherConfig {
  location?: string;
  latitude?: number;
  longitude?: number;
}

export interface NotchTheme {
  background?: string;
  rimColor?: string;
  accentColor?: string;
}

export interface NotchTabProps {
  id: string;
  icon: string;
  isOff?: boolean;
  idleWingWidth?: number;
  peekWingWidth?: number;
  peekHeight?: number;
  panelHeight?: number;
  idleLeft?: Child;
  idleRight?: Child;
  idle?: Child;
  peekLeft?: Child;
  peekRight?: Child;
  peekBottom?: Child;
  peek?: Child;
  panel?: Child;
}

export interface NotchIslandProps {
  id?: string;
  defaultMode?: string;
  modes?: BuiltinMode[];
  weather?: WeatherConfig;
  timerPresets?: number[];
  spotifyEnvPath?: string;
  theme?: NotchTheme;
  children?: Child;
}

interface RegisteredTab {
  id: string;
  icon: string;
  isOff: boolean;
  idleWingWidth: number;
  peekWingWidth: number;
  peekHeight: number;
  panelHeight: number;
}

interface NotchContextValue {
  activeTabId: string;
  effectiveTabId: string;
  expansion: IslandExpansion;
  notchWidth: number;
  notchHeight: number;
  pillWidth: number;
  pillHeight: number;
  switcherWidth: number;
  theme: NotchTheme;
  weather?: WeatherConfig;
  timerPresets: number[];
  spotifyEnvPath?: string;
  registerTab: (tab: RegisteredTab) => void;
}

const NotchContext = createContext<NotchContextValue | null>(null);

function tabListEqual(a: RegisteredTab[], b: RegisteredTab[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (
      x.id !== y.id ||
      x.icon !== y.icon ||
      x.isOff !== y.isOff ||
      x.idleWingWidth !== y.idleWingWidth ||
      x.peekWingWidth !== y.peekWingWidth ||
      x.peekHeight !== y.peekHeight ||
      x.panelHeight !== y.panelHeight
    ) {
      return false;
    }
  }
  return true;
}

export function NotchTab({
  id,
  icon,
  isOff = false,
  idleWingWidth = 44,
  peekWingWidth = 154,
  peekHeight = 48,
  panelHeight = 114,
  idleLeft,
  idleRight,
  idle,
  peekLeft,
  peekRight,
  peekBottom,
  peek,
  panel,
}: NotchTabProps): VNode | null {
  const ctx = useContext(NotchContext);
  if (!ctx) return null;

  ctx.registerTab({
    id,
    icon,
    isOff,
    idleWingWidth,
    peekWingWidth,
    peekHeight,
    panelHeight,
  });

  const activeIsOff = ctx.activeTabId === id && isOff;
  if (activeIsOff && ctx.expansion === "idle") return null;
  if (ctx.effectiveTabId !== id) return null;

  if (ctx.expansion === "idle") {
    const leftSlot = idleLeft ?? (idle ? <Icon name={icon} size={13} color={ctx.theme.accentColor ?? "primary"} /> : null);
    const rightSlot = idleRight ?? idle;
    if (!leftSlot && !rightSlot) return null;
    const h = Math.max(ctx.notchHeight + 1, 33);
    return (
      <Row width={ctx.pillWidth} height={h} align="center" paddingX={6}>
        <Row width={Math.max(16, idleWingWidth - 6)} height={h} align="center" justify="center">
          {leftSlot}
        </Row>
        <Spacer width={ctx.notchWidth} />
        <Row width={Math.max(16, idleWingWidth - 6)} height={h} align="center" justify="center">
          {rightSlot}
        </Row>
      </Row>
    );
  }

  if (ctx.expansion === "peek") {
    if (peekLeft !== undefined || peekRight !== undefined) {
      const wingW = Math.max(40, Math.floor((ctx.pillWidth - ctx.notchWidth - 20) / 2));
      return (
        <Column key={`${id}-peek`} width={ctx.pillWidth} height={ctx.pillHeight} paddingX={10} justify="center" gap={3} enter="fade">
          <Row width={ctx.pillWidth - 20} align="center">
            <Row width={wingW} align="center" gap={8}>
              {peekLeft}
            </Row>
            <Spacer width={ctx.notchWidth} />
            <Row width={wingW} align="center" justify="end" gap={6}>
              {peekRight}
            </Row>
          </Row>
          {peekBottom}
        </Column>
      );
    }
    const content = peek ?? idle;
    return (
      <Row key={`${id}-peek`} width={ctx.pillWidth} height={ctx.pillHeight} align="center" justify="center" paddingX={16} gap={10} enter="fade">
        {content}
      </Row>
    );
  }

  const content = panel ?? peek ?? idle;
  return (
    <Box key={`${id}-panel`} width={ctx.pillWidth} height={ctx.pillHeight} enter="fade">
      {content}
    </Box>
  );
}

export function OffTab(): VNode {
  return <NotchTab id="off" icon="eye.slash.fill" isOff idleWingWidth={0} peekWingWidth={154} />;
}

interface TrackInfo {
  title: string;
  artist: string;
  isPlaying: boolean;
  progressMs: number;
  durationMs: number;
  artUrl: string;
  volume: number;
  supportsVolume: boolean;
  fetchedAt: number;
}

interface SpotifyPlayerResponse {
  is_playing?: boolean;
  progress_ms?: number;
  device?: { volume_percent?: number; supports_volume?: boolean };
  item?: {
    name?: string;
    duration_ms?: number;
    artists?: { name?: string }[];
    album?: { images?: { url?: string }[] };
  };
}

interface OpenMeteoResponse {
  current?: { temperature_2m?: number; weather_code?: number; is_day?: number };
  daily?: { temperature_2m_max?: number[]; temperature_2m_min?: number[] };
  hourly?: { time?: string[]; temperature_2m?: number[]; weather_code?: number[]; is_day?: number[] };
}

function resolveSpotifyEnvPath(explicit?: string): string {
  const home = homedir();
  if (explicit) {
    return explicit.startsWith("~/") ? join(home, explicit.slice(2)) : explicit;
  }
  const appEnv = join(home, ".config", "quickzsh", ".env");
  if (existsSync(appEnv)) return appEnv;
  return join(home, ".config", ".env");
}

function parseEnvFile(path: string): Record<string, string> | null {
  if (!existsSync(path)) return null;
  try {
    const text = readFileSync(path, "utf8");
    const out: Record<string, string> = {};
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const clean = line.startsWith("export ") ? line.slice(7) : line;
      const eq = clean.indexOf("=");
      if (eq === -1) continue;
      const key = clean.slice(0, eq).trim();
      let value = clean.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      out[key] = value;
    }
    return out;
  } catch {
    return null;
  }
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${sec < 10 ? "0" : ""}${sec}`;
}

export function MusicTab(): VNode {
  const ctx = useContext(NotchContext);
  const envPath = resolveSpotifyEnvPath(ctx?.spotifyEnvPath);
  const tokenCachePath = join(tmpdir(), `quickzsh-spotify-${process.getuid?.() ?? 0}.token`);
  const tokenRef = useRef<{ token: string; expiry: number }>({ token: "", expiry: 0 });
  const [track, setTrack] = useState<TrackInfo | null>(null);
  const [nowMs, setNowMs] = useState(Date.now);

  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const getToken = useCallback(async (forceRefresh = false): Promise<string | null> => {
    const now = Date.now() / 1000;
    if (!forceRefresh && tokenRef.current.token && now < tokenRef.current.expiry) {
      return tokenRef.current.token;
    }
    if (!forceRefresh && existsSync(tokenCachePath)) {
      try {
        const parts = readFileSync(tokenCachePath, "utf8").trim().split(/\s+/);
        const expiry = Number(parts[1] ?? 0);
        if (parts[0] && now < expiry) {
          tokenRef.current = { token: parts[0], expiry };
          return parts[0];
        }
      } catch {}
    }
    const env = parseEnvFile(envPath);
    if (!env?.CLIENT_ID || !env.CLIENT_SECRET || !env.REFRESH_TOKEN) return null;
    try {
      const basic = btoa(`${env.CLIENT_ID}:${env.CLIENT_SECRET}`);
      const body = new URLSearchParams({ grant_type: "refresh_token", refresh_token: env.REFRESH_TOKEN });
      const res = await fetch("https://accounts.spotify.com/api/token", {
        method: "POST",
        headers: {
          Authorization: `Basic ${basic}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
      });
      if (!res.ok) return null;
      const json = (await res.json()) as { access_token?: string; expires_in?: number };
      if (!json.access_token) return null;
      const expiry = now + (json.expires_in ?? 3600) - 60;
      tokenRef.current = { token: json.access_token, expiry };
      try {
        writeFileSync(tokenCachePath, `${json.access_token} ${Math.floor(expiry)}\n`, { mode: 0o600 });
      } catch {}
      return json.access_token;
    } catch {
      return null;
    }
  }, [envPath, tokenCachePath]);

  const apiCall = useCallback(async (method: string, path: string): Promise<Response | null> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await getToken(attempt > 0);
      if (!token) return null;
      try {
        const res = await fetch(`https://api.spotify.com/v1${path}`, {
          method,
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401 && attempt === 0) continue;
        return res;
      } catch {
        return null;
      }
    }
    return null;
  }, [getToken]);

  const poll = useCallback(async () => {
    const res = await apiCall("GET", "/me/player");
    if (!res || !aliveRef.current) return;
    if (res.status === 204) {
      setTrack(null);
      return;
    }
    if (!res.ok) return;
    try {
      const json = (await res.json()) as SpotifyPlayerResponse;
      if (!aliveRef.current) return;
      const item = json.item;
      if (!item?.name) {
        setTrack(null);
        return;
      }
      const images = item.album?.images ?? [];
      const artUrl = images[1]?.url ?? images[0]?.url ?? "";
      const artist = item.artists?.[0]?.name ?? "";
      setTrack({
        title: item.name,
        artist,
        isPlaying: Boolean(json.is_playing),
        progressMs: json.progress_ms ?? 0,
        durationMs: item.duration_ms ?? 0,
        artUrl,
        volume: typeof json.device?.volume_percent === "number" ? json.device.volume_percent : -1,
        supportsVolume: json.device?.supports_volume !== false,
        fetchedAt: Date.now(),
      });
    } catch {}
  }, [apiCall]);

  useEffect(() => {
    void poll();
  }, [poll]);

  useInterval(() => {
    void poll();
  }, 5000);

  useInterval(() => {
    if (track?.isPlaying) setNowMs(Date.now());
  }, 1000);

  const sendAction = (method: string, path: string, optimistic?: (prev: TrackInfo) => TrackInfo) => {
    if (optimistic) {
      setTrack((prev) => (prev ? optimistic(prev) : prev));
    }
    void apiCall(method, path).then(() => {
      setTimeout(() => void poll(), 300);
    });
  };

  const elapsedMs = track
    ? Math.min(track.durationMs, track.isPlaying ? track.progressMs + Math.max(0, nowMs - track.fetchedAt) : track.progressMs)
    : 0;
  const progress = track && track.durationMs > 0 ? elapsedMs / track.durationMs : 0;
  const accent = ctx?.theme.accentColor ?? "accent";
  const pillW = ctx?.pillWidth ?? 680;
  const notchW = ctx?.notchWidth ?? 179;
  const swW = ctx?.switcherWidth ?? 124;
  const leftMetaW = Math.max(100, Math.floor((pillW - notchW) / 2) - 86);

  const idleLeft = track?.artUrl ? (
    <Image src={track.artUrl} width={24} height={24} radius={6} clip />
  ) : (
    <Icon name="music.note" size={13} color={track ? accent : "dim"} />
  );
  const idleRight = <Equalizer width={18} height={14} playing={Boolean(track?.isPlaying)} color={accent} />;

  const peekLeft = track ? (
    <Row align="center" gap={8} flex={1}>
      {track.artUrl ? (
        <Image src={track.artUrl} width={28} height={28} radius={7} clip />
      ) : (
        <Box width={28} height={28} radius={7} background="surface" align="center" justify="center">
          <Icon name="music.note" size={13} color="dim" />
        </Box>
      )}
      <Column flex={1} gap={1}>
        <Marquee size={12} weight="semibold" color="primary">
          {track.title}
        </Marquee>
        <Marquee size={10.5} weight="medium" color="dim">
          {track.artist || "Spotify"}
        </Marquee>
      </Column>
    </Row>
  ) : (
    <Row align="center" gap={8}>
      <Box width={28} height={28} radius={7} background="surface" align="center" justify="center">
        <Icon name="music.note" size={13} color="dim" />
      </Box>
      <Column gap={1}>
        <Text size={12} weight="semibold" color="dim">
          Nothing playing
        </Text>
        <Text size={10.5} color="faint">
          Spotify
        </Text>
      </Column>
    </Row>
  );

  const peekRight = track ? (
    <Row align="center" gap={4}>
      <Button icon="backward.fill" size={12} diameter={26} onClick={() => sendAction("POST", "/me/player/previous")} />
      <Button
        icon={track.isPlaying ? "pause.fill" : "play.fill"}
        size={13.5}
        diameter={28}
        onClick={() =>
          sendAction("PUT", track.isPlaying ? "/me/player/pause" : "/me/player/play", (p) => ({
            ...p,
            isPlaying: !p.isPlaying,
            progressMs: elapsedMs,
            fetchedAt: Date.now(),
          }))
        }
      />
      <Button icon="forward.fill" size={12} diameter={26} onClick={() => sendAction("POST", "/me/player/next")} />
      <Box width={4} />
      <Equalizer width={16} height={14} playing={track.isPlaying} color={accent} />
    </Row>
  ) : null;

  const peekBottom = track ? (
    <Slider
      width={pillW - 20}
      height={4}
      baseHeight={3}
      hoverHeight={3}
      showKnobOnHover={false}
      value={progress}
      fillColor={accent}
    />
  ) : null;

  const panelView = track ? (
    <Box width={pillW} height={114}>
      <Row position="absolute" x={18} y={14} align="center" gap={14}>
        {track.artUrl ? (
          <Image src={track.artUrl} width={56} height={56} radius={12} clip />
        ) : (
          <Box width={56} height={56} radius={12} background="surface" align="center" justify="center">
            <Icon name="music.note" size={22} color="dim" />
          </Box>
        )}
        <Column width={leftMetaW} gap={3}>
          <Marquee size={15} weight="semibold" color="primary">
            {track.title}
          </Marquee>
          <Marquee size={12.5} weight="medium" color="dim">
            {track.artist || "Spotify"}
          </Marquee>
        </Column>
      </Row>

      <Row position="absolute" x={Math.round(pillW / 2 - 56)} y={42} width={112} align="center" justify="between">
        <Button icon="backward.fill" size={13.5} diameter={32} onClick={() => sendAction("POST", "/me/player/previous")} />
        <Button
          icon={track.isPlaying ? "pause.fill" : "play.fill"}
          size={15}
          diameter={32}
          onClick={() =>
            sendAction("PUT", track.isPlaying ? "/me/player/pause" : "/me/player/play", (p) => ({
              ...p,
              isPlaying: !p.isPlaying,
              progressMs: elapsedMs,
              fetchedAt: Date.now(),
            }))
          }
        />
        <Button icon="forward.fill" size={13.5} diameter={32} onClick={() => sendAction("POST", "/me/player/next")} />
      </Row>

      <Box position="absolute" x={pillW - 18 - swW - 30} y={18}>
        <Equalizer width={18} height={14} playing={track.isPlaying} color={accent} />
      </Box>

      {track.supportsVolume && track.volume >= 0 && (
        <Row position="absolute" x={pillW - 18 - 148} y={50} width={148} align="center" gap={6}>
          <Icon name="speaker.fill" size={11} color="dim" />
          <Slider
            flex={1}
            height={16}
            baseHeight={5}
            hoverHeight={7}
            knobSize={11}
            value={track.volume / 100}
            fillColor="primary"
            onCommit={(frac) => {
              const pct = Math.round(frac * 100);
              sendAction("PUT", `/me/player/volume?volume_percent=${pct}`, (p) => ({ ...p, volume: pct }));
            }}
          />
          <Icon name="speaker.wave.3.fill" size={11} color="dim" />
        </Row>
      )}

      <Row position="absolute" x={18} y={84} width={pillW - 36} align="center" gap={8}>
        <Text size={10.5} color="dim" tabular>
          {formatDuration(elapsedMs)}
        </Text>
        <Slider
          flex={1}
          height={16}
          baseHeight={4}
          hoverHeight={6}
          knobSize={10}
          value={progress}
          fillColor={accent}
          onCommit={(frac) => {
            const targetMs = Math.round(frac * track.durationMs);
            sendAction("PUT", `/me/player/seek?position_ms=${targetMs}`, (p) => ({
              ...p,
              progressMs: targetMs,
              fetchedAt: Date.now(),
            }));
          }}
        />
        <Text size={10.5} color="dim" tabular>
          -{formatDuration(Math.max(0, track.durationMs - elapsedMs))}
        </Text>
      </Row>
    </Box>
  ) : (
    <Box width={pillW} height={88}>
      <Row position="absolute" x={18} y={16} align="center" gap={14}>
        <Box width={56} height={56} radius={12} background="surface" align="center" justify="center">
          <Icon name="music.note" size={22} color="dim" />
        </Box>
        <Column gap={2}>
          <Text size={15} weight="semibold" color="dim">
            Nothing playing
          </Text>
          <Text size={12.5} weight="medium" color="faint">
            Spotify
          </Text>
        </Column>
      </Row>
    </Box>
  );

  return (
    <NotchTab
      id="music"
      icon="music.note"
      idleWingWidth={36}
      peekWingWidth={164}
      peekHeight={52}
      panelHeight={track ? 114 : 88}
      idleLeft={idleLeft}
      idleRight={idleRight}
      peekLeft={peekLeft}
      peekRight={peekRight}
      peekBottom={peekBottom}
      panel={panelView}
    />
  );
}

interface HourlyForecast {
  hour: string;
  symbol: string;
  temp: string;
}

interface WeatherData {
  symbol: string;
  temp: string;
  condition: string;
  high: string;
  low: string;
  location: string;
  hourly: HourlyForecast[];
}

function weatherSymbol(code: number, isDay: boolean): string {
  if (code === 0 || code === 1) return isDay ? "sun.max.fill" : "moon.stars.fill";
  if (code === 2) return isDay ? "cloud.sun.fill" : "cloud.moon.fill";
  if (code === 3) return "cloud.fill";
  if (code === 45 || code === 48) return "cloud.fog.fill";
  if (code >= 51 && code <= 57) return "cloud.drizzle.fill";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "cloud.rain.fill";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "cloud.snow.fill";
  if (code >= 95) return "cloud.bolt.rain.fill";
  return "cloud.fill";
}

function weatherCondition(code: number): string {
  if (code === 0) return "Clear";
  if (code === 1) return "Mostly clear";
  if (code === 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code === 45 || code === 48) return "Fog";
  if (code >= 51 && code <= 57) return "Drizzle";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "Rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "Snow";
  if (code >= 95) return "Thunderstorms";
  return "Weather";
}

function formatHour(iso: string): string {
  const t = iso.indexOf("T");
  if (t === -1) return "";
  const h = Number(iso.slice(t + 1, t + 3));
  if (!Number.isFinite(h)) return "";
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12} ${suffix}`;
}

export function WeatherTab(): VNode {
  const ctx = useContext(NotchContext);
  const location = ctx?.weather?.location ?? "San Francisco";
  const latitude = ctx?.weather?.latitude ?? 37.7749;
  const longitude = ctx?.weather?.longitude ?? -122.4194;
  const pillW = ctx?.pillWidth ?? 680;

  const [data, setData] = useState<WeatherData>({
    symbol: "cloud.sun.fill",
    temp: "--°",
    condition: "Weather",
    high: "--°",
    low: "--°",
    location,
    hourly: [],
  });

  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}` +
      "&current=temperature_2m,weather_code,is_day&hourly=temperature_2m,weather_code,is_day" +
      "&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&forecast_hours=6&timezone=auto";
    try {
      const res = await fetch(url);
      if (!res.ok || !aliveRef.current) return;
      const json = (await res.json()) as OpenMeteoResponse;
      if (!aliveRef.current) return;
      const cur = json.current;
      if (!cur || typeof cur.temperature_2m !== "number") return;
      const temp = Math.round(cur.temperature_2m);
      const code = Number(cur.weather_code ?? 0);
      const isDay = cur.is_day !== 0;
      const hi = typeof json.daily?.temperature_2m_max?.[0] === "number" ? Math.round(json.daily.temperature_2m_max[0]) : temp;
      const lo = typeof json.daily?.temperature_2m_min?.[0] === "number" ? Math.round(json.daily.temperature_2m_min[0]) : temp;
      const hourly: HourlyForecast[] = [];
      const times = json.hourly?.time ?? [];
      const temps = json.hourly?.temperature_2m ?? [];
      const codes = json.hourly?.weather_code ?? [];
      const days = json.hourly?.is_day ?? [];
      const limit = Math.min(6, times.length, temps.length, codes.length, days.length);
      for (let i = 1; i < limit; i++) {
        hourly.push({
          hour: formatHour(times[i]!),
          symbol: weatherSymbol(codes[i]!, days[i]! !== 0),
          temp: `${Math.round(temps[i]!)}°`,
        });
      }
      setData({
        symbol: weatherSymbol(code, isDay),
        temp: `${temp}°`,
        condition: weatherCondition(code),
        high: `${hi}°`,
        low: `${lo}°`,
        location,
        hourly,
      });
    } catch {}
  }, [latitude, longitude, location]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useInterval(() => {
    void refresh();
  }, 600_000);

  return (
    <NotchTab
      id="weather"
      icon="cloud.sun.fill"
      idleWingWidth={42}
      peekWingWidth={154}
      peekHeight={48}
      panelHeight={114}
      idleLeft={<Icon name={data.symbol} size={14} color="primary" />}
      idleRight={
        <Text size={13} weight="semibold" tabular>
          {data.temp}
        </Text>
      }
      peekLeft={
        <Row align="center" gap={8}>
          <Icon name={data.symbol} size={15} color="primary" />
          <Column gap={1}>
            <Text size={12} weight="semibold">
              {data.condition}
            </Text>
            <Text size={10.5} color="dim">
              {data.location} · H {data.high} L {data.low}
            </Text>
          </Column>
        </Row>
      }
      peekRight={
        <Text size={14} weight="semibold" tabular>
          {data.temp}
        </Text>
      }
      panel={
        <Box width={pillW} height={114}>
          <Row position="absolute" x={18} y={18} align="center" gap={12}>
            <Icon name={data.symbol} size={30} weight="regular" color="primary" />
            <Text size={34} weight="semibold" tabular>
              {data.temp}
            </Text>
            <Column gap={2}>
              <Text size={15} weight="semibold">
                {data.condition}
              </Text>
              <Text size={12.5} weight="medium" color="dim">
                {data.location} · H {data.high}  L {data.low}
              </Text>
            </Column>
          </Row>
          {data.hourly.length > 0 && (
            <Row position="absolute" x={18} y={82} width={pillW - 36} align="center" justify="between">
              {data.hourly.map((h) => (
                <Row key={h.hour} align="center" gap={5}>
                  <Text size={11} weight="medium" color="dim">
                    {h.hour}
                  </Text>
                  <Icon name={h.symbol} size={11.5} weight="medium" color="primary" />
                  <Text size={12} weight="medium" tabular>
                    {h.temp}
                  </Text>
                </Row>
              ))}
            </Row>
          )}
        </Box>
      }
    />
  );
}

export function TimerTab(): VNode {
  const ctx = useContext(NotchContext);
  const presets = ctx?.timerPresets.length ? ctx.timerPresets : [5, 15, 25];
  const initialMins = presets[presets.length - 1] ?? 25;
  const pillW = ctx?.pillWidth ?? 680;

  const [durationMs, setDurationMs] = useState(initialMins * 60_000);
  const [remainingMs, setRemainingMs] = useState(initialMins * 60_000);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const endRef = useRef(0);

  useInterval(() => {
    if (!running) return;
    const left = Math.max(0, endRef.current - Date.now());
    setRemainingMs(left);
    if (left <= 0) {
      setRunning(false);
      setDone(true);
    }
  }, 250);

  const toggle = () => {
    if (running) {
      setRemainingMs(Math.max(0, endRef.current - Date.now()));
      setRunning(false);
      return;
    }
    const base = done || remainingMs <= 0 ? durationMs : remainingMs;
    endRef.current = Date.now() + base;
    setRemainingMs(base);
    setDone(false);
    setRunning(true);
  };

  const reset = () => {
    setRunning(false);
    setDone(false);
    setRemainingMs(durationMs);
  };

  const selectPreset = (mins: number) => {
    const ms = mins * 60_000;
    setRunning(false);
    setDone(false);
    setDurationMs(ms);
    setRemainingMs(ms);
  };

  const secs = Math.ceil(remainingMs / 1000);
  const formatted = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  const isPaused = !running && !done && remainingMs < durationMs;
  const statusLabel = done ? "Time's up" : running ? "Running" : isPaused ? "Paused" : "Ready";
  const showIdleTime = running || isPaused;
  const accent = ctx?.theme.accentColor ?? "accent";

  return (
    <NotchTab
      id="timer"
      icon="timer"
      idleWingWidth={showIdleTime ? 59 : 36}
      peekWingWidth={154}
      peekHeight={48}
      panelHeight={88}
      idleLeft={<Icon name="timer" size={13} color={running ? accent : "primary"} />}
      idleRight={
        showIdleTime ? (
          <Text size={13} weight="semibold" tabular color={done ? accent : "primary"}>
            {formatted}
          </Text>
        ) : null
      }
      peekLeft={
        <Row align="center" gap={8}>
          <Icon name="timer" size={14} color={running ? accent : "primary"} />
          <Text size={15} weight="semibold" tabular>
            {formatted}
          </Text>
        </Row>
      }
      peekRight={
        <Row align="center" gap={6}>
          <Button icon={running ? "pause.fill" : "play.fill"} size={13} diameter={28} onClick={toggle} />
          <Button icon="arrow.counterclockwise" size={12.5} diameter={28} onClick={reset} />
        </Row>
      }
      panel={
        <Box width={pillW} height={88}>
          <Column position="absolute" x={22} y={14} gap={2}>
            <Text size={34} weight="semibold" tabular>
              {formatted}
            </Text>
            <Text size={12} weight="medium" color="dim">
              {statusLabel}
            </Text>
          </Column>

          <Row position="absolute" x={Math.round(pillW / 2 - 37)} y={41} width={74} align="center" justify="between">
            <Button icon={running ? "pause.fill" : "play.fill"} size={14} diameter={30} onClick={toggle} />
            <Button icon="arrow.counterclockwise" size={13} diameter={30} onClick={reset} />
          </Row>

          <Row position="absolute" x={pillW - 18 - (presets.length * 46 - 6)} y={44} align="center" gap={6}>
            {presets.map((mins) => (
              <Button
                key={mins}
                label={`${mins}m`}
                width={40}
                height={24}
                active={durationMs === mins * 60_000}
                onClick={() => selectPreset(mins)}
              />
            ))}
          </Row>
        </Box>
      }
    />
  );
}

const BUILTIN_TABS: Record<BuiltinMode, () => VNode> = {
  music: MusicTab,
  weather: WeatherTab,
  timer: TimerTab,
  off: OffTab,
};
const DEFAULT_MODES: BuiltinMode[] = ["music", "weather", "timer", "off"];

export function NotchIsland({
  id = "island",
  defaultMode,
  modes,
  weather,
  timerPresets = [5, 15, 25],
  spotifyEnvPath,
  theme = {},
  children,
}: NotchIslandProps): VNode {
  const screen = useScreen();
  const builtinModes = modes ?? (children ? [] : DEFAULT_MODES);

  const [tabs, setTabs] = useState<RegisteredTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>(defaultMode ?? builtinModes[0] ?? "music");
  const [lastNonOffTabId, setLastNonOffTabId] = useState<string>(
    defaultMode && defaultMode !== "off" ? defaultMode : (builtinModes.find((m) => m !== "off") ?? "music"),
  );
  const [expansion, setExpansion] = useState<IslandExpansion>("idle");
  const pinnedRef = useRef(false);
  const hoverInRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverOutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const collectedRef = useRef<RegisteredTab[]>([]);

  collectedRef.current = [];
  const registerTab = (tab: RegisteredTab) => {
    if (!collectedRef.current.some((existing) => existing.id === tab.id)) {
      collectedRef.current.push(tab);
    }
  };

  useEffect(() => {
    const next = collectedRef.current.slice();
    if (!tabListEqual(tabs, next)) {
      setTabs(next);
    }
    if (next.length > 0 && !next.some((t) => t.id === activeTabId)) {
      const fallback = defaultMode && next.some((t) => t.id === defaultMode) ? defaultMode : next[0]!.id;
      setActiveTabId(fallback);
    }
  });

  useEffect(() => {
    return () => {
      if (hoverInRef.current) clearTimeout(hoverInRef.current);
      if (hoverOutRef.current) clearTimeout(hoverOutRef.current);
    };
  }, []);

  const selectTab = useCallback(
    (nextId: string) => {
      const target = tabs.find((t) => t.id === nextId);
      setActiveTabId(nextId);
      if (!target?.isOff) setLastNonOffTabId(nextId);
    },
    [tabs],
  );

  useControl(id, ([cmd, arg]) => {
    if (!cmd || cmd === "status") {
      return `${id} mode=${activeTabId} exp=${expansion} tabs=${tabs.map((t) => t.id).join(",")}`;
    }
    if (cmd === "peek") {
      pinnedRef.current = true;
      setExpansion("peek");
      return "ok peek";
    }
    if (cmd === "panel") {
      pinnedRef.current = true;
      setExpansion("panel");
      return "ok panel";
    }
    if (cmd === "idle") {
      pinnedRef.current = false;
      setExpansion("idle");
      return "ok idle";
    }
    if ((cmd === "mode" || cmd === "tab") && arg) {
      if (tabs.some((t) => t.id === arg)) {
        selectTab(arg);
        return `ok mode=${arg}`;
      }
      return `err bad mode (available: ${tabs.map((t) => t.id).join(", ")})`;
    }
    return `err unknown command '${cmd}'`;
  });

  const activeMeta = tabs.find((t) => t.id === activeTabId);
  const isActiveOff = Boolean(activeMeta?.isOff);
  const effectiveTabId = isActiveOff ? lastNonOffTabId : activeTabId;
  const effectiveMeta = tabs.find((t) => t.id === effectiveTabId) ?? activeMeta;

  const notchWidth = Math.round(screen.notchWidth || 179);
  const notchHeight = Math.round(screen.notchHeight || 32);
  const surfaceWidth = Math.floor(Math.min(Math.max(screen.width - 16, 400), 780));
  const panelHeight = effectiveMeta?.panelHeight ?? 114;
  const surfaceHeight = Math.max(156, panelHeight + 24);

  const idleWing = effectiveMeta?.idleWingWidth ?? 36;
  const peekWing = effectiveMeta?.peekWingWidth ?? 154;
  const panelHalf = Math.max(340, Math.round(notchWidth / 2) + peekWing + 24);
  const pillWidth =
    expansion === "idle"
      ? isActiveOff
        ? Math.max(notchWidth - 8, 160)
        : notchWidth + idleWing * 2
      : expansion === "peek"
        ? Math.min(surfaceWidth - 28, notchWidth + peekWing * 2)
        : Math.min(surfaceWidth - 28, panelHalf * 2);
  const pillHeight =
    expansion === "idle"
      ? isActiveOff
        ? Math.max(notchHeight - 4, 28)
        : Math.max(notchHeight + 1, 33)
      : expansion === "peek"
        ? (effectiveMeta?.peekHeight ?? 48)
        : panelHeight;
  const pillRadius = expansion === "idle" ? (isActiveOff ? 8 : 10) : expansion === "peek" ? 15 : 22;
  const pillEar = expansion === "idle" ? (isActiveOff ? 0 : 6) : expansion === "peek" ? 8 : 10;

  const switcherWidth = tabs.length > 1 ? 4 + tabs.length * 30 : 0;
  const activeIdx = Math.max(0, tabs.findIndex((t) => t.id === activeTabId));

  const handleHoverStart = () => {
    if (hoverOutRef.current) {
      clearTimeout(hoverOutRef.current);
      hoverOutRef.current = null;
    }
    if (expansion === "idle" && !hoverInRef.current) {
      hoverInRef.current = setTimeout(() => {
        hoverInRef.current = null;
        pinnedRef.current = false;
        setExpansion("peek");
      }, 14);
    }
  };

  const handleHoverEnd = () => {
    if (hoverInRef.current) {
      clearTimeout(hoverInRef.current);
      hoverInRef.current = null;
    }
    if (expansion !== "idle" && !pinnedRef.current && !hoverOutRef.current) {
      const delay = expansion === "peek" ? 110 : 240;
      hoverOutRef.current = setTimeout(() => {
        hoverOutRef.current = null;
        setExpansion("idle");
      }, delay);
    }
  };

  const handleClick = () => {
    pinnedRef.current = false;
    setExpansion((prev) => (prev === "panel" ? "idle" : "panel"));
  };

  const ctxValue: NotchContextValue = {
    activeTabId,
    effectiveTabId,
    expansion,
    notchWidth,
    notchHeight,
    pillWidth,
    pillHeight,
    switcherWidth,
    theme,
    weather,
    timerPresets,
    spotifyEnvPath,
    registerTab,
  };

  return (
    <Surface
      id={id}
      anchor="notch"
      screen="builtin"
      width={surfaceWidth}
      height={surfaceHeight}
      level="above-menu"
      background="clear"
      radius={0}
      clickThrough="auto"
      suppressMenuBar
    >
      <Column width={surfaceWidth} height={surfaceHeight} align="center">
        <Box
          key="pill"
          width={pillWidth}
          height={pillHeight}
          background={theme.background ?? "notch"}
          borderColor={expansion === "idle" ? "clear" : (theme.rimColor ?? "rim")}
          borderWidth={expansion === "idle" ? 0 : 0.75}
          radius={pillRadius}
          earRadius={pillEar}
          clip
          spring={expansion === "idle" ? "close" : "open"}
          onHoverStart={handleHoverStart}
          onHoverEnd={handleHoverEnd}
          onClick={handleClick}
        >
          <Box width={pillWidth} height={pillHeight}>
            <NotchContext.Provider value={ctxValue}>
              {builtinModes.map((mode) => {
                const Tab = BUILTIN_TABS[mode];
                return <Tab key={mode} />;
              })}
              {children}
            </NotchContext.Provider>
            {expansion === "panel" && tabs.length > 1 && (
              <Box
                key="mode-switcher"
                position="absolute"
                x={pillWidth - 18 - switcherWidth}
                y={14}
                width={switcherWidth}
                height={24}
                background="#ffffff17"
                radius={12}
                enter="fade"
              >
                <Box
                  key="switcher-indicator"
                  position="absolute"
                  x={2 + activeIdx * 30}
                  y={2}
                  width={30}
                  height={20}
                  radius={10}
                  background="primary"
                  spring="snappy"
                />
                <Row position="absolute" x={2} y={0} width={tabs.length * 30} height={24} align="center">
                  {tabs.map((tab) => {
                    const isSelected = tab.id === activeTabId;
                    return (
                      <Stack
                        key={tab.id}
                        width={30}
                        height={24}
                        radius={10}
                        hover={isSelected ? undefined : { background: "#ffffff24" }}
                        press={{ scale: 0.92 }}
                        spring="crisp"
                        onClick={() => selectTab(tab.id)}
                      >
                        <Icon
                          name={tab.icon}
                          size={11.5}
                          weight="semibold"
                          color={isSelected ? "ink" : "dim"}
                        />
                      </Stack>
                    );
                  })}
                </Row>
              </Box>
            )}
          </Box>
        </Box>
      </Column>
    </Surface>
  );
}
