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
import type { SpringPreset } from "../protocol";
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

interface IslandGeometry {
  surfaceWidth: number;
  surfaceHeight: number;
  cx: number;
  notchWidth: number;
  notchHeight: number;
  idleW: number;
  idleH: number;
  peekW: number;
  peekH: number;
  panelW: number;
  panelH: number;
  li: number;
  ri: number;
  pl: number;
  pr: number;
  cl: number;
  cr: number;
  switcherWidth: number;
}

interface NotchContextValue {
  activeTabId: string;
  effectiveTabId: string;
  isOffIdle: boolean;
  expansion: IslandExpansion;
  motionSpring: SpringPreset;
  geo: IslandGeometry;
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

  if (ctx.isOffIdle && ctx.activeTabId === id) return null;
  if (ctx.effectiveTabId !== id) return null;

  const { geo } = ctx;
  if (ctx.expansion === "idle") {
    const leftSlot = idleLeft ?? (idle ? <Icon name={icon} size={13} color={ctx.theme.accentColor ?? "primary"} /> : null);
    const rightSlot = idleRight ?? idle;
    if (!leftSlot && !rightSlot) return null;
    const wing = Math.max(16, idleWingWidth - 6);
    return (
      <Row position="absolute" x={geo.li} y={0} width={geo.idleW} height={geo.idleH} align="center" paddingX={6}>
        <Row width={wing} height={geo.idleH} align="center" justify="center">
          {leftSlot}
        </Row>
        <Spacer width={geo.notchWidth} />
        <Row width={wing} height={geo.idleH} align="center" justify="center">
          {rightSlot}
        </Row>
      </Row>
    );
  }

  if (ctx.expansion === "peek") {
    return (
      <Row
        key={`${id}-peek`}
        position="absolute"
        x={geo.pl}
        y={0}
        width={geo.pr - geo.pl}
        height={geo.peekH}
        align="center"
        justify="center"
        gap={10}
        enter="fade"
      >
        {peek ?? idle}
      </Row>
    );
  }

  return (
    <Box
      key={`${id}-panel`}
      position="absolute"
      x={geo.cl}
      y={14}
      width={geo.cr - geo.cl}
      height={Math.max(40, geo.panelH - 26)}
      enter="fade"
    >
      {panel ?? peek ?? idle}
    </Box>
  );
}

