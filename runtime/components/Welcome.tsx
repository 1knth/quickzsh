/** @jsxImportSource quickzsh */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, parse } from "node:path";
import { Box, Button, Column, Icon, Image, Row, Spacer, Stack, Text } from "../primitives";
import { useEffect, useInterval, useRef, useState } from "../reconciler";
import {
  chooseWindowManager,
  getWindowManager,
  listWindowManagers,
  readWindowManagerPreference,
  refreshWindowManagerRegistry,
  useWindowManager,
} from "../wm";
import { Card } from "./Kit";
import { selectTheme } from "./Themes";

const WIDGET_NAME = "myclock";
const WIDGET_COLOR = 'color="#34d399"';
const SHIPPED_THEMES = [
  "home",
  "float",
  "taskbar",
  "winter-2017",
  "workspace-dock",
  "windows-10",
  "windows-11",
  "gruvbox",
  "rose-pine",
];
const STATE_DIR = join(homedir(), "Library", "Application Support", "quickzsh");
const DOCS_URL = "https://github.com/1knth/quickzsh/blob/main/docs/GETTING_STARTED.md";
const RING_DOWNLOAD_URL = "https://github.com/1knth/ring-wm/releases/latest";
const AEROSPACE_INSTALL_URL = "https://nikitabobko.github.io/AeroSpace/guide#installation";
const YABAI_INSTALL_URL = "https://github.com/koekeishiya/yabai/wiki/Installing-yabai-(latest-release)";
const PRIVACY_SETTINGS = "x-apple.systempreferences:com.apple.preference.security";
const TEXT_WIDTH = 400;
const NUMBER_WIDTH = 17;
const PICTURE_HEIGHT = 260;
const DETAIL_HEIGHT = 524;
const STEP_WIDTH = 196;

type WindowManagerChoice = "ring" | "aerospace" | "yabai" | "none";

interface Progress {
  choseTheme: boolean;
  madeTheme: boolean;
  widgetExists: boolean;
  changedWidget: boolean;
  movedWidget: boolean;
  hasSingleFileTaskbar: boolean;
  addedSkill: boolean;
  savedWm: string | null;
}

interface Instruction {
  text: string;
  button?: { label: string; run: () => void };
  copy?: string;
  replaces?: string;
  highlighted?: boolean;
}

interface StepChoice {
  id: string;
  label: string;
  active: boolean;
  onSelect: () => void;
}

interface Step {
  title: string;
  picture: string;
  about?: string;
  choices?: StepChoice[];
  instructions: Instruction[];
  done: boolean;
}

const GOOD_TO_KNOW = [
  ["folder", "Your files", "Everything is in ~/.config/quickzsh. Saving a file updates the screen. Deleting it removes what it drew."],
  ["paintpalette", "Themes", "Each folder in themes/ owns its index.tsx and components/. Press Alt+P to switch. Single .tsx files work too."],
  ["square.on.square", "Widgets", "Each file in widgets/ is a widget. Widgets stay on screen in every theme."],
  ["arrow.up.left.square", "Position", "Use anchor to pick an edge or corner. For an exact spot, x and y count from the top-left of the screen."],
  ["dock.rectangle", "The Dock", "A bottom bar sits above the Dock. Auto-hide the Dock to put the bar on the edge."],
  ["macwindow", "Other windows", "To keep them off a bottom bar, allow QuickZsh in System Settings, Privacy & Security, Accessibility."],
  ["menubar.rectangle", "Menu bar icon", "Click it to switch themes or window managers, open your files, move windows, see the log or quit QuickZsh."],
  ["rectangle.split.2x1", "Window manager", "Optional. With Ring, AeroSpace or yabai running, bars list your workspaces and windows, and Workspace dock joins the themes."],
  ["sparkles", "Your agent", "Ask Claude Code, Codex or another agent for a change. Run quickzsh skill in Terminal to teach it how."],
  ["wrench.and.screwdriver", "Problems", "A card at the bottom right names the broken file. In Terminal, quickzsh doctor checks your setup."],
] as const;

