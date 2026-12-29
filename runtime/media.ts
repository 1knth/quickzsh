import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { useEffect, useState } from "./reconciler";

export interface MediaTrack {
  title: string;
  artist: string;
  app: string;
  artUrl: string;
  isPlaying: boolean;
  progressMs: number;
  durationMs: number;
  playbackRate: number;
  fetchedAt: number;
}

export interface MediaPaths {
  script: string;
  framework: string;
  setting: string;
}

type MediaSetting = "ask" | "on" | "off";
export type MediaStatus = MediaSetting | "unavailable" | "failed";

interface MediaPayload {
  title?: string;
  artist?: string;
  album?: string;
  playing?: boolean;
  playbackRate?: number;
  duration?: number;
  elapsedTime?: number;
  timestamp?: string;
  artworkData?: string;
  bundleIdentifier?: string;
  parentApplicationBundleIdentifier?: string;
  supportedCommands?: { id: number; enabled?: boolean }[];
}

const APP_CONTENTS = join(import.meta.dir, "../..");
const MEDIA_PATHS: MediaPaths = {
  script: join(APP_CONTENTS, "Resources", "mediaremote-adapter.pl"),
  framework: join(APP_CONTENTS, "Frameworks", "MediaRemoteAdapter.framework"),
  setting: join(homedir(), "Library", "Application Support", "quickzsh", "media-controls"),
};
const ARTWORK_DIR = join(tmpdir(), `quickzsh-media-artwork-${process.getuid?.() ?? 0}`);
const RESTART_DELAY_MS = 2000;
const PLAY = "0";
const PAUSE = "1";
const TOGGLE_PLAY_PAUSE = "2";
const NEXT_TRACK = "4";
const PREVIOUS_TRACK = "5";

const APP_NAMES: Record<string, string> = {
  "com.apple.QuickTimePlayerX": "QuickTime",
  "com.apple.WebKit.GPU": "Safari",
  "com.apple.WebKit.WebContent": "Safari",
  "com.brave.Browser": "Brave",
  "com.colliderli.iina": "IINA",
  "com.google.Chrome.canary": "Chrome",
  "com.microsoft.edgemac": "Edge",
  "com.operasoftware.Opera": "Opera",
  "com.spotify.client": "Spotify",
  "com.tidal.desktop": "TIDAL",
  "com.vivaldi.Vivaldi": "Vivaldi",
  "company.thebrowser.Browser": "Arc",
  "org.chromium.Chromium": "Chromium",
  "org.videolan.vlc": "VLC",
};

function appName(bundleId: string): string {
  const mapped = APP_NAMES[bundleId];
  if (mapped) return mapped;
  const lastPart = bundleId.split(".").filter(Boolean).at(-1) ?? "Media";
  return lastPart.charAt(0).toUpperCase() + lastPart.slice(1);
}

function saveArtwork(base64: string): string {
  const name = Bun.hash(base64).toString(36);
  const file = join(ARTWORK_DIR, name);
  if (!existsSync(file)) {
    try {
      mkdirSync(ARTWORK_DIR, { recursive: true, mode: 0o700 });
      const temp = `${file}.${process.pid}.tmp`;
      writeFileSync(temp, Buffer.from(base64, "base64"));
      renameSync(temp, file);
      for (const entry of readdirSync(ARTWORK_DIR)) {
        if (entry !== name && !entry.endsWith(".tmp")) rmSync(join(ARTWORK_DIR, entry), { force: true });
      }
    } catch {
      return "";
    }
  }
  return file;
}

function toTrack(payload?: MediaPayload | null): MediaTrack | null {
  if (!payload?.title) return null;
  const app = appName(payload.parentApplicationBundleIdentifier || payload.bundleIdentifier || "Media");
  const parsedTimestamp = payload.timestamp ? Date.parse(payload.timestamp) : NaN;
  return {
    title: payload.title,
    artist: payload.artist || payload.album || app,
    app,
    artUrl: payload.artworkData ? saveArtwork(payload.artworkData) : "",
    isPlaying: payload.playing === true,
    progressMs: (payload.elapsedTime ?? 0) * 1000,
    durationMs: (payload.duration ?? 0) * 1000,
    playbackRate: payload.playbackRate || 1,
    fetchedAt: Number.isFinite(parsedTimestamp) ? parsedTimestamp : Date.now(),
  };
}

