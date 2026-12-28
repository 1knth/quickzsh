/** @jsxImportSource quickzsh */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { setBaseCss, setThemeCss } from "../css";
import { jsx, type Child, type ComponentFn } from "../jsx-runtime";
import { Box, Column, Icon, Image, Row, Stack, Surface, Text } from "../primitives";
import { createContext, setMenuBar, useControl, useEffect, useHotkeys, useRef, useScreen, useState } from "../reconciler";
import { WidgetProblem } from "../widgets";
import { getWindowManager, subscribeWindowManagerRegistry } from "../wm";
import { Pill } from "./Kit";

export const ThemePreviewContext = createContext<{ id: string; previewsDir: string } | null>(null);

export const CARD_WIDTH = 260;
export const PREVIEW_HEIGHT = 150;
const PADDING = 20;
const GAP = 16;
const OUTLINE = 5;
const STATE_DIR = join(homedir(), "Library", "Application Support", "quickzsh");
const ACTIVE_FILE = join(STATE_DIR, "active-theme");

const PICKER_CSS = `
#themes {
  background: #16181cf0;
  border-color: #ffffff24;
  border-width: 1px;
  border-radius: 24px;
  blur: hud;
  shadow: true;
}
#themes .card {
  background: #1e2128;
  border-color: #ffffff14;
  border-width: 1px;
  border-radius: 10px;
}
#themes .ring {
  border-color: #f2f4f8;
  border-width: 2px;
  border-radius: 15px;
}
#themes .name {
  color: #f2f4f8;
}
#themes .summary {
  color: #9aa3b2;
}
#themes .check {
  color: var(--accent, #f2f4f8);
}
`;

export interface Theme {
  id: string;
  Component: ComponentFn;
  summary?: string;
  preview?: string | Child;
  css?: string;
  available?: boolean | (() => boolean);
}

export interface ThemeProblem {
  id: string;
  problem: string;
}

let installedThemes: Theme[] = [];
let themeProblems: ThemeProblem[] = [];
let activeThemeSwitcher: { current: (id: string) => boolean } | null = null;

export function selectTheme(id: string): boolean {
  return activeThemeSwitcher?.current(id) ?? false;
}

export function setThemes(themes: Theme[], problems: ThemeProblem[] = []) {
  installedThemes = themes;
  themeProblems = problems;
}