function openPath(...paths: string[]) {
  Bun.spawn(["open", ...paths]);
}

function hasSavedPosition(positionsFile: string, name: string): boolean {
  if (!existsSync(positionsFile)) return false;
  try {
    const parsed = JSON.parse(readFileSync(positionsFile, "utf8"));
    return Boolean(parsed && typeof parsed === "object" && name in parsed);
  } catch {
    return false;
  }
}

function readProgress(configDir: string, stateDir: string): Progress {
  const themesDir = join(configDir, "themes");
  const widgetFile = join(configDir, "widgets", `${WIDGET_NAME}.tsx`);
  const widgetExists = existsSync(widgetFile);
  const positionsFile = join(stateDir, "positions.json");
  return {
    choseTheme: existsSync(join(stateDir, "active-theme")),
    madeTheme: existsSync(themesDir) && readdirSync(themesDir).some((entry) => isOwnTheme(themesDir, entry)),
    widgetExists,
    changedWidget: widgetExists && !readFileSync(widgetFile, "utf8").includes(WIDGET_COLOR),
    movedWidget: hasSavedPosition(positionsFile, WIDGET_NAME),
    hasSingleFileTaskbar: existsSync(join(themesDir, "taskbar.tsx")),
    addedSkill: existsSync(join(homedir(), ".claude", "skills", "quickzsh", "SKILL.md")),
    savedWm: readWindowManagerPreference(join(stateDir, "active-wm")),
  };
}

function listFiles(dir: string, prefix = ""): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...listFiles(full, rel));
    else files.push(rel);
  }
  return files.sort();
}

function folderMatches(dirA: string, dirB: string): boolean {
  if (!existsSync(dirB) || !statSync(dirB).isDirectory()) return false;
  const filesA = listFiles(dirA);
  const filesB = listFiles(dirB);
  if (filesA.length !== filesB.length) return false;
  return filesA.every(
    (rel, index) =>
      rel === filesB[index] && readFileSync(join(dirA, rel), "utf8") === readFileSync(join(dirB, rel), "utf8"),
  );
}

function isOwnTheme(themesDir: string, entry: string): boolean {
  const { name } = parse(entry);
  if (SHIPPED_THEMES.includes(name) || /^[._]/.test(entry)) return false;
  const entryPath = join(themesDir, entry);
  if (statSync(entryPath).isDirectory()) {
    const hasIndex = readdirSync(entryPath).some((file) => /^index\.[jt]sx?$/.test(file));
    if (!hasIndex) return false;
    return !SHIPPED_THEMES.some((shipped) => folderMatches(entryPath, join(themesDir, shipped)));
  }
  if (!/\.[jt]sx?$/.test(entry)) return false;
  return !SHIPPED_THEMES.some((shipped) => {
    const shippedFile = join(themesDir, `${shipped}.tsx`);
    return existsSync(shippedFile) && readFileSync(entryPath, "utf8") === readFileSync(shippedFile, "utf8");
  });
}

function isEditingLayout(): boolean {
  return Bun.spawnSync(["quickzsh", "status"]).stdout.toString().includes("edit=on");
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    Bun.spawn(["pbcopy"], { stdin: new Blob([text]) });
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };
  return <Button label={copied ? "Copied" : "Copy"} width={64} onClick={copy} />;
}

function LineChange({ before, after }: { before: string; after: string }) {
  return (
    <Column width={TEXT_WIDTH - NUMBER_WIDTH} radius={8} background="#1b1c21" clip>
      <Row paddingX={10} paddingY={7}>
        <Stack align="stretch">
          <Text size={12} color="#8b8f99" monospace>
            {before}
          </Text>
          <Box height={1} background="#8b8f99" />
        </Stack>
      </Row>
      <Row paddingX={10} paddingY={7} background="#34d3991f">
        <Text size={12} monospace>
          {after}
        </Text>
      </Row>
    </Column>
  );
}