function readSetting(file: string): MediaSetting {
  try {
    if (!existsSync(file)) return "ask";
    return readFileSync(file, "utf8").trim() === "on" ? "on" : "off";
  } catch {
    return "ask";
  }
}

export function useMedia({ enabled = true, paths = MEDIA_PATHS }: { enabled?: boolean; paths?: MediaPaths } = {}) {
  const [available] = useState(() => existsSync(paths.script) && existsSync(paths.framework));
  const [setting, setSetting] = useState(() => readSetting(paths.setting));
  const [failed, setFailed] = useState(false);
  const [track, setTrack] = useState<MediaTrack | null>(null);
  const [supportedIds, setSupportedIds] = useState<Set<number> | null>(null);

  const helper = ["/usr/bin/perl", paths.script, paths.framework];
  const running = enabled && available && setting === "on" && !failed;

  useEffect(() => {
    if (!running) return;
    let stopped = false;
    let stream: ReturnType<typeof startStream> | undefined;
    let restart: ReturnType<typeof setTimeout> | undefined;
    let restarts = 0;

    const startStream = () =>
      Bun.spawn([...helper, "stream", "--no-diff", "--debounce=150"], { stdout: "pipe", stderr: "ignore" });

    const follow = async () => {
      stream = startStream();
      const startedAt = Date.now();
      const decoder = new TextDecoder();
      let reported = false;
      let unfinishedLine = "";
      for await (const chunk of stream.stdout) {
        const lines = (unfinishedLine + decoder.decode(chunk, { stream: true })).split("\n");
        unfinishedLine = lines.pop()!;
        for (const line of lines) {
          if (!line.trim()) continue;
          let payload: MediaPayload | null | undefined;
          try {
            payload = (JSON.parse(line) as { payload?: MediaPayload | null }).payload;
          } catch {
            continue;
          }
          if (stopped) return;
          reported = true;
          const nextTrack = toTrack(payload);
          setTrack(nextTrack);
          setSupportedIds(
            nextTrack && payload?.supportedCommands
              ? new Set(payload.supportedCommands.filter((cmd) => cmd.enabled !== false).map((cmd) => cmd.id))
              : null,
          );
        }
      }
      if (stopped) return;
      setTrack(null);
      setSupportedIds(null);
      if (!reported) {
        setFailed(true);
        return;
      }
      restarts = Date.now() - startedAt > 10_000 ? 0 : restarts + 1;
      if (restarts > 5) {
        setFailed(true);
        return;
      }
      restart = setTimeout(run, RESTART_DELAY_MS * Math.min(8, 1 << (restarts - 1)));
    };
    const run = () => {
      follow().catch(() => {
        if (stopped) return;
        stream?.kill();
        setFailed(true);
      });
    };

    run();
    return () => {
      stopped = true;
      clearTimeout(restart);
      stream?.kill();
      setTrack(null);
      setSupportedIds(null);
    };
  }, [running]);

  const save = (next: "on" | "off") => {
    try {
      mkdirSync(dirname(paths.setting), { recursive: true });
      writeFileSync(paths.setting, next);
    } catch {}
    setSetting(next);
    setFailed(false);
  };
  const send = (...args: string[]) => {
    if (!available || setting !== "on") return;
    Bun.spawn([...helper, ...args], { stdout: "ignore", stderr: "ignore" });
  };
  const playPauseCommand = () => {
    if (supportedIds && !supportedIds.has(2)) {
      const explicit = track?.isPlaying ? 1 : 0;
      if (supportedIds.has(explicit)) return explicit === 1 ? PAUSE : PLAY;
    }
    return TOGGLE_PLAY_PAUSE;
  };

  let status: MediaStatus = setting;
  if (!enabled || !available) status = "unavailable";
  else if (failed) status = "failed";

  return {
    status,
    track,
    turnOn: () => save("on"),
    turnOff: () => save("off"),
    playPause: () => send("send", "--force", playPauseCommand()),
    next: () => send("send", "--force", NEXT_TRACK),
    previous: () => send("send", "--force", PREVIOUS_TRACK),
    seek: (positionMs: number) => send("seek", String(Math.round(positionMs * 1000))),
  };
}