function displayName(id: string): string {
  const words = id.replace(/[-_]+/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function Card({
  theme,
  preview,
  previewsDir,
  active,
  selected,
  onClick,
}: {
  theme: Theme;
  preview?: string | Child;
  previewsDir: string;
  active: boolean;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <Column width={CARD_WIDTH} gap={14} hover={{ scale: 1.015 }} press={{ scale: 0.97 }} onClick={onClick}>
      <Stack
        width={CARD_WIDTH}
        height={PREVIEW_HEIGHT}
        scale={selected ? 1 : 0.965}
        opacity={selected ? 1 : 0.72}
        spring="open"
      >
        {typeof preview === "string" ? (
          <Image src={preview} width={CARD_WIDTH} height={PREVIEW_HEIGHT} radius={10} />
        ) : preview ? (
          <ThemePreviewContext.Provider value={{ id: theme.id, previewsDir }}>
            <Stack className="card" width={CARD_WIDTH} height={PREVIEW_HEIGHT} clip>
              {preview}
            </Stack>
          </ThemePreviewContext.Provider>
        ) : (
          <Stack className="card" width={CARD_WIDTH} height={PREVIEW_HEIGHT}>
            <Stack width={52} height={52} radius={16} background="#ffffff0f">
              <Icon name="rectangle.stack" size={24} color="#f2f4f8" />
            </Stack>
          </Stack>
        )}
        <Box
          className="ring"
          position="absolute"
          x={-OUTLINE}
          y={-OUTLINE}
          width={CARD_WIDTH + OUTLINE * 2}
          height={PREVIEW_HEIGHT + OUTLINE * 2}
          opacity={selected ? 1 : 0}
          scale={selected ? 1 : 0.95}
          spring="open"
        />
      </Stack>
      <Column gap={3} paddingX={2} opacity={selected ? 1 : 0.65} spring="open">
        <Row align="center" gap={6}>
          <Text className="name" size={14} weight="semibold">
            {displayName(theme.id)}
          </Text>
          {active && <Icon className="check" name="checkmark" size={10} weight="bold" />}
        </Row>
        <Text className="summary" size={12}>
          {theme.summary}
        </Text>
      </Column>
    </Column>
  );
}

export function Themes({
  initial,
  hotkey,
  stateFile = ACTIVE_FILE,
}: {
  initial?: string;
  hotkey?: string;
  stateFile?: string;
}) {
  const [activeId, setActiveId] = useState(() => (existsSync(stateFile) ? readFileSync(stateFile, "utf8").trim() : ""));
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(0);
  const [, setRegistryVersion] = useState(0);

  useEffect(() => subscribeWindowManagerRegistry(() => setRegistryVersion((version) => version + 1)), []);

  const themes = installedThemes.filter((theme) =>
    typeof theme.available === "function" ? theme.available() : theme.available !== false,
  );
  const fallbackId = activeId === "workspace-dock" && !getWindowManager() ? "taskbar" : initial;
  const current =
    themes.find(({ id }) => id === activeId) ??
    themes.find(({ id }) => id === fallbackId) ??
    themes.find(({ id }) => id === initial) ??
    themes[0];
  const currentIndex = current ? themes.indexOf(current) : 0;
  const cardsThatFit = Math.max(1, Math.floor((useScreen().width - PADDING * 2) / (CARD_WIDTH + GAP)));
  const rowCount = Math.ceil(themes.length / cardsThatFit);
  const columnCount = Math.ceil(themes.length / rowCount);
  const clampedSelected = themes.length > 0 ? Math.min(selected, themes.length - 1) : 0;

  setBaseCss(PICKER_CSS);
  setThemeCss(current?.css ?? "");
  setMenuBar({ themes: themes.map((theme) => ({ id: theme.id, name: displayName(theme.id), active: theme === current })) });

  const show = () => {
    setSelected(currentIndex);
    setOpen(true);
  };
  const close = () => setOpen(false);
  const toggle = open ? close : show;

  const switchTo = ({ id }: Theme) => {
    mkdirSync(dirname(stateFile), { recursive: true });
    writeFileSync(stateFile, id);
    setActiveId(id);
    close();
    return id;
  };

  const selectById = (id: string) => {
    const match = themes.find((theme) => theme.id === id);
    if (!match) return false;
    switchTo(match);
    return true;
  };
  const switcher = useRef(selectById);
  switcher.current = selectById;
  useEffect(() => {
    activeThemeSwitcher = switcher;
    return () => {
      if (activeThemeSwitcher === switcher) activeThemeSwitcher = null;
    };
  }, []);

  const choose = () => {
    const theme = themes[clampedSelected];
    return theme ? switchTo(theme) : "no themes";
  };

  const move = (step: number) => {
    if (themes.length === 0) {
      setOpen(true);
      return;
    }
    const from = open ? clampedSelected : currentIndex;
    setSelected((from + step + themes.length) % themes.length);
    setOpen(true);
  };

  const moveRow = (step: number) => {
    const target = clampedSelected + step * columnCount;
    if (target >= 0 && target < themes.length) setSelected(target);
  };

  const pickerHotkeys = {
    left: () => move(-1),
    h: () => move(-1),
    right: () => move(1),
    l: () => move(1),
    ...(rowCount > 1 && { up: () => moveRow(-1), down: () => moveRow(1) }),
    return: choose,
    escape: close,
  };
  useHotkeys({ ...(hotkey && { [hotkey]: toggle }), ...(open && pickerHotkeys) });

  useControl("themes", ([command = "toggle"]) => {
    switch (command) {
      case "toggle":
        toggle();
        return open ? "closed" : "open";
      case "open":
        show();
        return "open";
      case "close":
        close();
        return "closed";
      case "previous":
        return move(-1);
      case "next":
        return move(1);
      case "choose":
        return open ? choose() : "picker is closed";
      case "list":
        return themes
          .map((theme) => `${theme === current ? "*" : " "} ${theme.id} — ${displayName(theme.id)}${theme.summary ? ` (${theme.summary})` : ""}`)
          .join("\n");
    }
    const match = themes.find(({ id }) => id === command);
    if (match) return switchTo(match);
    const ids = themes.map(({ id }) => id).join("|");
    return `usage: quickzsh theme [toggle|open|close|previous|next|choose|list|${ids}]`;
  });

  const previewsDir = join(dirname(stateFile), "previews");
  const resolvePreview = (theme: Theme): string | Child | undefined => {
    if (theme.preview !== undefined) return theme.preview;
    const captured = join(previewsDir, `${theme.id}.png`);
    return existsSync(captured) ? captured : undefined;
  };

  return (
    <>
      {current &&
        jsx(
          "widget-scope",
          { name: current.id, frame: Pill, problem: WidgetProblem, children: jsx(current.Component, {}) },
          current.id,
        )}
      {themeProblems.map(({ id, problem }) => (
        <WidgetProblem key={id} name={id} message={problem} />
      ))}
      {open && (
        <Surface
          id="themes"
          at="center"
          level="overlay"
          rememberPosition={false}
          enter="pop"
          exit="fade"
          onClickOutside={close}
        >
          <Column padding={PADDING} gap={GAP}>
            {themes.length === 0 && (
              <Text className="name">No themes yet. Add a theme folder or .tsx file to your themes folder.</Text>
            )}
            {Array.from({ length: rowCount }, (_, row) => (
              <Row key={row} gap={GAP}>
                {themes.slice(row * columnCount, (row + 1) * columnCount).map((theme, column) => (
                  <Card
                    key={theme.id}
                    theme={theme}
                    preview={resolvePreview(theme)}
                    previewsDir={previewsDir}
                    active={theme === current}
                    selected={row * columnCount + column === clampedSelected}
                    onClick={() => switchTo(theme)}
                  />
                ))}
              </Row>
            ))}
          </Column>
        </Surface>
      )}
    </>
  );
}