function InstructionRow({ number, instruction, color }: { number: number; instruction: Instruction; color: string }) {
  const { text, button, copy, replaces, highlighted } = instruction;
  return (
    <Column align="end" gap={8}>
      <Row align="center" width={TEXT_WIDTH} height={24}>
        <Text size={12} weight="semibold" color="faint" width={NUMBER_WIDTH}>
          {number}
        </Text>
        <Text size={12} color={highlighted ? color : "dim"} weight={highlighted ? "semibold" : "regular"}>
          {text}
        </Text>
        <Spacer />
        {button && <Button label={button.label} width={64} onClick={button.run} />}
        {copy && <CopyButton text={copy} />}
      </Row>
      {copy && replaces && <LineChange before={replaces} after={copy} />}
    </Column>
  );
}

function StepRow({ step, open, color, onOpen }: { step: Step; open: boolean; color: string; onOpen: () => void }) {
  return (
    <Row
      align="center"
      gap={9}
      width={STEP_WIDTH}
      height={34}
      paddingX={10}
      radius={8}
      background={open ? "#ffffff17" : "clear"}
      hover={{ background: "#ffffff17" }}
      onClick={onOpen}
    >
      <Icon name={step.done ? "checkmark.circle.fill" : "circle"} size={14} color={step.done ? color : "faint"} />
      <Text size={13} weight="semibold" color={step.done && !open ? "dim" : "primary"}>
        {step.title}
      </Text>
    </Row>
  );
}

function StepDetail({ step, color }: { step: Step; color: string }) {
  return (
    <Column width={TEXT_WIDTH} height={DETAIL_HEIGHT} gap={8}>
      <Image src={join(import.meta.dir, "welcome", step.picture)} width={TEXT_WIDTH} height={PICTURE_HEIGHT} radius={10} />
      {step.choices && (
        <Row width={TEXT_WIDTH} gap={6}>
          {step.choices.map((choice) => (
            <Button
              key={choice.id}
              label={choice.label}
              active={choice.active}
              tint={choice.active ? color : undefined}
              onClick={choice.onSelect}
            />
          ))}
        </Row>
      )}
      {step.about && (
        <Text size={12} color="dim" maxWidth={TEXT_WIDTH} maxLines={3}>
          {step.about}
        </Text>
      )}
      {step.instructions.map((instruction, index) => (
        <InstructionRow key={index} number={index + 1} instruction={instruction} color={color} />
      ))}
    </Column>
  );
}

