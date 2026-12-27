/** @jsxImportSource quickzsh */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import {
  Box,
  Button,
  Column,
  createContext,
  Equalizer,
  Icon,
  Image,
  Marquee,
  Row,
  Segmented,
  Slider,
  Spacer,
  Surface,
  Text,
  useAudio,
  useCallback,
  useContext,
  useControl,
  useEffect,
  useInterval,
  useMedia,
  useRef,
  useScreen,
  useState,
  type Child,
  type MediaPaths,
  type MediaTrack,
  type SpringPreset,
  type VNode,
} from "quickzsh";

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

export interface MusicTabProps {
  media?: boolean;
  mediaPaths?: MediaPaths;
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
  mediaControl: { current: ((command?: string) => string) | null };
  registerTab: (tab: RegisteredTab) => void;
  unregisterTab: (id: string) => void;
}

const NotchContext = createContext<NotchContextValue | null>(null);

function useRegisterTab(ctx: NotchContextValue | null, tab: RegisteredTab) {
  const registerTab = ctx?.registerTab;
  const unregisterTab = ctx?.unregisterTab;
  useEffect(() => {
    registerTab?.(tab);
  }, [
    registerTab,
    tab.id,
    tab.icon,
    tab.isOff,
    tab.idleWingWidth,
    tab.peekWingWidth,
    tab.peekHeight,
    tab.panelHeight,
  ]);
  useEffect(() => {
    if (!unregisterTab) return;
    return () => unregisterTab(tab.id);
  }, [unregisterTab, tab.id]);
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
  useRegisterTab(ctx, {
    id,
    icon,
    isOff,
    idleWingWidth,
    peekWingWidth,
    peekHeight,
    panelHeight,
  });
  if (!ctx) return null;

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
  useRegisterTab(ctx, {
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

interface SpotifyTrack extends MediaTrack {
  volume: number;
  supportsVolume: boolean;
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

function scaledTopLeft(left: number, top: number, width: number, height: number, scale: number): { x: number; y: number } {
  return {
    x: left - width * (1 - scale) * 0.5,
    y: top - height * (1 - scale) * 0.5,
  };
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const min = Math.floor(totalSec / 60) % 60;
  const sec = String(totalSec % 60).padStart(2, "0");
  if (hours > 0) return `${hours}:${String(min).padStart(2, "0")}:${sec}`;
  return `${min}:${sec}`;
}

function VolumeSlider({
  x,
  volume,
  visible,
  spring,
  onCommit,
}: {
  x: number;
  volume: number;
  visible: boolean;
  spring?: SpringPreset;
  onCommit: (percent: number) => void;
}) {
  return (
    <Row
      key="m-vol"
      position="absolute"
      x={x}
      y={50}
      width={148}
      align="center"
      gap={6}
      opacity={visible ? 1 : 0}
      spring={spring}
    >
      <Icon name="speaker.fill" size={11} color="dim" />
      <Slider
        flex={1}
        height={16}
        baseHeight={5}
        hoverHeight={7}
        knobSize={11}
        value={Math.max(0, volume) / 100}
        fillColor="primary"
        onCommit={(fraction) => onCommit(Math.round(fraction * 100))}
      />
      <Icon name="speaker.wave.3.fill" size={11} color="dim" />
    </Row>
  );
}

function SystemVolumeSlider(props: { x: number; visible: boolean; spring?: SpringPreset }) {
  const { volume } = useAudio();
  return (
    <VolumeSlider
      {...props}
      volume={volume}
      onCommit={(percent) => Bun.spawn(["osascript", "-e", `set volume output volume ${percent}`])}
    />
  );
}

export function MusicTab({ media: mediaEnabled = true, mediaPaths }: MusicTabProps = {}): VNode | null {
  const ctx = useContext(NotchContext);
  const media = useMedia({ enabled: mediaEnabled, paths: mediaPaths });
  const [source, setSource] = useState<"spotify" | "media">("spotify");
  const [settingUp, setSettingUp] = useState(false);
  const envPath = resolveSpotifyEnvPath(ctx?.spotifyEnvPath);
  const tokenCachePath = join(tmpdir(), `quickzsh-spotify-${process.getuid?.() ?? 0}.token`);
  const tokenRef = useRef<{ token: string; expiry: number }>({ token: "", expiry: 0 });
  const [spotifyTrack, setSpotifyTrack] = useState<SpotifyTrack | null>(null);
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
      setSpotifyTrack(null);
      return;
    }
    if (!res.ok) return;
    try {
      const json = (await res.json()) as SpotifyPlayerResponse;
      if (!aliveRef.current) return;
      const item = json.item;
      if (!item?.name) {
        setSpotifyTrack(null);
        return;
      }
      const images = item.album?.images ?? [];
      const artUrl = images[1]?.url ?? images[0]?.url ?? "";
      const artist = item.artists?.[0]?.name ?? "";
      const nextTrack: SpotifyTrack = {
        title: item.name,
        artist,
        isPlaying: Boolean(json.is_playing),
        progressMs: json.progress_ms ?? 0,
        durationMs: item.duration_ms ?? 0,
        artUrl,
        app: "Spotify",
        playbackRate: 1,
        volume: typeof json.device?.volume_percent === "number" ? json.device.volume_percent : -1,
        supportsVolume: json.device?.supports_volume !== false,
        fetchedAt: Date.now(),
      };
      setSpotifyTrack((prev) => {
        if (
          prev &&
          !nextTrack.isPlaying &&
          !prev.isPlaying &&
          prev.title === nextTrack.title &&
          prev.artist === nextTrack.artist &&
          prev.progressMs === nextTrack.progressMs &&
          prev.durationMs === nextTrack.durationMs &&
          prev.artUrl === nextTrack.artUrl &&
          prev.volume === nextTrack.volume &&
          prev.supportsVolume === nextTrack.supportsVolume
        ) {
          return prev;
        }
        return nextTrack;
      });
    } catch {}
  }, [apiCall]);

  useEffect(() => {
    void poll();
  }, [poll]);

  useInterval(() => {
    void poll();
  }, 5000);

  const mediaTrack = media.track?.app === "Spotify" && spotifyTrack ? null : media.track;
  const showsMedia = mediaTrack !== null && (source === "media" || !spotifyTrack);
  const track = showsMedia ? mediaTrack : spotifyTrack;
  const spotifyPlaying = spotifyTrack?.isPlaying ?? false;
  const mediaPlaying = mediaTrack?.isPlaying ?? false;

  useEffect(() => {
    if (spotifyPlaying) setSource("spotify");
    else if (mediaPlaying) setSource("media");
  }, [spotifyPlaying]);

  useEffect(() => {
    if (mediaPlaying) setSource("media");
    else if (spotifyPlaying) setSource("spotify");
  }, [mediaPlaying]);

  useEffect(() => {
    if (ctx?.expansion !== "panel") setSettingUp(false);
  }, [ctx?.expansion]);

  useEffect(() => {
    if (!ctx) return;
    ctx.mediaControl.current = (command) => {
      if (media.status === "unavailable") return "err media controls are not available here";
      if (command === "on") media.turnOn();
      else if (command === "off") media.turnOff();
      else if (command) return "err usage: media [on|off]";
      else return `media ${media.status}`;
      return `ok media ${command}`;
    };
    return () => {
      ctx.mediaControl.current = null;
    };
  }, [media.status]);

  const showsProgress =
    track?.isPlaying && ctx && ctx.expansion !== "idle" && ctx.effectiveTabId === "music" && !ctx.isOffIdle;
  useInterval(() => setNowMs(Date.now()), showsProgress ? 1000 : null);

  useRegisterTab(ctx, {
    id: "music",
    icon: "music.note",
    isOff: false,
    idleWingWidth: 36,
    peekWingWidth: 164,
    peekHeight: 52,
    panelHeight: settingUp ? 172 : track ? 114 : 88,
  });
  if (!ctx) return null;

  const { geo, expansion, motionSpring, isOffIdle } = ctx;
  const isTabActive = ctx.effectiveTabId === "music" && !isOffIdle;
  const itemSpring: SpringPreset | undefined = isTabActive ? motionSpring : undefined;
  const accent = ctx.theme.accentColor ?? "accent";

  const sendAction = (method: string, path: string, optimistic?: (prev: SpotifyTrack) => SpotifyTrack) => {
    if (optimistic) {
      setSpotifyTrack((prev) => (prev ? optimistic(prev) : prev));
    }
    void apiCall(method, path).then(() => {
      setTimeout(() => void poll(), 300);
    });
  };

  if (settingUp) {
    const finish = (choose: () => void) => {
      choose();
      setSettingUp(false);
    };
    return (
      <Box
        key="music-setup"
        position="absolute"
        x={0}
        y={0}
        width={geo.surfaceWidth}
        height={geo.surfaceHeight}
        opacity={isTabActive && expansion === "panel" ? 1 : 0}
        spring="snappy"
      >
        <Box
          position="absolute"
          x={geo.cl}
          y={16}
          width={56}
          height={56}
          radius={12}
          background="surface"
          align="center"
          justify="center"
        >
          <Icon name="play.rectangle.fill" size={22} color="dim" />
        </Box>
        <Text position="absolute" x={geo.cl + 70} y={14} width={160} height={20} size={15} weight="semibold">
          Media from any app
        </Text>
        <Column position="absolute" x={geo.cl + 70} y={52} width={570} gap={4}>
          <Text size={12.5} color="dim">
            See and control what’s playing in YouTube, Apple Music, podcasts and other apps.
          </Text>
          <Text size={12.5} color="dim">
            It uses a small helper from the free media-control project, already inside QuickZsh.
          </Text>
          <Text size={12.5} color="dim">
            It reads the title, artist and artwork on your Mac. Nothing to install or sign in to.
          </Text>
        </Column>
        <Row position="absolute" x={geo.cl + 70} y={130} gap={8}>
          <Button label="Turn on" width={84} height={26} active onClick={() => finish(media.turnOn)} />
          <Button label="Not now" width={84} height={26} onClick={() => finish(media.turnOff)} />
        </Row>
      </Box>
    );
  }

  if (!track) {
    const offer = {
      ask: { text: "Add YouTube and other apps", label: "Set up", onClick: () => setSettingUp(true) },
      failed: { text: "Media from other apps stopped working", label: "Retry", onClick: media.turnOn },
      on: null,
      off: null,
      unavailable: null,
    }[media.status];
    const boxSize = expansion === "panel" ? 56 : expansion === "peek" ? 28 : 24;
    const boxX = expansion === "panel" ? geo.cl : expansion === "peek" ? geo.pl : geo.li + 6;
    const boxY = expansion === "panel" ? 16 : expansion === "peek" ? 10 : 4.5;
    const boxR = expansion === "panel" ? 12 : expansion === "peek" ? 7 : 6;
    const glyphScale = expansion === "panel" ? 1 : expansion === "peek" ? 0.62 : 0.58;
    const textScale = expansion === "panel" ? 1 : expansion === "peek" ? 0.8 : 0.72;
    const textPos = scaledTopLeft(
      expansion === "panel" ? geo.cl + 70 : expansion === "peek" ? geo.pl + 38 : geo.li + 32,
      expansion === "panel" ? 26 : 10,
      180,
      38,
      textScale,
    );

    return (
      <Box
        key="music-empty"
        position="absolute"
        x={0}
        y={0}
        width={geo.surfaceWidth}
        height={geo.surfaceHeight}
        opacity={isTabActive ? 1 : 0}
        spring="snappy"
      >
        <Box
          key="m-none-box"
          position="absolute"
          x={boxX}
          y={boxY}
          width={boxSize}
          height={boxSize}
          radius={boxR}
          background="surface"
          opacity={expansion !== "idle" ? 1 : 0}
          spring={itemSpring}
        />
        <Box
          key="m-none-glyph"
          position="absolute"
          x={boxX + boxSize * 0.5 - 14}
          y={boxY + boxSize * 0.5 - 14}
          width={28}
          height={28}
          align="center"
          justify="center"
          scale={glyphScale}
          spring={itemSpring}
        >
          <Icon name="music.note" size={22} weight="semibold" color="dim" />
        </Box>
        <Column
          key="m-none-text"
          position="absolute"
          x={textPos.x}
          y={textPos.y}
          width={180}
          height={38}
          gap={2}
          scale={textScale}
          opacity={expansion !== "idle" ? 1 : 0}
          spring={itemSpring}
        >
          <Text size={15} weight="semibold" color="dim">
            Nothing playing
          </Text>
          <Text size={12.5} weight="medium" color="faint">
            {media.status === "on" ? "Any app" : "Spotify"}
          </Text>
        </Column>
        {offer && expansion === "panel" && (
          <Row position="absolute" x={geo.cr - 340} y={48} width={340} height={26} align="center" justify="end" gap={10}>
            <Text size={12} color="dim">
              {offer.text}
            </Text>
            <Button label={offer.label} width={64} height={26} onClick={offer.onClick} />
          </Row>
        )}
      </Box>
    );
  }

  const currentNow = Math.max(nowMs, Date.now());
  const isLive = track.durationMs === 0;
  const playedMs = track.isPlaying
    ? track.progressMs + Math.max(0, currentNow - track.fetchedAt) * track.playbackRate
    : track.progressMs;
  const elapsedMs = isLive ? playedMs : Math.min(track.durationMs, playedMs);
  let remaining = `-${formatDuration(track.durationMs - elapsedMs)}`;
  if (isLive) remaining = track.isPlaying ? "LIVE" : "";
  const progress = track.durationMs > 0 ? elapsedMs / track.durationMs : 0;

  const artSize = expansion === "panel" ? 56 : expansion === "peek" ? 28 : 24;
  const artX = expansion === "panel" ? geo.cl : expansion === "peek" ? geo.pl : geo.li + 6;
  const artY = expansion === "panel" ? 14 : expansion === "peek" ? 8 : 4.5;
  const artR = expansion === "panel" ? 12 : expansion === "peek" ? 7 : 6;

  const eqX = expansion === "panel" ? geo.cr - geo.switcherWidth - 30 : expansion === "peek" ? geo.pr - 20 : geo.ri - 24;
  const eqY = expansion === "panel" ? 17 : expansion === "peek" ? 15 : 9;

  const notchLeft = geo.cx - geo.notchWidth / 2;
  const peekTextW = Math.max(80, Math.floor(notchLeft - (geo.pl + 38) - 8));
  const panelTitleW = Math.max(120, Math.floor(notchLeft - (geo.cl + 70) - 10));
  const panelArtistW = Math.max(100, Math.floor(geo.cx - 58 - (geo.cl + 70)));

  const titleScale = expansion === "panel" ? 1 : expansion === "peek" ? 0.8 : 0.72;
  const titleW = Math.round((expansion === "panel" ? panelTitleW : peekTextW) / titleScale);
  const titlePos = scaledTopLeft(
    expansion === "panel" ? geo.cl + 70 : expansion === "peek" ? geo.pl + 38 : geo.li + 32,
    expansion === "panel" ? 22 : expansion === "peek" ? 7 : 6,
    titleW,
    20,
    titleScale,
  );

  const artistScale = expansion === "panel" ? 1 : expansion === "peek" ? 0.84 : 0.76;
  const artistW = Math.round((expansion === "panel" ? panelArtistW : peekTextW) / artistScale);
  const artistPos = scaledTopLeft(
    expansion === "panel" ? geo.cl + 70 : expansion === "peek" ? geo.pl + 38 : geo.li + 32,
    expansion === "panel" ? 43 : expansion === "peek" ? 22 : 19,
    artistW,
    17,
    artistScale,
  );

  const ctlCenterX = expansion === "panel" ? geo.cx : expansion === "peek" ? geo.pr - 72 : geo.cx + geo.notchWidth / 2 + 44;
  const ctlY = expansion === "panel" ? 58 : expansion === "peek" ? 22 : 21;
  const ctlStep = expansion === "panel" ? 40 : 32;
  const ctlDiameter = expansion === "panel" ? 32 : 28;
  const ctlHalf = ctlDiameter * 0.5;

  const trackX = expansion === "panel" ? geo.cl : expansion === "peek" ? geo.pl : geo.li + 8;
  const trackY = expansion === "panel" ? 88 : expansion === "peek" ? 43 : 29;
  const trackW = expansion === "panel" ? geo.cr - geo.cl : expansion === "peek" ? geo.pr - geo.pl : Math.max(40, geo.idleW - 16);

  return (
    <Box
      key="music-stage"
      position="absolute"
      x={0}
      y={0}
      width={geo.surfaceWidth}
      height={geo.surfaceHeight}
      opacity={isTabActive ? 1 : 0}
      spring="snappy"
    >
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
          clip
          spring={itemSpring}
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
          spring={itemSpring}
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
        opacity={expansion === "panel" && media.status === "on" ? 0 : 1}
        spring={itemSpring}
      />

      <Box
        key="m-title"
        position="absolute"
        x={titlePos.x}
        y={titlePos.y}
        width={titleW}
        height={20}
        scale={titleScale}
        opacity={expansion !== "idle" ? 1 : 0}
        spring={itemSpring}
      >
        <Marquee
          size={15}
          weight="semibold"
          color={track.isPlaying ? "primary" : "dim"}
          width={titleW}
          height={20}
          spring={itemSpring}
        >
          {track.title}
        </Marquee>
      </Box>

      <Box
        key="m-artist"
        position="absolute"
        x={artistPos.x}
        y={artistPos.y}
        width={artistW}
        height={17}
        scale={artistScale}
        opacity={expansion !== "idle" ? 1 : 0}
        spring={itemSpring}
      >
        <Marquee
          size={12.5}
          weight="medium"
          color={track.isPlaying ? "dim" : "faint"}
          width={artistW}
          height={17}
          spring={itemSpring}
        >
          {track.artist || track.app}
        </Marquee>
      </Box>

      <Button
        key="m-prev"
        position="absolute"
        x={ctlCenterX - ctlStep - ctlHalf}
        y={ctlY - ctlHalf}
        width={ctlDiameter}
        height={ctlDiameter}
        icon="backward.fill"
        size={13.5}
        diameter={ctlDiameter}
        opacity={expansion !== "idle" ? 1 : 0}
        spring={itemSpring}
        onClick={() => (showsMedia ? media.previous() : sendAction("POST", "/me/player/previous"))}
      />
      <Button
        key="m-play"
        position="absolute"
        x={ctlCenterX - ctlHalf}
        y={ctlY - ctlHalf}
        width={ctlDiameter}
        height={ctlDiameter}
        icon={track.isPlaying ? "pause.fill" : "play.fill"}
        size={15}
        diameter={ctlDiameter}
        opacity={expansion !== "idle" ? 1 : 0}
        spring={itemSpring}
        onClick={() => {
          if (showsMedia) {
            media.playPause();
            return;
          }
          sendAction("PUT", track.isPlaying ? "/me/player/pause" : "/me/player/play", (p) => ({
            ...p,
            isPlaying: !p.isPlaying,
            progressMs: elapsedMs,
            fetchedAt: Date.now(),
          }));
        }}
      />
      <Button
        key="m-next"
        position="absolute"
        x={ctlCenterX + ctlStep - ctlHalf}
        y={ctlY - ctlHalf}
        width={ctlDiameter}
        height={ctlDiameter}
        icon="forward.fill"
        size={13.5}
        diameter={ctlDiameter}
        opacity={expansion !== "idle" ? 1 : 0}
        spring={itemSpring}
        onClick={() => (showsMedia ? media.next() : sendAction("POST", "/me/player/next"))}
      />

      {spotifyTrack && !showsMedia ? (
        <VolumeSlider
          x={geo.cr - 148}
          volume={spotifyTrack.volume}
          visible={expansion === "panel" && spotifyTrack.supportsVolume && spotifyTrack.volume >= 0}
          spring={isTabActive ? "snappy" : undefined}
          onCommit={(volume) =>
            sendAction("PUT", `/me/player/volume?volume_percent=${volume}`, (p) => ({ ...p, volume }))
          }
        />
      ) : (
        <SystemVolumeSlider
          x={geo.cr - 148}
          visible={expansion === "panel"}
          spring={isTabActive ? "snappy" : undefined}
        />
      )}

      {media.status === "on" &&
        expansion === "panel" &&
        (spotifyTrack && mediaTrack ? (
          <Button
            key="m-source"
            position="absolute"
            x={geo.cr - geo.switcherWidth - 90}
            y={12}
            width={82}
            height={24}
            size={10.5}
            icon={showsMedia ? "play.rectangle.fill" : "music.note"}
            label={track.app}
            onClick={() => setSource(showsMedia ? "spotify" : "media")}
          />
        ) : (
          <Row
            key="m-source"
            position="absolute"
            x={geo.cr - geo.switcherWidth - 90}
            y={12}
            width={82}
            height={24}
            align="center"
            justify="center"
            gap={4}
            paddingX={8}
            radius={12}
            background="surface"
            cursor="default"
            onClick={() => {}}
          >
            <Icon name={showsMedia ? "play.rectangle.fill" : "music.note"} size={10} color="dim" />
            <Text size={10.5} weight="medium" color="dim" maxWidth={54}>
              {track.app}
            </Text>
          </Row>
        ))}

      <Slider
        key="m-timeline"
        position="absolute"
        x={trackX}
        y={trackY - 8}
        width={trackW}
        height={16}
        baseHeight={expansion === "panel" ? 4 : 3}
        hoverHeight={expansion === "panel" ? 6 : 3}
        knobSize={10}
        showKnobOnHover={expansion === "panel" && !isLive}
        value={progress}
        fillColor={accent}
        opacity={expansion !== "idle" ? 1 : 0}
        spring={itemSpring}
        onCommit={(frac) => {
          if (isLive) return;
          const targetMs = Math.round(frac * track.durationMs);
          if (showsMedia) {
            media.seek(targetMs);
            return;
          }
          sendAction("PUT", `/me/player/seek?position_ms=${targetMs}`, (p) => ({
            ...p,
            progressMs: targetMs,
            fetchedAt: Date.now(),
          }));
        }}
      />

      <Text
        key="m-elapsed"
        position="absolute"
        x={geo.cl}
        y={95}
        width={56}
        height={14}
        size={10.5}
        color="dim"
        tabular
        opacity={expansion === "panel" ? 1 : 0}
        spring={isTabActive ? "snappy" : undefined}
      >
        {formatDuration(elapsedMs)}
      </Text>
      <Text
        key="m-remaining"
        position="absolute"
        x={geo.cr - 56}
        y={95}
        width={56}
        height={14}
        size={10.5}
        color="dim"
        textAlign="right"
        tabular
        opacity={expansion === "panel" ? 1 : 0}
        spring={isTabActive ? "snappy" : undefined}
      >
        {remaining}
      </Text>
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

  useRegisterTab(ctx, {
    id: "weather",
    icon: "cloud.sun.fill",
    isOff: false,
    idleWingWidth: 42,
    peekWingWidth: 154,
    peekHeight: 48,
    panelHeight: 114,
  });
  if (!ctx) return null;

  const { geo, expansion, motionSpring, isOffIdle } = ctx;
  const isTabActive = ctx.effectiveTabId === "weather" && !isOffIdle;
  const itemSpring: SpringPreset | undefined = isTabActive ? motionSpring : undefined;

  const iconCX = expansion === "panel" ? geo.cl + 22 : expansion === "peek" ? geo.pl + 14 : geo.li + 20;
  const iconCY = expansion === "panel" ? 39 : expansion === "peek" ? 23 : 16.5;
  const iconScale = expansion === "panel" ? 1 : expansion === "peek" ? 0.52 : 0.47;

  const tempBoxW = 72;
  const tempBoxH = 42;
  const tempCX = expansion === "panel" ? geo.cl + 54 + tempBoxW / 2 : expansion === "peek" ? geo.pr - 22 : geo.ri - 22;
  const tempCY = expansion === "panel" ? 39 : expansion === "peek" ? 23 : 16.5;
  const tempScale = expansion === "panel" ? 1 : expansion === "peek" ? 0.43 : 0.39;

  const detailScale = expansion === "panel" ? 1 : 0.8;
  const detailPos = scaledTopLeft(
    expansion === "panel" ? geo.cl + 132 : expansion === "peek" ? geo.pl + 34 : geo.li + 34,
    expansion === "panel" ? 21 : 9,
    220,
    38,
    detailScale,
  );

  return (
    <Box
      key="weather-stage"
      position="absolute"
      x={0}
      y={0}
      width={geo.surfaceWidth}
      height={geo.surfaceHeight}
      opacity={isTabActive ? 1 : 0}
      spring="snappy"
    >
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
        spring={itemSpring}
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
        spring={itemSpring}
      >
        <Text size={34} weight="semibold" textAlign="center" tabular>
          {data.temp}
        </Text>
      </Box>

      <Column
        key="w-detail"
        position="absolute"
        x={detailPos.x}
        y={detailPos.y}
        width={220}
        height={38}
        gap={2}
        scale={detailScale}
        opacity={expansion !== "idle" ? 1 : 0}
        spring={itemSpring}
      >
        <Text size={15} weight="semibold">
          {data.condition}
        </Text>
        <Text size={12.5} weight="medium" color="dim">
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
          opacity={expansion === "panel" ? 1 : 0}
          spring={isTabActive ? "snappy" : undefined}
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
    const left = Math.max(0, endRef.current - Date.now());
    setRemainingMs(left);
    if (left <= 0) {
      setRunning(false);
      setDone(true);
    }
  }, running ? 250 : null);

  const secs = Math.ceil(remainingMs / 1000);
  const formatted = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  const isPaused = !running && !done && remainingMs < durationMs;
  const statusLabel = done ? "Time's up" : running ? "Running" : isPaused ? "Paused" : "Ready";
  const showIdleTime = running || isPaused;

  useRegisterTab(ctx, {
    id: "timer",
    icon: "timer",
    isOff: false,
    idleWingWidth: showIdleTime ? 59 : 36,
    peekWingWidth: 154,
    peekHeight: 48,
    panelHeight: 88,
  });
  if (!ctx) return null;

  const { geo, expansion, motionSpring, isOffIdle } = ctx;
  const isTabActive = ctx.effectiveTabId === "timer" && !isOffIdle;
  const itemSpring: SpringPreset | undefined = isTabActive ? motionSpring : undefined;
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

  const startX = expansion === "panel" ? Math.round(geo.cx - 37) : geo.pr - 66;
  const resetX = startX + 44;
  const btnY = expansion === "panel" ? 41 : 10;

  return (
    <Box
      key="timer-stage"
      position="absolute"
      x={0}
      y={0}
      width={geo.surfaceWidth}
      height={geo.surfaceHeight}
      opacity={isTabActive ? 1 : 0}
      spring="snappy"
    >
      <Box
        key="t-icon"
        position="absolute"
        x={iconX}
        y={iconY}
        width={22}
        height={22}
        align="center"
        justify="center"
        opacity={expansion !== "panel" ? 1 : 0}
        spring={itemSpring}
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
        opacity={expansion !== "idle" || showIdleTime ? 1 : 0}
        spring={itemSpring}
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
        opacity={expansion === "panel" ? 1 : 0}
        spring={isTabActive ? "snappy" : undefined}
      >
        <Text size={12} weight="medium" color="dim">
          {statusLabel}
        </Text>
      </Box>

      <Button
        key="t-start"
        position="absolute"
        x={startX}
        y={btnY}
        width={30}
        height={30}
        icon={running ? "pause.fill" : "play.fill"}
        size={14}
        diameter={30}
        opacity={expansion !== "idle" ? 1 : 0}
        spring={itemSpring}
        onClick={toggle}
      />
      <Button
        key="t-reset"
        position="absolute"
        x={resetX}
        y={btnY}
        width={30}
        height={30}
        icon="arrow.counterclockwise"
        size={13}
        diameter={30}
        opacity={expansion !== "idle" ? 1 : 0}
        spring={itemSpring}
        onClick={reset}
      />

      <Row
        key="t-presets"
        position="absolute"
        x={geo.cr - (presets.length * 46 - 6)}
        y={44}
        align="center"
        gap={6}
        opacity={expansion === "panel" ? 1 : 0}
        spring={isTabActive ? "snappy" : undefined}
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
  const motionRef = useRef<{ w: number; h: number; spring: SpringPreset }>({ w: 0, h: 0, spring: "open" });
  const hoverInRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverOutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mediaControl = useRef<((command?: string) => string) | null>(null);

  const registerTab = useCallback((tab: RegisteredTab) => {
    setTabs((prev) => {
      const idx = prev.findIndex((t) => t.id === tab.id);
      if (idx >= 0) {
        const cur = prev[idx]!;
        if (
          cur.icon === tab.icon &&
          cur.isOff === tab.isOff &&
          cur.idleWingWidth === tab.idleWingWidth &&
          cur.peekWingWidth === tab.peekWingWidth &&
          cur.peekHeight === tab.peekHeight &&
          cur.panelHeight === tab.panelHeight
        ) {
          return prev;
        }
        const next = prev.slice();
        next[idx] = tab;
        return next;
      }
      return [...prev, tab];
    });
  }, []);

  const unregisterTab = useCallback((tabId: string) => {
    setTabs((prev) => (prev.some((t) => t.id === tabId) ? prev.filter((t) => t.id !== tabId) : prev));
  }, []);

  useEffect(() => {
    if (tabs.length > 0 && !tabs.some((t) => t.id === activeTabId)) {
      const fallback = defaultMode && tabs.some((t) => t.id === defaultMode) ? defaultMode : tabs[0]!.id;
      setActiveTabId(fallback);
    }
  }, [tabs, activeTabId, defaultMode]);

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
    if (cmd === "media") {
      return mediaControl.current?.(arg) ?? "err media controls need the music tab";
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

  if (pillWidth !== motionRef.current.w || pillHeight !== motionRef.current.h) {
    const growing = pillWidth > motionRef.current.w + 1 || pillHeight > motionRef.current.h + 1;
    motionRef.current = { w: pillWidth, h: pillHeight, spring: growing ? "open" : "close" };
  }
  const motionSpring: SpringPreset = motionRef.current.spring;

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
      }, 8);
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
    if (hoverInRef.current) {
      clearTimeout(hoverInRef.current);
      hoverInRef.current = null;
    }
    if (hoverOutRef.current) {
      clearTimeout(hoverOutRef.current);
      hoverOutRef.current = null;
    }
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
    mediaControl,
    registerTab,
    unregisterTab,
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
          shadow
          shadowOpacity={expansion === "idle" ? 0 : expansion === "peek" ? 0.28 : 0.45}
          shadowRadius={16}
          shadowOffsetY={6}
          clip
          cursor="default"
          spring={motionSpring}
          onHoverStart={handleHoverStart}
          onHoverEnd={handleHoverEnd}
          onClick={handleClick}
        >
          <Box
            key="stage"
            position="absolute"
            x={(pillWidth - surfaceWidth) / 2}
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
              <Segmented
                key="mode-switcher"
                position="absolute"
                x={geo.cr - switcherWidth}
                y={12}
                width={switcherWidth}
                height={24}
                icons={tabs.map((tab) => tab.icon)}
                value={activeIdx}
                size={11.5}
                weight="semibold"
                background="#ffffff17"
                fillColor="primary"
                tint="ink"
                color="dim"
                hover={{ background: "#ffffff24" }}
                opacity={expansion === "panel" ? 1 : 0}
                spring="snappy"
                onChange={(idx) => {
                  const target = tabs[Math.round(idx)];
                  if (target) selectTab(target.id);
                }}
              />
            )}
          </Box>
        </Box>
      </Column>
    </Surface>
  );
}
