import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handleMessage, render, unmount, type MediaPaths, type RuntimeMessage, type UINode } from "./index";
import { jsx } from "./jsx-runtime";
import { MusicTab, NotchIsland } from "./parts";

const YOUTUBE = {
  title: "Lo-fi beats",
  artist: "Lofi Records",
  bundleIdentifier: "com.google.Chrome",
  playing: true,
  duration: 4000,
  elapsedTime: 10,
  playbackRate: 1,
};

let dir: string;
let calls: string;
let paths: MediaPaths;
let messages: RuntimeMessage[];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "quickzsh-media-test-"));
  calls = join(dir, "calls");
  paths = { script: join(dir, "helper.pl"), framework: join(dir, "Helper.framework"), setting: join(dir, "state", "media-controls") };
  mkdirSync(paths.framework);
  messages = [];
});

afterEach(() => {
  unmount();
  rmSync(dir, { recursive: true });
});

function installHelper(payload: object) {
  writeFileSync(join(dir, "payload"), `${JSON.stringify({ type: "data", payload })}\n`);
  writeFileSync(
    paths.script,
    `$| = 1; shift; open(my $log, ">>", "${calls}"); print $log "$$ @ARGV\\n"; close($log);
     if ($ARGV[0] eq "stream") { open(my $in, "<", "${join(dir, "payload")}"); print <$in>; sleep 60; }`,
  );
}

function turnOnBeforehand() {
  mkdirSync(join(dir, "state"));
  writeFileSync(paths.setting, "on");
}

async function showPanel(media = true) {
  render(
    jsx(NotchIsland, {
      spotifyEnvPath: join(dir, "missing.env"),
      children: jsx(MusicTab, { media, mediaPaths: paths }),
    }),
    (message) => messages.push(message),
  );
  await control("panel");
}

async function control(...args: string[]): Promise<string> {
  await handleMessage({ type: "ctl", surfaceId: "island", args, requestId: args.join() });
  await Bun.sleep(5);
  return messages.findLast((message) => message.type === "ctlReply")!.output;
}

function nodes(): UINode[] {
  const commit = messages.findLast((message) => message.type === "commit")!;
  const found: UINode[] = [];
  const visit = (node?: UINode) => {
    if (!node) return;
    found.push(node);
    node.children?.forEach(visit);
  };
  visit(commit.surfaces[0]!.root);
  return found;
}

const shows = (text: string) => nodes().some((node) => node.text === text || node.label === text);

async function click(name: string) {
  const button = nodes().find((node) => node.label === name || node.key === name)!;
  await handleMessage({ type: "event", handlerId: button.onClick });
  await Bun.sleep(5);
}