function windowManagerGuide(
  choice: WindowManagerChoice,
  installed: boolean,
): { about: string; instructions: Instruction[] } {
  if (choice === "aerospace") {
    return {
      about: "AeroSpace tiles windows with i3-style workspaces. QuickZsh connects to it automatically once installed.",
      instructions: [
        ...(installed
          ? [{ text: "Open AeroSpace to connect", button: { label: "Open", run: () => openPath("-a", "AeroSpace") } }]
          : [
              {
                text: "Download AeroSpace from its install page",
                button: { label: "Visit", run: () => openPath(AEROSPACE_INSTALL_URL) },
              },
              { text: "Open AeroSpace, and QuickZsh connects automatically" },
            ]),
        {
          text: "Optional: instant updates in ~/.aerospace.toml",
          copy: 'exec-on-workspace-change = ["/bin/sh", "-c", "$HOME/.local/bin/quickzsh ctl wm refresh"]',
        },
        { text: "Press Alt+P and choose Workspace dock" },
      ],
    };
  }
  if (choice === "yabai") {
    return {
      about: "yabai tiles macOS Spaces and stacks windows. QuickZsh connects to it automatically once running.",
      instructions: [
        ...(installed
          ? [{ text: "Start the yabai service", copy: "yabai --start-service" }]
          : [
              {
                text: "Follow the yabai install guide",
                button: { label: "Visit", run: () => openPath(YABAI_INSTALL_URL) },
              },
              { text: "Start yabai, and QuickZsh connects automatically" },
            ]),
        {
          text: "Optional: instant updates on space change",
          copy: 'yabai -m signal --add event=space_changed action="$HOME/.local/bin/quickzsh ctl wm refresh"',
        },
        { text: "Press Alt+P and choose Workspace dock" },
      ],
    };
  }
  if (choice === "none") {
    return {
      about:
        "QuickZsh works on its own with the Taskbar theme. Workspace buttons stay hidden, and you can enable a window manager later from the menu bar icon.",
      instructions: [
        {
          text: "Allow QuickZsh under Accessibility for bottom bars",
          button: { label: "Open", run: () => openPath(`${PRIVACY_SETTINGS}?Privacy_Accessibility`) },
        },
        { text: "Switch anytime from Window Manager in the menu bar" },
        {
          text: "Using a different WM? Connect it in shell.tsx",
          button: { label: "How", run: () => openPath(`${DOCS_URL}#add-a-window-manager`) },
        },
      ],
    };
  }
  return {
    about: "Ring is a free macOS 15+ app that tiles your windows. Bars list workspaces and Workspace dock joins the themes.",
    instructions: [
      ...(installed
        ? [{ text: "Open Ring to connect", button: { label: "Open", run: () => openPath("-a", "Ring") } }]
        : [
            {
              text: "Download Ring and drag it to Applications",
              button: { label: "Visit", run: () => openPath(RING_DOWNLOAD_URL) },
            },
            {
              text: "Open Ring, then click Open Anyway if blocked",
              button: { label: "Open", run: () => openPath(`${PRIVACY_SETTINGS}?Security`) },
            },
          ]),
      { text: "Turn on Ring under Accessibility", button: { label: "Open", run: () => openPath(`${PRIVACY_SETTINGS}?Privacy_Accessibility`) } },
      { text: "Press Alt+P and choose Workspace dock" },
    ],
  };
}

function initialWmChoice(saved: string | null, detectedId: string | null): WindowManagerChoice {
  if (saved === "ring" || saved === "aerospace" || saved === "yabai" || saved === "none") return saved;
  if (detectedId === "ring" || detectedId === "aerospace" || detectedId === "yabai") return detectedId;
  return "ring";
}

