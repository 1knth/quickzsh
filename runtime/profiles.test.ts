import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FloatBar } from "../examples/profiles/FloatBar";
import { HomeBar } from "../examples/profiles/HomeBar";
import { PROFILES } from "../examples/profiles";
import { Taskbar } from "../examples/profiles/Taskbar";
import { mergeApps } from "../examples/profiles/taskbar-apps";
import {
  getThemeVar,
  handleMessage,
  loadProfile,
  ProfileSwitcher,
  render,
  saveProfile,
  setBaseCss,
  setProfileCss,
  setStylesheet,
  setWindowManager,
  unmount,
  useProfile,
  type Profile,
  type RunningAppSnapshot,
  type RuntimeMessage,
  type UINode,
} from "./index";
import { jsx } from "./jsx-runtime";

afterEach(() => {
  unmount();
  setWindowManager(null);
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
  test("ships three complete profiles (home, float and taskbar) with themes and previews", () => {
    expect(PROFILES.map((profile) => profile.id)).toEqual(["home", "float", "taskbar"]);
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
      expect(loadProfile(PROFILES, file).id).toBe("home");

      const floatProfile = PROFILES.find((profile) => profile.id === "float")!;
      saveProfile(floatProfile, file);
      expect(loadProfile(PROFILES, file).id).toBe("float");

      writeFileSync(file, "  home\n");
      expect(loadProfile(PROFILES, file).id).toBe("home");

      writeFileSync(file, "does-not-exist");
      expect(loadProfile(PROFILES, file).id).toBe("home");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("built-in ProfileSwitcher and useProfile work out of the box with neutral defaults and CSS overrides", async () => {
    const dir = mkdtempSync(join(tmpdir(), "quickzsh-useprofile-test-"));
    const activeFile = join(dir, "active-profile");
    const messages: RuntimeMessage[] = [];
    const switched: string[] = [];

    try {
      setStylesheet("#profiles { border-radius: 18px; }");

      function Harness() {
        const [current, switchTo] = useProfile(PROFILES, activeFile);
        return jsx(ProfileSwitcher, {
          profiles: PROFILES,
          current,
          onSwitch: (next) => {
            switched.push(next.id);
            switchTo(next);
          },
        });
      }

      render(jsx(Harness, {}), (message) => messages.push(message));
      await flush();
      expect(lastCommit(messages)?.surfaces).toHaveLength(0);
      expect(getThemeVar("--accent", "")).toBe("#7fb8a0");

      await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["list"], requestId: "list" });
      await flush();
      expect(lastReply(messages, "list")?.output).toContain("* home — Home");
      expect(lastReply(messages, "list")?.output).toContain("  float — Float");

      await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["next"], requestId: "next" });
      await flush();
      const picker = lastCommit(messages)?.surfaces[0];
      expect(picker?.id).toBe("profiles");
      expect(picker?.surface?.radius).toBe(18);
      expect(picker?.surface?.background).toBe("#131b1cf2");

      await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["choose"], requestId: "choose" });
      await flush();
      expect(lastReply(messages, "choose")?.output).toBe("float");
      expect(switched).toEqual(["float"]);
      expect(getThemeVar("--accent", "")).toBe("#89b4fa");
      expect(loadProfile(PROFILES, activeFile).id).toBe("float");
      expect(lastCommit(messages)?.surfaces).toHaveLength(0);

      await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["toggle"], requestId: "open" });
      await flush();
      const reopened = lastCommit(messages)?.surfaces[0];
      expect(reopened?.surface?.background).toBe("#111318f2");
      await handleMessage({ type: "event", surfaceId: "profiles", handlerId: reopened!.surface!.onClickOutside! });
      await flush();
      expect(lastCommit(messages)?.surfaces).toHaveLength(0);
      expect(switched).toEqual(["float"]);

      await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["home"], requestId: "direct" });
      await flush();
      expect(lastReply(messages, "direct")?.output).toBe("home");
      expect(switched).toEqual(["float", "home"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("the picker opens on its hotkey and holds its own keys only while open", async () => {
    const messages: RuntimeMessage[] = [];
    const switched: string[] = [];
    render(
      jsx(ProfileSwitcher, {
        profiles: PROFILES,
        current: PROFILES[0]!,
        onSwitch: (next) => switched.push(next.id),
        hotkey: "alt+p",
      }),
      (message) => messages.push(message),
    );
    await flush();
    const held = () => messages.findLast((message) => message.type === "hotkeys");
    const press = async (hotkey: string) => {
      await handleMessage({ type: "hotkey", hotkey });
      await flush();
    };
    expect(held()).toEqual({ type: "hotkeys", hotkeys: ["alt+p"] });

    await press("alt+p");
    expect(lastCommit(messages)?.surfaces[0]?.id).toBe("profiles");
    expect(held()).toEqual({ type: "hotkeys", hotkeys: ["alt+p", "escape", "h", "l", "left", "return", "right"] });

    await press("right");
    await press("return");
    expect(switched).toEqual(["float"]);
    expect(held()).toEqual({ type: "hotkeys", hotkeys: ["alt+p"] });

    await press("alt+p");
    await press("escape");
    expect(lastCommit(messages)?.surfaces).toHaveLength(0);
    expect(switched).toEqual(["float"]);
  });

  test("neutral ProfileSwitcher renders clean defaults with zero profile CSS and supports external open control", async () => {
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
    expect(surface?.surface?.background).toBe("#16181cf0");
    expect(surface?.surface?.radius).toBe(24);
    expect(findNode(surface?.root, (node) => node.type === "image" && node.src === "/tmp/a.png")).toBeDefined();
    expect(findNode(surface?.root, (node) => node.type === "icon" && node.name === "sparkles")).toBeDefined();

    const cards = surface?.root?.children ?? [];
    expect(cards).toHaveLength(2);
    const firstPreview = cards[0]?.children?.[0];
    const secondPreview = cards[1]?.children?.[0];
    expect(firstPreview?.children?.[0]?.type).toBe("image");
    expect(firstPreview?.children?.[1]?.borderWidth).toBe(2);
    expect(firstPreview?.children?.[1]?.opacity).toBe(1);
    expect(firstPreview?.children?.[1]?.scale).toBe(1);
    expect(firstPreview?.scale).toBe(1);
    expect(secondPreview?.children?.[1]?.opacity).toBe(0);
    expect(secondPreview?.children?.[1]?.scale).toBe(0.95);
    expect(secondPreview?.scale).toBe(0.965);

    await handleMessage({ type: "ctl", surfaceId: "profiles", args: ["next"], requestId: "step" });
    await flush();
    const afterNext = lastCommit(messages)?.surfaces[0];
    const nextCards = afterNext?.root?.children ?? [];
    expect(nextCards[0]?.children?.[0]?.children?.[1]?.opacity).toBe(0);
    expect(nextCards[1]?.children?.[0]?.children?.[1]?.opacity).toBe(1);
    expect(nextCards[1]?.children?.[0]?.scale).toBe(1);

    await handleMessage({ type: "event", surfaceId: "profiles", handlerId: surface!.surface!.onClickOutside! });
    await flush();
    expect(closed).toBe(1);
  });

  test("HomeBar and FloatBar mount cleanly, open Control Center, and FloatBar leaves the notch center empty", async () => {
    setWindowManager("none");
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
    expect(floatBar?.surface?.y).toBe(0);
    expect(floatBar?.surface?.level).toBe("above-menu");
    expect(floatBar?.surface?.showInFullscreen).toBe(false);
    expect(floatBar?.root?.type).toBe("stack");
    const rowChildren = floatBar?.root?.children?.[0]?.children ?? [];
    expect(rowChildren.some((child) => child.type === "spacer")).toBe(true);
    expect(rowChildren.length).toBe(4);

    const floatTray = findNode(floatBar?.root, (node) => typeof node.onClick === "string");
    expect(floatTray).toBeDefined();
    await handleMessage({ type: "event", surfaceId: "float-bar", handlerId: floatTray!.onClick! });
    await flush();
    expect(lastCommit(floatMessages)?.surfaces.map((s) => s.id)).toEqual(["float-bar", "control-center"]);
  });
});