async function until(condition: () => boolean) {
  const deadline = Date.now() + 3000;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${condition}`);
    await Bun.sleep(10);
  }
}

const isRunning = (pid: number) => Bun.spawnSync(["ps", "-p", String(pid)]).exitCode === 0;

test("without the helper the music tab makes no offer", async () => {
  await showPanel();
  expect(shows("Nothing playing")).toBe(true);
  expect(shows("Set up")).toBe(false);
  expect(await control("media", "on")).toStartWith("err");
  expect(existsSync(paths.setting)).toBe(false);
});

test("media={false} removes the offer and ignores an earlier yes", async () => {
  installHelper(YOUTUBE);
  turnOnBeforehand();
  await showPanel(false);
  await Bun.sleep(200);
  expect(shows("Set up")).toBe(false);
  expect(existsSync(calls)).toBe(false);
});

test("nothing runs until Turn on is clicked, then the playing track shows", async () => {
  installHelper(YOUTUBE);
  await showPanel();
  await click("Set up");
  expect(shows("Media from any app")).toBe(true);
  await Bun.sleep(200);
  expect(existsSync(calls)).toBe(false);

  await click("Turn on");
  await until(() => shows("Lo-fi beats"));
  expect(shows("Lofi Records")).toBe(true);
  expect(shows("Chrome")).toBe(true);
  expect(readFileSync(paths.setting, "utf8")).toBe("on");
});

test("Not now removes the offer for good and ctl can still turn it on", async () => {
  installHelper(YOUTUBE);
  await showPanel();
  await click("Set up");
  await click("Not now");
  expect(shows("Set up")).toBe(false);
  unmount();
  await showPanel();
  expect(shows("Set up")).toBe(false);

  expect(await control("media", "on")).toBe("ok media on");
  await until(() => shows("Lo-fi beats"));
});

test("buttons reach the helper and turning off stops it", async () => {
  installHelper(YOUTUBE);
  turnOnBeforehand();
  await showPanel();
  await until(() => shows("Lo-fi beats"));
  await click("m-play");
  await click("m-next");
  await click("m-prev");
  const timeline = nodes().find((node) => node.key === "m-timeline")!;
  await handleMessage({ type: "event", handlerId: timeline.onCommit, value: 0.5 });
  const sent = () => readFileSync(calls, "utf8").trim().split("\n");
  await until(() => sent().length === 5);
  const commands = sent().map((line) => line.replace(/^\d+ /, ""));
  expect(commands).toContain("send --force 2");
  expect(commands).toContain("send --force 4");
  expect(commands).toContain("send --force 5");
  expect(commands).toContain("seek 2000000000");

  const streamPid = Number(sent().find((line) => line.includes("stream"))!.split(" ")[0]);
  expect(isRunning(streamPid)).toBe(true);
  await control("media", "off");
  await until(() => !isRunning(streamPid));
  expect(shows("Nothing playing")).toBe(true);
});

test("a helper that cannot start offers Retry and recovers", async () => {
  writeFileSync(paths.script, "exit 1;");
  turnOnBeforehand();
  await showPanel();
  await until(() => shows("Media from other apps stopped working"));
  installHelper(YOUTUBE);
  await click("Retry");
  await until(() => shows("Lo-fi beats"));
});

test("a stream without a length is marked live", async () => {
  installHelper({ ...YOUTUBE, duration: undefined });
  turnOnBeforehand();
  await showPanel();
  await until(() => shows("LIVE"));
});

test("playPause sends explicit Pause or Play when TogglePlayPause is unsupported", async () => {
  installHelper({
    ...YOUTUBE,
    playing: true,
    supportedCommands: [
      { id: 0, enabled: true },
      { id: 1, enabled: true },
    ],
  });
  turnOnBeforehand();
  await showPanel();
  await until(() => shows("Lo-fi beats"));
  await click("m-play");
  const sent = () => readFileSync(calls, "utf8").trim().split("\n");
  await until(() => sent().length === 2);
  expect(sent().map((line) => line.replace(/^\d+ /, ""))).toContain("send --force 1");
});

test("clicking the source label with only one source does not collapse the panel", async () => {
  installHelper(YOUTUBE);
  turnOnBeforehand();
  await showPanel();
  await until(() => shows("Lo-fi beats"));
  const badge = nodes().find((node) => node.key === "m-source")!;
  expect(badge.onClick).toBeDefined();
  await handleMessage({ type: "event", handlerId: badge.onClick });
  await Bun.sleep(5);
  expect(await control("status")).toContain("exp=panel");
});

test("null payloads and blank lines clear the track without failing the helper", async () => {
  writeFileSync(join(dir, "payload"), `\n${JSON.stringify({ type: "data", payload: null })}\n`);
  writeFileSync(
    paths.script,
    `$| = 1; shift; if ($ARGV[0] eq "stream") { open(my $in, "<", "${join(dir, "payload")}"); print <$in>; sleep 60; }`,
  );
  turnOnBeforehand();
  await showPanel();
  await Bun.sleep(100);
  expect(shows("Nothing playing")).toBe(true);
  expect(shows("Media from other apps stopped working")).toBe(false);
});
