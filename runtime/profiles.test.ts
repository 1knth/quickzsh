import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadProfile, PROFILES, saveProfile, type Profile } from "../examples/profiles";
import { ProfileSwitcher } from "../examples/profiles/Switcher";
import { handleMessage, render, unmount, useState, type RuntimeMessage, type UINode } from "./index";
import { jsx } from "./jsx-runtime";

afterEach(unmount);

const flush = () => Bun.sleep(0);

const SAMPLE_PROFILES: Profile[] = [
  ...PROFILES,
  { id: "work", name: "Work", summary: "Focused setup", components: [], icon: "briefcase", accent: "#38bdf8" },
  { id: "focus", name: "Focus", summary: "Everything hidden", components: [], icon: "eye.slash", accent: "#a78bfa" },
];

function lastCommit(messages: RuntimeMessage[]) {
  return messages.findLast((m) => m.type === "commit") as Extract<RuntimeMessage, { type: "commit" }> | undefined;
}

function lastReply(messages: RuntimeMessage[], requestId: string) {
  return messages.findLast((m) => m.type === "ctlReply" && m.requestId === requestId) as
    | Extract<RuntimeMessage, { type: "ctlReply" }>
    | undefined;
}

function findNode(node: UINode | undefined, predicate: (node: UINode) => boolean): UINode | undefined {
  if (!node) return undefined;
  if (predicate(node)) return node;
  for (const child of node.children ?? []) {
    const match = findNode(child, predicate);
    if (match) return match;
  }
  return undefined;
}

describe("profiles", () => {
  test("ships a single home example profile with notch island and widgets", () => {
    expect(PROFILES.map((profile) => profile.id)).toEqual(["home"]);
    expect(PROFILES[0]!.components.map((component) => component.name)).toEqual(["Island", "Widgets"]);
  });

  test("loadProfile and saveProfile persist the active profile and handle missing or unknown ids", () => {
    const dir = mkdtempSync(join(tmpdir(), "quickzsh-profile-test-"));
    try {
      const file = join(dir, "nested", "active-profile");
      expect(loadProfile(file, SAMPLE_PROFILES).id).toBe("home");

      const focus = SAMPLE_PROFILES.find((profile) => profile.id === "focus")!;
      saveProfile(focus, file);
      expect(loadProfile(file, SAMPLE_PROFILES).id).toBe("focus");

      writeFileSync(file, "  work\n");
      expect(loadProfile(file, SAMPLE_PROFILES).id).toBe("work");

      writeFileSync(file, "does-not-exist");
      expect(loadProfile(file, SAMPLE_PROFILES).id).toBe("home");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("ProfileSwitcher supports toggle, next/previous/choose, direct switching, list, card clicks, and click-outside", async () => {
    const messages: RuntimeMessage[] = [];
    const switched: string[] = [];

    function Harness() {
      const [current, setCurrent] = useState<Profile>(SAMPLE_PROFILES[0]!);
      return jsx(ProfileSwitcher, {
        profiles: SAMPLE_PROFILES,
        current,
        onSwitch: (next) => {
          switched.push(next.id);
          setCurrent(next);
        },
      });
    }

    render(jsx(Harness, {}), (message) => messages.push(message));
    await flush();
    expect(lastCommit(messages)?.surfaces).toHaveLength(0);

    await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["list"], requestId: "list" });
    await flush();
    expect(lastReply(messages, "list")?.output).toContain("* home — Home");
    expect(lastReply(messages, "list")?.output).toContain("  work — Work");
    expect(lastReply(messages, "list")?.output).toContain("  focus — Focus");

    await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["next"], requestId: "next-from-closed" });
    await flush();
    expect(lastCommit(messages)?.surfaces.map((s) => s.id)).toEqual(["profiles"]);

    await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["choose"], requestId: "choose-1" });
    await flush();
    expect(lastReply(messages, "choose-1")?.output).toBe("work");
    expect(switched).toEqual(["work"]);
    expect(lastCommit(messages)?.surfaces).toHaveLength(0);

    await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["toggle"], requestId: "open" });
    await flush();
    const openSurface = lastCommit(messages)?.surfaces[0];
    expect(openSurface?.id).toBe("profiles");
    expect(openSurface?.surface?.onClickOutside).toBeDefined();

    await handleMessage({ type: "event", surfaceId: "profiles", handlerId: openSurface!.surface!.onClickOutside! });
    await flush();
    expect(lastCommit(messages)?.surfaces).toHaveLength(0);
    expect(switched).toEqual(["work"]);

    await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["focus"], requestId: "direct" });
    await flush();
    expect(lastReply(messages, "direct")?.output).toBe("focus");
    expect(switched).toEqual(["work", "focus"]);

    await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["open"], requestId: "reopen" });
    await flush();
    const card = findNode(lastCommit(messages)?.surfaces[0]?.root, (node) => typeof node.onClick === "string");
    expect(card).toBeDefined();
    await handleMessage({ type: "event", surfaceId: "profiles", handlerId: card!.onClick! });
    await flush();
    expect(switched).toEqual(["work", "focus", "home"]);
    expect(lastCommit(messages)?.surfaces).toHaveLength(0);
  });

  test("ProfileSwitcher supports external open control and optional preview images", async () => {
    const messages: RuntimeMessage[] = [];
    let closed = 0;
    const customProfiles: Profile[] = [
      { id: "a", name: "Alpha", summary: "With image", components: [], preview: "/tmp/a.png" },
      { id: "b", name: "Beta", summary: "With icon", components: [], icon: "sparkles", accent: "#34d399" },
    ];

    render(
      jsx(ProfileSwitcher, {
        profiles: customProfiles,
        current: customProfiles[0]!,
        onSwitch: () => {},
        open: true,
        onClose: () => {
          closed += 1;
        },
      }),
      (message) => messages.push(message),
    );
    await flush();

    const surface = lastCommit(messages)?.surfaces[0];
    expect(surface?.id).toBe("profiles");
    expect(findNode(surface?.root, (node) => node.type === "image" && node.src === "/tmp/a.png")).toBeDefined();
    expect(findNode(surface?.root, (node) => node.type === "icon" && node.name === "sparkles")).toBeDefined();

    await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["next"], requestId: "ext-next" });
    await handleMessage({ type: "event", surfaceId: "profiles", handlerId: surface!.surface!.onClickOutside! });
    await flush();
    expect(closed).toBe(1);
  });
});
