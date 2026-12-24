/** @jsxImportSource quickzsh */
import { existsSync, readdirSync, readFileSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, parse } from "node:path";
import { Button, Card, Column, Icon, Row, Spacer, Text, useInterval, useState } from "quickzsh";
import { openPath } from "./taskbar-apps";

const STARTING_COLOR = "#34d399";
const SHIPPED_THEMES = ["home", "float", "taskbar"];
const STATE_DIR = join(homedir(), "Library", "Application Support", "quickzsh");
const DOCS_URL = "https://github.com/1knth/quickzsh/blob/main/docs/GETTING_STARTED.md";
const TEXT_WIDTH = 330;

interface Progress {
  choseTheme: boolean;
  madeTheme: boolean;
  movedCard: boolean;
}

interface Step {
  title: string;
  text: string;
  done: boolean;
  action?: { label: string; run: () => void };
}

const GOOD_TO_KNOW = [
  ["folder", "Your files", "Everything is in ~/.config/quickzsh. Saving a file updates the screen. Deleting it removes what it drew."],
  ["paintpalette", "Themes", "Each file in themes/ is a theme, named after the file. Press Alt+P to switch. There is nothing to import."],
  ["square.on.square", "Widgets", "Each file in widgets/ is a widget. Widgets stay on screen in every theme."],
  ["arrow.up.left.square", "Position", "Use anchor to pick an edge or corner. For an exact spot, x and y count from the top-left of the screen."],
  ["dock.rectangle", "The Dock", "A bottom bar sits above the Dock. Auto-hide the Dock to put the bar on the edge."],
  ["macwindow", "Other windows", "To keep them off a bottom bar, allow QuickZsh in System Settings, Privacy & Security, Accessibility."],
  ["menubar.rectangle", "Menu bar icon", "Click it to switch themes, open your files, move windows, see the log or quit QuickZsh."],
  ["wrench.and.screwdriver", "Problems", "A card at the bottom right names the broken file. In Terminal, quickzsh doctor checks your setup."],
] as const;

function readProgress(configDir: string, widgetId: string): Progress {
  const themesDir = join(configDir, "themes");
  const positionsFile = join(STATE_DIR, "positions.json");
  return {
    choseTheme: existsSync(join(STATE_DIR, "active-theme")),
    madeTheme: existsSync(themesDir) && readdirSync(themesDir).some((entry) => isOwnTheme(themesDir, entry)),
    movedCard: existsSync(positionsFile) && widgetId in JSON.parse(readFileSync(positionsFile, "utf8")),
  };
}

function isOwnTheme(themesDir: string, entry: string): boolean {
  const { name, ext } = parse(entry);
  if (SHIPPED_THEMES.includes(name) || /^[._]/.test(entry)) return false;
  if (ext === "") return true;
  const taskbar = join(themesDir, "taskbar.tsx");
  const isUneditedCopy =
    existsSync(taskbar) && readFileSync(join(themesDir, entry), "utf8") === readFileSync(taskbar, "utf8");
  return !isUneditedCopy;
}

function StepRow({ step, open, color, onOpen }: { step: Step; open: boolean; color: string; onOpen: () => void }) {
  return (
    <Column
      align="start"
      gap={8}
      padding={10}
      radius={10}
      background={open ? "#ffffff12" : "clear"}
      hover={{ background: "#ffffff12" }}
      onClick={onOpen}
    >
      <Row align="center" gap={9} width={TEXT_WIDTH}>
        <Icon name={step.done ? "checkmark.circle.fill" : "circle"} size={14} color={step.done ? color : "faint"} />
        <Text size={13} weight="semibold" color={step.done && !open ? "dim" : "primary"}>
          {step.title}
        </Text>
      </Row>
      {open && (
        <Text size={12} color="dim" maxWidth={TEXT_WIDTH} maxLines={5}>
          {step.text}
        </Text>
      )}
      {open && step.action && <Button label={step.action.label} onClick={step.action.run} />}
    </Column>
  );
}

export function Welcome({ color, file }: { color: string; file: string }) {
  const widgetsDir = dirname(file);
  const configDir = dirname(widgetsDir);
  const { base, name: widgetId } = parse(file);

  const [progress, setProgress] = useState(() => readProgress(configDir, widgetId));
  const [openTitle, setOpenTitle] = useState("");
  const [skipped, setSkipped] = useState(false);
  useInterval(() => setProgress(readProgress(configDir, widgetId)), 1000);

  const steps: Step[] = [
    {
      title: "Switch themes",
      text: "Press Alt+P, choose a theme with the arrow keys, then press Return.",
      done: progress.choseTheme,
    },
    {
      title: "Change this card",
      text: `This card is a file: widgets/${base}. Open it, change the color to "#f472b6" and save. The card updates straight away.`,
      done: color !== STARTING_COLOR,
      action: { label: "Open the file", run: () => openPath("-t", file) },
    },
    {
      title: "Make your own theme",
      text: "In the themes folder, duplicate taskbar.tsx and name the copy mybar.tsx. Change its bar color to \"#2b1d3a\" and save. Then pick Mybar with Alt+P.",
      done: progress.madeTheme,
      action: { label: "Show the folder", run: () => openPath(join(configDir, "themes")) },
    },
    {
      title: "Move this card",
      text: "Click the QuickZsh icon in the menu bar and choose Edit Layout. Drag this card somewhere else, then click the blue bar at the bottom to finish.",
      done: progress.movedCard,
    },
    {
      title: "Delete this guide",
      text: `Move widgets/${base} to the Trash and this card goes away. Any theme or widget is removed the same way.`,
      done: false,
      action: { label: "Show the file", run: () => openPath("-R", file) },
    },
  ];
  const openStep = steps.find(({ title }) => title === openTitle) ?? steps.find(({ done }) => !done);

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
          {`Hiding renames ${base} to _${base}. Files that start with _ are off. Rename it back to see this again.`}
        </Text>
        <Row align="center" gap={8}>
          <Button label="Back" onClick={() => setSkipped(false)} />
          <Button label="Full guide" onClick={() => openPath(DOCS_URL)} />
          <Spacer />
          <Button label="Hide" active tint={color} onClick={() => renameSync(file, join(widgetsDir, `_${base}`))} />
        </Row>
      </Card>
    );
  }

  return (
    <Card at="right" title="Welcome to QuickZsh" icon="hand.wave" accent={color} gap={6} padding={18}>
      <Text size={12} color="dim">
        Learn how it works by doing it once.
      </Text>
      {steps.map((step) => (
        <StepRow
          key={step.title}
          step={step}
          open={step === openStep}
          color={color}
          onOpen={() => setOpenTitle(step.title)}
        />
      ))}
      <Row align="center">
        <Text size={11} color="faint">
          {`${steps.filter(({ done }) => done).length} of ${steps.length} done`}
        </Text>
        <Spacer />
        <Button label="Skip" onClick={() => setSkipped(true)} />
      </Row>
    </Card>
  );
}
