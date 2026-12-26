import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
}

const APP_CONTENTS = join(import.meta.dir, "../..");
const MEDIA_PATHS: MediaPaths = {
  script: join(APP_CONTENTS, "Resources", "mediaremote-adapter.pl"),
  framework: join(APP_CONTENTS, "Frameworks", "MediaRemoteAdapter.framework"),
  setting: join(homedir(), "Library", "Application Support", "quickzsh", "media-controls"),
};
const ARTWORK_DIR = join(tmpdir(), `quickzsh-media-artwork-${process.getuid!()}`);
const RESTART_DELAY_MS = 2000;
const TOGGLE_PLAY_PAUSE = "2";
const NEXT_TRACK = "4";
const PREVIOUS_TRACK = "5";

const APP_NAMES: Record<string, string> = {
  "com.brave.Browser": "Brave",
  "com.colliderli.iina": "IINA",
  "com.microsoft.edgemac": "Edge",
  "com.spotify.client": "Spotify",
  "company.thebrowser.Browser": "Arc",
  "org.videolan.vlc": "VLC",
};

function appName(bundleId: string): string {
  const lastPart = bundleId.split(".").at(-1)!;
  return APP_NAMES[bundleId] ?? lastPart.charAt(0).toUpperCase() + lastPart.slice(1);
}

function saveArtwork(base64: string): string {
  const file = join(ARTWORK_DIR, Bun.hash(base64).toString(36));
  if (!existsSync(file)) {
    rmSync(ARTWORK_DIR, { recursive: true, force: true });
    mkdirSync(ARTWORK_DIR, { mode: 0o700 });
    writeFileSync(file, Buffer.from(base64, "base64"));
  }
  return file;
}

function toTrack(payload?: MediaPayload | null): MediaTrack | null {
  if (!payload?.title) return null;
  const app = appName(payload.parentApplicationBundleIdentifier ?? payload.bundleIdentifier ?? "Media");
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
  if (!existsSync(file)) return "ask";
  return readFileSync(file, "utf8").trim() === "on" ? "on" : "off";
}

export function useMedia({ enabled = true, paths = MEDIA_PATHS }: { enabled?: boolean; paths?: MediaPaths } = {}) {
  const [available] = useState(() => existsSync(paths.script) && existsSync(paths.framework));
  const [setting, setSetting] = useState(() => readSetting(paths.setting));
  const [failed, setFailed] = useState(false);
  const [track, setTrack] = useState<MediaTrack | null>(null);

  const helper = ["/usr/bin/perl", paths.script, paths.framework];
  const running = enabled && available && setting === "on" && !failed;

  useEffect(() => {
    if (!running) return;
    let stopped = false;
    let stream: ReturnType<typeof startStream> | undefined;
    let restart: ReturnType<typeof setTimeout> | undefined;

    const startStream = () =>
      Bun.spawn([...helper, "stream", "--no-diff", "--debounce=150"], { stdout: "pipe", stderr: "ignore" });

    const follow = async () => {
      stream = startStream();
      const decoder = new TextDecoder();
      let reported = false;
      let unfinishedLine = "";
      for await (const chunk of stream.stdout) {
        const lines = (unfinishedLine + decoder.decode(chunk, { stream: true })).split("\n");
        unfinishedLine = lines.pop()!;
        for (const line of lines) {
          if (!line.trim()) continue;
          const { payload } = JSON.parse(line) as { payload?: MediaPayload | null };
          if (stopped) return;
          reported = true;
          setTrack(toTrack(payload));
        }
      }
      if (stopped) return;
      setTrack(null);
      if (reported) restart = setTimeout(run, RESTART_DELAY_MS);
      else setFailed(true);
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
    };
  }, [running]);

  const save = (next: "on" | "off") => {
    mkdirSync(dirname(paths.setting), { recursive: true });
    writeFileSync(paths.setting, next);
    setSetting(next);
    setFailed(false);
  };
  const send = (...args: string[]) => {
    Bun.spawn([...helper, ...args], { stdout: "ignore", stderr: "ignore" });
  };

  let status: MediaStatus = setting;
  if (!enabled || !available) status = "unavailable";
  else if (failed) status = "failed";

  return {
    status,
    track,
    turnOn: () => save("on"),
    turnOff: () => save("off"),
    playPause: () => send("send", TOGGLE_PLAY_PAUSE),
    next: () => send("send", NEXT_TRACK),
    previous: () => send("send", PREVIOUS_TRACK),
    seek: (positionMs: number) => send("seek", String(Math.round(positionMs * 1000))),
  };
}