describe("taskbar", () => {
  const window = { id: 7, title: "Draft", focused: true, minimized: false, fullscreen: false };
  const notes: RunningAppSnapshot = {
    pid: 42,
    name: "Test Notes",
    path: "/Apps/Test Notes.app",
    active: true,
    hidden: false,
    windows: [window],
  };

  test("keeps pins in order and appends other running apps", () => {
    const preview = { ...notes, pid: 43, name: "Preview", path: "/Cryptex/Preview.app" };
    const apps = mergeApps(["/Apps/Mail.app", "/Apps/Preview.app"], [notes, preview]);
    expect(apps.map(({ name, pinned, running }) => [name, pinned, running?.pid])).toEqual([
      ["Mail", true, undefined],
      ["Preview", true, 43],
      ["Test Notes", false, 42],
    ]);
  });

  async function clickNotes(app: RunningAppSnapshot) {
    setWindowManager("none");
    const messages: RuntimeMessage[] = [];
    render(jsx(Taskbar, {}), (message) => messages.push(message));
    await flush();
    await handleMessage({ type: "system", topic: "windows", data: { windows: { trusted: true, apps: [app] } } });
    await flush();
    const bar = lastCommit(messages)!.surfaces.find((surface) => surface.id === "taskbar")!;
    expect(bar.surface).toMatchObject({ replacesDock: false, reserveSpace: true, screen: "primary" });
    const button = findNode(bar.root, (node) => !!node.onRightClick && !!findNode(node, (child) => child.src === app.path))!;
    await handleMessage({ type: "event", handlerId: button.onClick });
    await flush();
    return { messages, button };
  }

  test("clicking minimizes the active window and focuses an inactive one", async () => {
    const active = await clickNotes(notes);
    expect(active.messages).toContainEqual({ type: "window", action: "minimize", windowId: 7 });
    const inactive = await clickNotes({ ...notes, active: false });
    expect(inactive.messages).toContainEqual({ type: "window", action: "focus", windowId: 7 });
  });

  test("right-clicking opens a menu that places the window", async () => {
    const { messages, button } = await clickNotes(notes);
    await handleMessage({ type: "event", handlerId: button.onRightClick });
    await flush();
    const menu = lastCommit(messages)!.surfaces.find((surface) => surface.id === "taskbar-menu")!;
    const leftHalf = findNode(
      menu.root,
      (node) => !!node.onClick && node.children?.[0]?.name === "rectangle.lefthalf.filled",
    )!;
    await handleMessage({ type: "event", handlerId: leftHalf.onClick });
    expect(messages).toContainEqual({ type: "window", action: "place", windowId: 7, frame: [0, 0, 0.5, 1] });
  });

  test("the right-click menu outlives the hover timers and quits the app", async () => {
    const { messages, button } = await clickNotes(notes);
    await handleMessage({ type: "event", handlerId: button.onHoverStart });
    await Bun.sleep(400);
    expect(lastCommit(messages)!.surfaces.some((surface) => surface.id === "taskbar-windows")).toBe(true);
    await handleMessage({ type: "event", handlerId: button.onRightClick });
    await handleMessage({ type: "event", handlerId: button.onHoverEnd });
    await Bun.sleep(400);
    const menu = lastCommit(messages)!.surfaces.find((surface) => surface.id === "taskbar-menu")!;
    const quit = findNode(menu.root, (node) => !!node.onClick && node.children?.[0]?.name === "power")!;
    await handleMessage({ type: "event", handlerId: quit.onClick });
    expect(messages).toContainEqual({ type: "window", action: "quit", pid: 42 });
  });
});
