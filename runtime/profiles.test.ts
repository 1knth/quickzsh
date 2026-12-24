import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadPinnedApps, savePinnedApps } from "../examples/profiles/apps";
import { loadProfile, PROFILES, saveProfile, type Profile } from "../examples/profiles";
import { ProfileSwitcher } from "../examples/profiles/Switcher";
import Hyprland from "../examples/profiles/hyprland";
import Noir from "../examples/profiles/noir";
import Windows10 from "../examples/profiles/windows-10";
import Windows11 from "../examples/profiles/windows-11";
import { handleMessage, render, unmount, useState, type RuntimeMessage, type UINode } from "./index";
import { jsx } from "./jsx-runtime";

afterEach(unmount);

const flush = () => Bun.sleep(0);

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
  test("every bundled profile has a preview image on disk", () => {
    const previewsDir = join(import.meta.dir, "..", "examples", "profiles", "previews");
    for (const profile of PROFILES) {
      expect(existsSync(join(previewsDir, `${profile.id}.png`))).toBe(true);
    }
  });

  test("loadProfile and saveProfile persist the active profile and handle missing or unknown ids", () => {
    const dir = mkdtempSync(join(tmpdir(), "quickzsh-profile-test-"));
    try {
      const file = join(dir, "nested", "active-profile");
      expect(loadProfile(file).id).toBe("home");

      const noir = PROFILES.find((profile) => profile.id === "noir")!;
      saveProfile(noir, file);
      expect(loadProfile(file).id).toBe("noir");

      writeFileSync(file, "  hyprland\n");
      expect(loadProfile(file).id).toBe("hyprland");

      writeFileSync(file, "does-not-exist");
      expect(loadProfile(file).id).toBe("home");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("loadPinnedApps and savePinnedApps persist pins and recover from invalid json", () => {
    const dir = mkdtempSync(join(tmpdir(), "quickzsh-pins-test-"));
    try {
      const file = join(dir, "pinned-apps.json");
      const defaults = loadPinnedApps(file);
      expect(defaults).toContain("Finder");
      expect(defaults).toContain("Terminal");

      savePinnedApps(["Finder", "Safari"], file);
      expect(loadPinnedApps(file)).toEqual(["Finder", "Safari"]);

      writeFileSync(file, "{broken");
      expect(loadPinnedApps(file)).toEqual(defaults);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("ProfileSwitcher supports toggle, next/previous/choose, direct switching, list, and click-outside", async () => {
    const messages: RuntimeMessage[] = [];
    const switched: string[] = [];

    function Harness() {
      const [current, setCurrent] = useState<Profile>(PROFILES[0]!);
      return jsx(ProfileSwitcher, {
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
    expect(lastReply(messages, "list")?.output).toContain("  windows-10 — Windows 10");

    await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["next"], requestId: "next-from-closed" });
    await flush();
    expect(lastCommit(messages)?.surfaces.map((s) => s.id)).toEqual(["profiles"]);

    await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["choose"], requestId: "choose-1" });
    await flush();
    expect(lastReply(messages, "choose-1")?.output).toBe("windows-10");
    expect(switched).toEqual(["windows-10"]);
    expect(lastCommit(messages)?.surfaces).toHaveLength(0);

    await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["toggle"], requestId: "open" });
    await flush();
    const openSurface = lastCommit(messages)?.surfaces[0];
    expect(openSurface?.id).toBe("profiles");
    expect(openSurface?.surface?.onClickOutside).toBeDefined();

    await handleMessage({ type: "event", surfaceId: "profiles", handlerId: openSurface!.surface!.onClickOutside! });
    await flush();
    expect(lastCommit(messages)?.surfaces).toHaveLength(0);
    expect(switched).toEqual(["windows-10"]);

    await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["noir"], requestId: "direct" });
    await flush();
    expect(lastReply(messages, "direct")?.output).toBe("noir");
    expect(switched).toEqual(["windows-10", "noir"]);
  });

  test("all four bar profiles mount cleanly and toggle their menus", async () => {
    const win10Messages: RuntimeMessage[] = [];
    render(jsx(Windows10, {}), (message) => win10Messages.push(message));
    await flush();
    expect(lastCommit(win10Messages)?.surfaces.map((s) => s.id)).toEqual(["windows-10"]);

    await handleMessage({ type: "ctl", surfaceId: "windows-10", args: ["open"], requestId: "w10-open" });
    await flush();
    expect(lastCommit(win10Messages)?.surfaces.map((s) => s.id)).toEqual(["windows-10-start", "windows-10"]);

    const rightClickable = findNode(
      lastCommit(win10Messages)?.surfaces.find((s) => s.id === "windows-10")?.root,
      (node) => typeof node.onRightClick === "string",
    );
    expect(rightClickable).toBeDefined();
    await handleMessage({ type: "event", surfaceId: "windows-10", handlerId: rightClickable!.onRightClick! });
    await flush();
    expect(lastCommit(win10Messages)?.surfaces.map((s) => s.id)).toContain("taskbar-pin-menu");
    unmount();

    const win11Messages: RuntimeMessage[] = [];
    render(jsx(Windows11, {}), (message) => win11Messages.push(message));
    await flush();
    expect(lastCommit(win11Messages)?.surfaces.map((s) => s.id)).toEqual(["windows-11"]);

    await handleMessage({ type: "ctl", surfaceId: "windows-11", args: ["open"], requestId: "w11-open" });
    await flush();
    expect(lastCommit(win11Messages)?.surfaces.map((s) => s.id)).toEqual(["windows-11-quick-settings", "windows-11"]);
    unmount();

    const hyprMessages: RuntimeMessage[] = [];
    render(jsx(Hyprland, {}), (message) => hyprMessages.push(message));
    await flush();
    expect(lastCommit(hyprMessages)?.surfaces.map((s) => s.id)).toEqual(["hyprland"]);
    unmount();

    const noirMessages: RuntimeMessage[] = [];
    render(jsx(Noir, {}), (message) => noirMessages.push(message));
    await flush();
    expect(lastCommit(noirMessages)?.surfaces.map((s) => s.id)).toEqual(["noir"]);
  });
});