export function Welcome({
  color,
  file,
  stateDir = STATE_DIR,
}: {
  color: string;
  file: string;
  stateDir?: string;
}) {
  const widgetsDir = dirname(file);
  const configDir = dirname(widgetsDir);
  const { base } = parse(file);
  const widgetFile = join(widgetsDir, `${WIDGET_NAME}.tsx`);

  const [progress, setProgress] = useState(() => readProgress(configDir, stateDir));
  const [editing, setEditing] = useState(() => progress.movedWidget && isEditingLayout());
  const [openTitle, setOpenTitle] = useState("");
  const [skipped, setSkipped] = useState(false);
  const windowManager = useWindowManager();
  const wmStateFile = join(stateDir, "active-wm");
  const [wmChoice, setWmChoice] = useState<WindowManagerChoice>(() =>
    initialWmChoice(progress.savedWm, windowManager.id),
  );
  const installedWms = useRef(
    listWindowManagers()
      .filter((connector) => connector.isAvailable())
      .map((connector) => connector.id)
      .join(","),
  );
  const placedWidget = progress.movedWidget && !editing;
  const taskbarSource = progress.hasSingleFileTaskbar ? "taskbar.tsx" : "the taskbar folder";
  const copiedTaskbar = progress.hasSingleFileTaskbar ? "mybar.tsx" : "mybar";
  const copiedTaskbarFile = progress.hasSingleFileTaskbar ? "mybar.tsx" : "mybar/index.tsx";
  const close = () => renameSync(file, join(widgetsDir, `_${base}`));

  useEffect(() => {
    const external = progress.savedWm ?? windowManager.id;
    if (external === "ring" || external === "aerospace" || external === "yabai" || external === "none") {
      setWmChoice(external);
    }
  }, [progress.savedWm, windowManager.id]);

  const selectWm = (choice: WindowManagerChoice) => {
    setWmChoice(choice);
    if (choice === "none") {
      chooseWindowManager("none", wmStateFile);
      const hasTaskbar =
        existsSync(join(configDir, "themes", "taskbar")) || existsSync(join(configDir, "themes", "taskbar.tsx"));
      if (hasTaskbar && !selectTheme("taskbar")) {
        mkdirSync(stateDir, { recursive: true });
        writeFileSync(join(stateDir, "active-theme"), "taskbar");
      }
      setProgress((current) => ({ ...current, savedWm: "none" }));
      return;
    }
    if (getWindowManager(choice)?.isAvailable()) {
      chooseWindowManager(choice, wmStateFile);
      setProgress((current) => ({ ...current, savedWm: choice }));
    }
  };
  const wmInstalled = wmChoice !== "none" && Boolean(getWindowManager(wmChoice)?.isAvailable());
  const wmGuide = windowManagerGuide(wmChoice, wmInstalled);
  const wmChoices: StepChoice[] = (
    [
      ["ring", "Ring"],
      ["aerospace", "AeroSpace"],
      ["yabai", "yabai"],
      ["none", "No WM"],
    ] as const
  ).map(([id, label]) => ({
    id,
    label,
    active: wmChoice === id,
    onSelect: () => selectWm(id),
  }));
  useInterval(() => {
    const next = readProgress(configDir, stateDir);
    if (next.movedWidget && !placedWidget) setEditing(isEditingLayout());
    const availableNow = listWindowManagers()
      .filter((connector) => connector.isAvailable())
      .map((connector) => connector.id)
      .join(",");
    if (availableNow !== installedWms.current) {
      installedWms.current = availableNow;
      refreshWindowManagerRegistry();
    }
    setProgress(next);
  }, 1000);

  const steps: Step[] = [
    {
      title: "Switch themes",
      picture: "themes.gif",
      instructions: [
        { text: "Press Alt+P (⌥P)" },
        { text: "Choose a theme with the arrow keys" },
        { text: "Press Return" },
      ],
      done: progress.choseTheme,
    },
    {
      title: "Make a widget",
      picture: "widget.gif",
      instructions: [
        {
          text: "Create a small clock at the top right",
          button: { label: "Create", run: () => Bun.spawn(["quickzsh", "new", WIDGET_NAME]) },
        },
        { text: "Open its file", button: { label: "Open", run: () => openPath("-t", widgetFile) } },
        { text: "Replace the crossed-out part", replaces: WIDGET_COLOR, copy: 'color="#f472b6"' },
        { text: "Save, and the clock's icon turns pink" },
      ],
      done: progress.changedWidget || progress.movedWidget,
    },
    {
      title: "Make your own theme",
      picture: "own-theme.gif",
      instructions: [
        {
          text: "Open the themes folder",
          button: { label: "Open", run: () => openPath(join(configDir, "themes")) },
        },
        { text: `Duplicate ${taskbarSource}` },
        { text: `Name the copy ${copiedTaskbar}`, copy: copiedTaskbar },
        {
          text: `Open ${copiedTaskbarFile}`,
          button: {
            label: "Open",
            run: () => {
              const indexFile = join(configDir, "themes", copiedTaskbarFile);
              openPath(...(existsSync(indexFile) ? ["-t", indexFile] : [join(configDir, "themes")]));
            },
          },
        },
        {
          text: "Replace the crossed-out line",
          replaces: 'bar: "#17181cf5",',
          copy: 'bar: "#2b1d3a",',
        },
        { text: "Save, then press Alt+P and choose Mybar" },
      ],
      done: progress.madeTheme,
    },
    {
      title: "Or just ask your agent",
      picture: "agent.gif",
      about: "Claude Code, Codex and other agents can make themes, add widgets and change anything here for you.",
      instructions: [
        {
          text: "Add the QuickZsh skill to your agents",
          button: { label: progress.addedSkill ? "Added" : "Add", run: () => Bun.spawn(["quickzsh", "skill"]) },
        },
        { text: "Open your agent, for example claude or codex" },
        { text: "Ask for what you want, such as this theme", copy: "Make me a Nord theme with a slim bar along the top" },
        { text: "Press Alt+P and choose it" },
      ],
      done: progress.madeTheme,
    },
    {
      title: "Edit the layout",
      picture: "layout.gif",
      instructions: [
        {
          text: "Turn on Edit Layout",
          button: { label: "Turn on", run: () => Bun.spawn(["quickzsh", "edit", "on"]) },
        },
        { text: "Drag the clock somewhere else" },
        { text: "To put it back, drop it on its default spot" },
        { text: "Hold Option (⌥) while dragging to turn off snapping" },
        { text: "Click the darkened screen or press Esc to finish", highlighted: editing },
        { text: "Next time, use the QuickZsh icon in the menu bar" },
      ],
      done: placedWidget,
    },
    {
      title: "Window manager",
      picture: "window-manager.gif",
      about: wmGuide.about,
      choices: wmChoices,
      instructions: wmGuide.instructions,
      done: progress.savedWm === "none" || windowManager.connected,
    },
    {
      title: "Delete a widget",
      picture: "delete.gif",
      instructions: [
        { text: "Show the clock's file", button: { label: "Show", run: () => openPath("-R", widgetFile) } },
        { text: "Move it to the Trash, and the clock goes away" },
        { text: "Finished? Close this guide", button: { label: "Close", run: close } },
      ],
      done: progress.movedWidget && !progress.widgetExists,
    },
  ];
  const openStep = steps.find(({ title }) => title === openTitle) ?? steps.find(({ done }) => !done) ?? steps.at(-1)!;

  if (skipped) {
    return (
      <Card at="right" title="Good to know" icon="lightbulb" accent={color} gap={12} padding={18}>
        {GOOD_TO_KNOW.map(([icon, title, text]) => (
          <Row key={title} align="start" gap={10}>
            <Icon name={icon} width={20} size={13} color={color} />
            <Column gap={2}>
              <Text size={12} weight="semibold">
                {title}
              </Text>
              <Text size={12} color="dim" maxWidth={TEXT_WIDTH} maxLines={3}>
                {text}
              </Text>
            </Column>
          </Row>
        ))}
        <Text size={11} color="dim" maxWidth={TEXT_WIDTH + 30} maxLines={2}>
          {`Closing renames ${base} to _${base}. Files that start with _ are off. Rename it back to see this again.`}
        </Text>
        <Row align="center" gap={8}>
          <Button label="Back" onClick={() => setSkipped(false)} />
          <Button label="Full guide" onClick={() => openPath(DOCS_URL)} />
          <Spacer />
          <Button label="Close" active tint={color} onClick={close} />
        </Row>
      </Card>
    );
  }

  return (
    <Card
      at="right"
      title="Welcome to QuickZsh"
      subtitle={`This card is a widget. Its file is widgets/${base}`}
      icon="hand.wave"
      accent={color}
      gap={14}
      padding={18}
    >
      <Row gap={18}>
        <Column width={STEP_WIDTH} height={DETAIL_HEIGHT} gap={2}>
          {steps.map((step) => (
            <StepRow
              key={step.title}
              step={step}
              open={step === openStep}
              color={color}
              onOpen={() => setOpenTitle(step.title)}
            />
          ))}
          <Spacer />
          <Row align="center" width={STEP_WIDTH} paddingX={10}>
            <Text size={11} color="faint">
              {`${steps.filter(({ done }) => done).length} of ${steps.length} done`}
            </Text>
            <Spacer />
            <Button label="Skip" onClick={() => setSkipped(true)} />
          </Row>
        </Column>
        <StepDetail key={openStep.title} step={openStep} color={color} />
      </Row>
    </Card>
  );
}