export function OffTab(): VNode | null {
  const ctx = useContext(NotchContext);
  if (!ctx) return null;
  ctx.registerTab({
    id: "off",
    icon: "eye.slash.fill",
    isOff: true,
    idleWingWidth: 0,
    peekWingWidth: 154,
    peekHeight: 48,
    panelHeight: 88,
  });
  return null;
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

export function MusicTab(): VNode | null {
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

  if (!ctx) return null;
  ctx.registerTab({
    id: "music",
    icon: "music.note",
    isOff: false,
    idleWingWidth: 36,
    peekWingWidth: 164,
    peekHeight: 52,
    panelHeight: track ? 114 : 88,
  });

  if (ctx.effectiveTabId !== "music") return null;

  const { geo, expansion, motionSpring, isOffIdle } = ctx;
  const accent = ctx.theme.accentColor ?? "accent";
  const show = !isOffIdle;

  const sendAction = (method: string, path: string, optimistic?: (prev: TrackInfo) => TrackInfo) => {
    if (optimistic) {
      setTrack((prev) => (prev ? optimistic(prev) : prev));
    }
    void apiCall(method, path).then(() => {
      setTimeout(() => void poll(), 300);
    });
  };

  if (!track) {
    const boxSize = expansion === "panel" ? 56 : expansion === "peek" ? 28 : 24;
    const boxX = expansion === "panel" ? geo.cl : expansion === "peek" ? geo.pl : geo.li + 6;
    const boxY = expansion === "panel" ? 16 : expansion === "peek" ? 10 : 4.5;
    const boxR = expansion === "panel" ? 12 : expansion === "peek" ? 7 : 6;
    const textX = expansion === "panel" ? geo.cl + 70 : expansion === "peek" ? geo.pl + 38 : geo.li + 32;
    const textY = expansion === "panel" ? 26 : 10;

    return (
      <Box key="music-empty" position="absolute" x={0} y={0} width={geo.surfaceWidth} height={geo.surfaceHeight}>
        <Box
          key="m-none-box"
          position="absolute"
          x={boxX}
          y={boxY}
          width={boxSize}
          height={boxSize}
          radius={boxR}
          background={expansion === "idle" ? "clear" : "surface"}
          align="center"
          justify="center"
          opacity={show ? 1 : 0}
          spring={motionSpring}
        >
          <Icon
            key="m-none-glyph"
            name="music.note"
            size={22}
            weight="semibold"
            color="dim"
            scale={expansion === "panel" ? 1 : expansion === "peek" ? 0.62 : 0.58}
            spring={motionSpring}
          />
        </Box>
        <Column
          key="m-none-text"
          position="absolute"
          x={textX}
          y={textY}
          gap={2}
          opacity={show && expansion !== "idle" ? 1 : 0}
          spring={motionSpring}
        >
          <Text size={expansion === "panel" ? 15 : 12} weight="semibold" color="dim">
            Nothing playing
          </Text>
          <Text size={expansion === "panel" ? 12.5 : 10.5} weight="medium" color="faint">
            Spotify
          </Text>
        </Column>
      </Box>
    );
  }

  const elapsedMs = Math.min(
    track.durationMs,
    track.isPlaying ? track.progressMs + Math.max(0, nowMs - track.fetchedAt) : track.progressMs,
  );
  const progress = track.durationMs > 0 ? elapsedMs / track.durationMs : 0;

  const artSize = expansion === "panel" ? 56 : expansion === "peek" ? 28 : 24;
  const artX = expansion === "panel" ? geo.cl : expansion === "peek" ? geo.pl : geo.li + 6;
  const artY = expansion === "panel" ? 14 : expansion === "peek" ? 8 : 4.5;
  const artR = expansion === "panel" ? 12 : expansion === "peek" ? 7 : 6;

  const eqX = expansion === "panel" ? geo.cr - geo.switcherWidth - 30 : expansion === "peek" ? geo.pr - 18 : geo.ri - 26;
  const eqY = expansion === "panel" ? 19 : expansion === "peek" ? 15 : 9.5;

  const notchLeft = geo.cx - geo.notchWidth / 2;
  const peekMetaW = Math.max(80, Math.floor(notchLeft - (geo.pl + 36) - 8));
  const panelMetaW = Math.max(120, Math.floor(notchLeft - (geo.cl + 70) - 10));
  const metaX = expansion === "panel" ? geo.cl + 70 : expansion === "peek" ? geo.pl + 36 : geo.li + 32;
  const metaY = expansion === "panel" ? 21 : 7;
  const metaW = expansion === "panel" ? panelMetaW : peekMetaW;

  const ctlW = expansion === "panel" ? 112 : 90;
  const ctlX = expansion === "panel" ? Math.round(geo.cx - 56) : expansion === "peek" ? geo.pr - 118 : Math.round(geo.cx + geo.notchWidth / 2 + 12);
  const ctlY = expansion === "panel" ? 42 : 8;

  const trackX = expansion === "panel" ? geo.cl : expansion === "peek" ? geo.pl : geo.li + 8;
  const trackY = expansion === "panel" ? 84 : expansion === "peek" ? 42 : 28;
  const trackW = expansion === "panel" ? geo.cr - geo.cl : expansion === "peek" ? geo.pr - geo.pl : Math.max(40, geo.idleW - 16);

  return (
    <Box key="music-stage" position="absolute" x={0} y={0} width={geo.surfaceWidth} height={geo.surfaceHeight}>
      {track.artUrl ? (
        <Image
          key="m-art"
          position="absolute"
          x={artX}
          y={artY}
          width={artSize}
          height={artSize}
          radius={artR}
          src={track.artUrl}
          opacity={show ? 1 : 0}
          clip
          spring={motionSpring}
        />
      ) : (
        <Box
          key="m-art-fallback"
          position="absolute"
          x={artX}
          y={artY}
          width={artSize}
          height={artSize}
          radius={artR}
          background="surface"
          align="center"
          justify="center"
          opacity={show ? 1 : 0}
          spring={motionSpring}
        >
          <Icon name="music.note" size={14} color="dim" />
        </Box>
      )}

      <Equalizer
        key="m-eq"
        position="absolute"
        x={eqX}
        y={eqY}
        width={18}
        height={14}
        playing={track.isPlaying}
        color={accent}
        opacity={show ? 1 : 0}
        spring={motionSpring}
      />

      <Column
        key="m-meta"
        position="absolute"
        x={metaX}
        y={metaY}
        width={metaW}
        gap={expansion === "panel" ? 3 : 1}
        opacity={show && expansion !== "idle" ? 1 : 0}
        spring={motionSpring}
      >
        <Marquee size={expansion === "panel" ? 15 : 12} weight="semibold" color="primary">
          {track.title}
        </Marquee>
        <Marquee size={expansion === "panel" ? 12.5 : 10.5} weight="medium" color="dim">
          {track.artist || "Spotify"}
        </Marquee>
      </Column>

      <Row
        key="m-ctl"
        position="absolute"
        x={ctlX}
        y={ctlY}
        width={ctlW}
        align="center"
        justify="between"
        opacity={show && expansion !== "idle" ? 1 : 0}
        spring={motionSpring}
      >
        <Button
          icon="backward.fill"
          size={expansion === "panel" ? 13.5 : 12}
          diameter={expansion === "panel" ? 32 : 28}
          onClick={() => sendAction("POST", "/me/player/previous")}
        />
        <Button
          icon={track.isPlaying ? "pause.fill" : "play.fill"}
          size={expansion === "panel" ? 15 : 13.5}
          diameter={expansion === "panel" ? 32 : 28}
          onClick={() =>
            sendAction("PUT", track.isPlaying ? "/me/player/pause" : "/me/player/play", (p) => ({
              ...p,
              isPlaying: !p.isPlaying,
              progressMs: elapsedMs,
              fetchedAt: Date.now(),
            }))
          }
        />
        <Button
          icon="forward.fill"
          size={expansion === "panel" ? 13.5 : 12}
          diameter={expansion === "panel" ? 32 : 28}
          onClick={() => sendAction("POST", "/me/player/next")}
        />
      </Row>

      {track.supportsVolume && track.volume >= 0 && (
        <Row
          key="m-vol"
          position="absolute"
          x={geo.cr - 148}
          y={50}
          width={148}
          align="center"
          gap={6}
          opacity={show && expansion === "panel" ? 1 : 0}
          spring="snappy"
        >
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

      <Row
        key="m-track"
        position="absolute"
        x={trackX}
        y={trackY}
        width={trackW}
        height={expansion === "panel" ? 16 : 6}
        align="center"
        gap={expansion === "panel" ? 8 : 0}
        opacity={show && expansion !== "idle" ? 1 : 0}
        spring={motionSpring}
      >
        {expansion === "panel" && (
          <Text size={10.5} color="dim" tabular>
            {formatDuration(elapsedMs)}
          </Text>
        )}
        <Slider
          flex={1}
          height={expansion === "panel" ? 16 : 6}
          baseHeight={expansion === "panel" ? 4 : 3}
          hoverHeight={expansion === "panel" ? 6 : 3}
          knobSize={10}
          showKnobOnHover={expansion === "panel"}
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
        {expansion === "panel" && (
          <Text size={10.5} color="dim" tabular>
            -{formatDuration(Math.max(0, track.durationMs - elapsedMs))}
          </Text>
        )}
      </Row>
    </Box>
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

export function WeatherTab(): VNode | null {
  const ctx = useContext(NotchContext);
  const location = ctx?.weather?.location ?? "San Francisco";
  const latitude = ctx?.weather?.latitude ?? 37.7749;
  const longitude = ctx?.weather?.longitude ?? -122.4194;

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

  if (!ctx) return null;
  ctx.registerTab({
    id: "weather",
    icon: "cloud.sun.fill",
    isOff: false,
    idleWingWidth: 42,
    peekWingWidth: 154,
    peekHeight: 48,
    panelHeight: 114,
  });

  if (ctx.effectiveTabId !== "weather") return null;

  const { geo, expansion, motionSpring, isOffIdle } = ctx;
  const show = !isOffIdle;

  const iconCX = expansion === "panel" ? geo.cl + 22 : expansion === "peek" ? geo.pl + 14 : geo.li + 20;
  const iconCY = expansion === "panel" ? 39 : expansion === "peek" ? 23 : 16.5;
  const iconScale = expansion === "panel" ? 1 : expansion === "peek" ? 0.52 : 0.47;

  const tempBoxW = 72;
  const tempBoxH = 42;
  const tempCX = expansion === "panel" ? geo.cl + 54 + tempBoxW / 2 : expansion === "peek" ? geo.pr - 22 : geo.ri - 22;
  const tempCY = expansion === "panel" ? 39 : expansion === "peek" ? 23 : 16.5;
  const tempScale = expansion === "panel" ? 1 : expansion === "peek" ? 0.43 : 0.39;

  const detailX = expansion === "panel" ? geo.cl + 132 : expansion === "peek" ? geo.pl + 34 : geo.li + 34;
  const detailY = expansion === "panel" ? 21 : 9;

  return (
    <Box key="weather-stage" position="absolute" x={0} y={0} width={geo.surfaceWidth} height={geo.surfaceHeight}>
      <Box
        key="w-icon"
        position="absolute"
        x={Math.round(iconCX - 18)}
        y={Math.round(iconCY - 18)}
        width={36}
        height={36}
        align="center"
        justify="center"
        scale={iconScale}
        opacity={show ? 1 : 0}
        spring={motionSpring}
      >
        <Icon name={data.symbol} size={30} weight="regular" color="primary" />
      </Box>

      <Box
        key="w-temp"
        position="absolute"
        x={Math.round(tempCX - tempBoxW / 2)}
        y={Math.round(tempCY - tempBoxH / 2)}
        width={tempBoxW}
        height={tempBoxH}
        align="center"
        justify="center"
        scale={tempScale}
        opacity={show ? 1 : 0}
        spring={motionSpring}
      >
        <Text size={34} weight="semibold" textAlign="center" tabular>
          {data.temp}
        </Text>
      </Box>

      <Column
        key="w-detail"
        position="absolute"
        x={detailX}
        y={detailY}
        gap={expansion === "panel" ? 2 : 1}
        opacity={show && expansion !== "idle" ? 1 : 0}
        spring={motionSpring}
      >
        <Text size={expansion === "panel" ? 15 : 12} weight="semibold">
          {data.condition}
        </Text>
        <Text size={expansion === "panel" ? 12.5 : 10.5} weight="medium" color="dim">
          {data.location} · H {data.high}  L {data.low}
        </Text>
      </Column>

      {data.hourly.length > 0 && (
        <Row
          key="w-hourly"
          position="absolute"
          x={geo.cl}
          y={82}
          width={geo.cr - geo.cl}
          align="center"
          justify="between"
          opacity={show && expansion === "panel" ? 1 : 0}
          spring="snappy"
        >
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
  );
}

export function TimerTab(): VNode | null {
  const ctx = useContext(NotchContext);
  const presets = ctx?.timerPresets.length ? ctx.timerPresets : [5, 15, 25];
  const initialMins = presets[presets.length - 1] ?? 25;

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

  const secs = Math.ceil(remainingMs / 1000);
  const formatted = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  const isPaused = !running && !done && remainingMs < durationMs;
  const statusLabel = done ? "Time's up" : running ? "Running" : isPaused ? "Paused" : "Ready";
  const showIdleTime = running || isPaused;

  if (!ctx) return null;
  ctx.registerTab({
    id: "timer",
    icon: "timer",
    isOff: false,
    idleWingWidth: showIdleTime ? 59 : 36,
    peekWingWidth: 154,
    peekHeight: 48,
    panelHeight: 88,
  });

  if (ctx.effectiveTabId !== "timer") return null;

  const { geo, expansion, motionSpring, isOffIdle } = ctx;
  const show = !isOffIdle;
  const accent = ctx.theme.accentColor ?? "accent";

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

  const iconX = expansion === "panel" ? geo.cl : expansion === "peek" ? geo.pl + 2 : geo.li + 8;
  const iconY = expansion === "panel" ? 22 : expansion === "peek" ? 13 : 5.5;

  const timeBoxW = 104;
  const timeBoxH = 42;
  const timeCX = expansion === "panel" ? geo.cl + 4 + timeBoxW / 2 : expansion === "peek" ? geo.pl + 56 : geo.ri - 30;
  const timeCY = expansion === "panel" ? 35 : expansion === "peek" ? 23 : 16.5;
  const timeScale = expansion === "panel" ? 1 : expansion === "peek" ? 0.44 : 0.39;

  const btnX = expansion === "panel" ? Math.round(geo.cx - 37) : geo.pr - 66;
  const btnY = expansion === "panel" ? 41 : 10;

  return (
    <Box key="timer-stage" position="absolute" x={0} y={0} width={geo.surfaceWidth} height={geo.surfaceHeight}>
      <Box
        key="t-icon"
        position="absolute"
        x={iconX}
        y={iconY}
        width={22}
        height={22}
        align="center"
        justify="center"
        opacity={show && expansion !== "panel" ? 1 : 0}
        spring={motionSpring}
      >
        <Icon name="timer" size={14} weight="semibold" color={running ? accent : "primary"} />
      </Box>

      <Box
        key="t-time"
        position="absolute"
        x={Math.round(timeCX - timeBoxW / 2)}
        y={Math.round(timeCY - timeBoxH / 2)}
        width={timeBoxW}
        height={timeBoxH}
        align="center"
        justify="center"
        scale={timeScale}
        opacity={show && (expansion !== "idle" || showIdleTime) ? 1 : 0}
        spring={motionSpring}
      >
        <Text size={34} weight="semibold" textAlign="center" tabular color={done ? accent : "primary"}>
          {formatted}
        </Text>
      </Box>

      <Box
        key="t-status"
        position="absolute"
        x={geo.cl + 6}
        y={58}
        opacity={show && expansion === "panel" ? 1 : 0}
        spring="snappy"
      >
        <Text size={12} weight="medium" color="dim">
          {statusLabel}
        </Text>
      </Box>

      <Row
        key="t-btns"
        position="absolute"
        x={btnX}
        y={btnY}
        width={74}
        align="center"
        justify="between"
        opacity={show && expansion !== "idle" ? 1 : 0}
        spring={motionSpring}
      >
        <Button icon={running ? "pause.fill" : "play.fill"} size={14} diameter={30} onClick={toggle} />
        <Button icon="arrow.counterclockwise" size={13} diameter={30} onClick={reset} />
      </Row>

      <Row
        key="t-presets"
        position="absolute"
        x={geo.cr - (presets.length * 46 - 6)}
        y={44}
        align="center"
        gap={6}
        opacity={show && expansion === "panel" ? 1 : 0}
        spring="snappy"
      >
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
  );
}

const BUILTIN_TABS: Record<BuiltinMode, () => VNode | null> = {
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
  const prevSizeRef = useRef({ w: 0, h: 0 });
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
  const isOffIdle = isActiveOff && expansion === "idle";
  const effectiveTabId = isActiveOff ? lastNonOffTabId : activeTabId;
  const effectiveMeta = tabs.find((t) => t.id === effectiveTabId) ?? activeMeta;

  const notchWidth = Math.round(screen.notchWidth || 179);
  const notchHeight = Math.round(screen.notchHeight || 32);
  const surfaceWidth = Math.floor(Math.min(Math.max(screen.width - 16, 400), 780));
  const cx = surfaceWidth / 2;

  const idleWing = effectiveMeta?.idleWingWidth ?? 36;
  const peekWing = effectiveMeta?.peekWingWidth ?? 154;
  const idleW = isOffIdle ? Math.max(notchWidth - 8, 160) : notchWidth + idleWing * 2;
  const idleH = isOffIdle ? Math.max(notchHeight - 4, 28) : Math.max(notchHeight + 1, 33);
  const peekW = Math.min(surfaceWidth - 28, notchWidth + peekWing * 2);
  const peekH = effectiveMeta?.peekHeight ?? 48;
  const panelHalf = Math.max(340, Math.round(notchWidth / 2) + peekWing + 24);
  const panelW = Math.min(surfaceWidth - 28, panelHalf * 2);
  const panelH = effectiveMeta?.panelHeight ?? 114;
  const surfaceHeight = Math.max(156, panelH + 24);

  const pillWidth = expansion === "idle" ? idleW : expansion === "peek" ? peekW : panelW;
  const pillHeight = expansion === "idle" ? idleH : expansion === "peek" ? peekH : panelH;
  const pillRadius = expansion === "idle" ? (isOffIdle ? 8 : 10) : expansion === "peek" ? 15 : 22;
  const pillEar = expansion === "idle" ? (isOffIdle ? 0 : 6) : expansion === "peek" ? 8 : 10;

  const growing = pillWidth > prevSizeRef.current.w + 1 || pillHeight > prevSizeRef.current.h + 1;
  prevSizeRef.current = { w: pillWidth, h: pillHeight };
  const motionSpring: SpringPreset = growing ? "open" : "close";

  const switcherWidth = tabs.length > 1 ? 4 + tabs.length * 30 : 0;
  const activeIdx = Math.max(0, tabs.findIndex((t) => t.id === activeTabId));

  const geo: IslandGeometry = {
    surfaceWidth,
    surfaceHeight,
    cx,
    notchWidth,
    notchHeight,
    idleW,
    idleH,
    peekW,
    peekH,
    panelW,
    panelH,
    li: Math.round(cx - idleW / 2),
    ri: Math.round(cx + idleW / 2),
    pl: Math.round(cx - peekW / 2) + 10,
    pr: Math.round(cx + peekW / 2) - 10,
    cl: Math.round(cx - panelW / 2) + 18,
    cr: Math.round(cx + panelW / 2) - 18,
    switcherWidth,
  };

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
    isOffIdle,
    expansion,
    motionSpring,
    geo,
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
          align="center"
          background={theme.background ?? "notch"}
          borderColor={expansion === "idle" ? "clear" : (theme.rimColor ?? "rim")}
          borderWidth={0.75}
          radius={pillRadius}
          earRadius={pillEar}
          shadow={expansion !== "idle"}
          shadowOpacity={expansion === "idle" ? 0 : expansion === "peek" ? 0.28 : 0.45}
          shadowRadius={16}
          shadowOffsetY={6}
          clip
          spring={motionSpring}
          onHoverStart={handleHoverStart}
          onHoverEnd={handleHoverEnd}
          onClick={handleClick}
        >
          <Box
            key="stage"
            position="absolute"
            x={Math.round((pillWidth - surfaceWidth) / 2)}
            y={0}
            width={surfaceWidth}
            height={surfaceHeight}
          >
            <NotchContext.Provider value={ctxValue}>
              {builtinModes.map((mode) => {
                const Tab = BUILTIN_TABS[mode];
                return <Tab key={mode} />;
              })}
              {children}
            </NotchContext.Provider>
            {tabs.length > 1 && (
              <Box
                key="mode-switcher"
                position="absolute"
                x={geo.cr - switcherWidth}
                y={14}
                width={switcherWidth}
                height={24}
                background="#ffffff17"
                radius={12}
                opacity={expansion === "panel" ? 1 : 0}
                spring="snappy"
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
