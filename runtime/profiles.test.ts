import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FloatBar } from "../examples/profiles/FloatBar";
import { HomeBar } from "../examples/profiles/HomeBar";
import { loadProfile, PROFILES, saveProfile, type Profile } from "../examples/profiles";
import { ProfileSwitcher } from "../examples/profiles/Switcher";
import {
  getThemeVar,
  handleMessage,
  render,
  setBaseCss,
  setProfileCss,
  setStylesheet,
  unmount,
  useState,
  type RuntimeMessage,
  type UINode,
} from "./index";
import { jsx } from "./jsx-runtime";

afterEach(() => {
  unmount();
  setProfileCss("");
  setStylesheet("");
  setBaseCss("");
});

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
  test("ships two complete profiles (home and float) with themes and previews", () => {
    expect(PROFILES.map((profile) => profile.id)).toEqual(["home", "float"]);
    expect(PROFILES[0]!.components.map((component) => component.name)).toEqual(["Island", "HomeBar", "Widgets"]);
    expect(PROFILES[1]!.components.map((component) => component.name)).toEqual(["FloatBar", "Widgets"]);
    expect(PROFILES[0]!.css).toContain("--accent");
    expect(PROFILES[1]!.css).toContain("--accent");
    expect(PROFILES[0]!.preview).toBeDefined();
    expect(PROFILES[1]!.preview).toBeDefined();
  });

  test("CSS layering preserves base < style.css < profile.css across style reloads", () => {
    setBaseCss("#profiles { background: #111111; border-radius: 24px; }");
    setStylesheet(":root { --accent: #34d399; } #profiles { border-radius: 14px; }");
    setProfileCss(":root { --accent: #89b4fa; } #profiles { background: #161822; }");

    expect(getThemeVar("--accent", "")).toBe("#89b4fa");

    setStylesheet(":root { --accent: #f472b6; } #profiles { border-radius: 10px; }");
    expect(getThemeVar("--accent", "")).toBe("#89b4fa");

    setProfileCss("");
    expect(getThemeVar("--accent", "")).toBe("#f472b6");
  });

  test("loadProfile and saveProfile persist the active profile and handle missing or unknown ids", () => {
    const dir = mkdtempSync(join(tmpdir(), "quickzsh-profile-test-"));
    try {
      const file = join(dir, "nested", "active-profile");
      expect(loadProfile(file).id).toBe("home");

      const floatProfile = PROFILES.find((profile) => profile.id === "float")!;
      saveProfile(floatProfile, file);
      expect(loadProfile(file).id).toBe("float");

      writeFileSync(file, "  home\n");
      expect(loadProfile(file).id).toBe("home");

      writeFileSync(file, "does-not-exist");
      expect(loadProfile(file).id).toBe("home");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("ProfileSwitcher supports toggle, next/choose, direct switch, list, click-outside, and CSS styling", async () => {
    const messages: RuntimeMessage[] = [];
    const switched: string[] = [];

    setStylesheet("#profiles { border-radius: 18px; }");
    setProfileCss(PROFILES[1]!.css ?? "");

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
    expect(lastReply(messages, "list")?.output).toContain("  float — Float");

    await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["next"], requestId: "next" });
    await flush();
    const picker = lastCommit(messages)?.surfaces[0];
    expect(picker?.id).toBe("profiles");
    expect(picker?.surface?.radius).toBe(18);
    expect(picker?.surface?.background).toBe("#161822f2");
    const ringNode = findNode(picker?.root, (node) => node.type === "box" && node.borderColor === "#89b4fa");
    expect(ringNode).toBeDefined();

    await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["choose"], requestId: "choose" });
    await flush();
    expect(lastReply(messages, "choose")?.output).toBe("float");
    expect(switched).toEqual(["float"]);
    expect(lastCommit(messages)?.surfaces).toHaveLength(0);

    await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["toggle"], requestId: "open" });
    await flush();
    const reopened = lastCommit(messages)?.surfaces[0];
    await handleMessage({ type: "event", surfaceId: "profiles", handlerId: reopened!.surface!.onClickOutside! });
    await flush();
    expect(lastCommit(messages)?.surfaces).toHaveLength(0);
    expect(switched).toEqual(["float"]);

    await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["home"], requestId: "direct" });
    await flush();
    expect(lastReply(messages, "direct")?.output).toBe("home");
    expect(switched).toEqual(["float", "home"]);
  });

  test("ProfileSwitcher supports external open control and image preview paths", async () => {
    const messages: RuntimeMessage[] = [];
    let closed = 0;
    const customProfiles: Profile[] = [
      { id: "a", name: "Alpha", summary: "With image", components: [], preview: "/tmp/a.png" },
      { id: "b", name: "Beta", summary: "With icon", components: [], icon: "sparkles" },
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

    await handleMessage({ type: "event", surfaceId: "profiles", handlerId: surface!.surface!.onClickOutside! });
    await flush();
    expect(closed).toBe(1);
  });

  test("HomeBar and FloatBar mount cleanly, open Control Center, and FloatBar leaves the notch center empty", async () => {
    const homeMessages: RuntimeMessage[] = [];
    render(jsx(HomeBar, {}), (message) => homeMessages.push(message));
    await flush();
    const homeBar = lastCommit(homeMessages)?.surfaces[0];
    expect(homeBar?.id).toBe("home-bar");

    const trayButton = findNode(homeBar?.root, (node) => typeof node.onClick === "string");
    expect(trayButton).toBeDefined();
    await handleMessage({ type: "event", surfaceId: "home-bar", handlerId: trayButton!.onClick! });
    await flush();
    expect(lastCommit(homeMessages)?.surfaces.map((s) => s.id)).toEqual(["home-bar", "control-center"]);
    unmount();

    const floatMessages: RuntimeMessage[] = [];
    render(jsx(FloatBar, {}), (message) => floatMessages.push(message));
    await flush();
    const floatBar = lastCommit(floatMessages)?.surfaces[0];
    expect(floatBar?.id).toBe("float-bar");
    expect(floatBar?.root?.type).toBe("row");
    const rowChildren = floatBar?.root?.children ?? [];
    expect(rowChildren.some((child) => child.type === "spacer")).toBe(true);
    expect(rowChildren.length).toBe(4);

    const floatTray = findNode(floatBar?.root, (node) => typeof node.onClick === "string");
    expect(floatTray).toBeDefined();
    await handleMessage({ type: "event", surfaceId: "float-bar", handlerId: floatTray!.onClick! });
    await flush();
    expect(lastCommit(floatMessages)?.surfaces.map((s) => s.id)).toEqual(["float-bar", "control-center"]);
  });
});
