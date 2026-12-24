/** @jsxImportSource quickzsh */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { setBaseCss, setThemeCss } from "../css";
import type { Child, ComponentFn } from "../jsx-runtime";
import { Box, Column, Icon, Image, Row, Stack, Surface, Text } from "../primitives";
import { useControl, useHotkeys, useState } from "../reconciler";
import { WidgetProblem } from "../widgets";

const PADDING = 20;
const GAP = 16;
const CARD_WIDTH = 216;
const PREVIEW_HEIGHT = 122;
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
  name: string;
  summary: string;
  components: ComponentFn[];
  css?: string;
  icon?: string;
  preview?: string | Child;
}

export interface LoadedTheme {
  id: string;
  theme?: Theme;
  problem?: string;
}

interface InstalledTheme extends Theme {
  id: string;
}

let installedThemes: InstalledTheme[] = [];
let themeProblems: { id: string; problem: string }[] = [];

export function setThemes(loaded: LoadedTheme[]) {
  installedThemes = loaded.flatMap(({ id, theme }) => (theme ? [{ ...theme, id }] : []));
  themeProblems = loaded.flatMap(({ id, problem }) => (problem ? [{ id, problem }] : []));
}

function Card({
  theme,
  active,
  selected,
  onClick,
}: {
  theme: InstalledTheme;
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
        {typeof theme.preview === "string" ? (
          <Image src={theme.preview} width={CARD_WIDTH} height={PREVIEW_HEIGHT} radius={10} />
        ) : theme.preview ? (
          <Stack className="card" width={CARD_WIDTH} height={PREVIEW_HEIGHT} clip>
            {theme.preview}
          </Stack>
        ) : (
          <Stack className="card" width={CARD_WIDTH} height={PREVIEW_HEIGHT}>
            <Stack width={52} height={52} radius={16} background="#ffffff0f">
              <Icon name={theme.icon ?? "rectangle.stack"} size={24} color="#f2f4f8" />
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
            {theme.name}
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

  const themes = installedThemes;
  const current =
    themes.find(({ id }) => id === activeId) ?? themes.find(({ id }) => id === initial) ?? themes[0];
  const currentIndex = current ? themes.indexOf(current) : 0;

  setBaseCss(PICKER_CSS);
  setThemeCss(current?.css ?? "");

  const show = () => {
    setSelected(currentIndex);
    setOpen(true);
  };
  const close = () => setOpen(false);
  const toggle = open ? close : show;

  const switchTo = ({ id }: InstalledTheme) => {
    mkdirSync(dirname(stateFile), { recursive: true });
    writeFileSync(stateFile, id);
    setActiveId(id);
    close();
    return id;
  };

  const move = (step: number) => {
    const from = open ? selected : currentIndex;
    setSelected((from + step + themes.length) % themes.length);
    setOpen(true);
  };

  const pickerHotkeys = {
    left: () => move(-1),
    h: () => move(-1),
    right: () => move(1),
    l: () => move(1),
    return: () => switchTo(themes[selected]!),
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
        return open ? switchTo(themes[selected]!) : "picker is closed";
      case "list":
        return themes
          .map((theme) => `${theme === current ? "*" : " "} ${theme.id} — ${theme.name} (${theme.summary})`)
          .join("\n");
    }
    const match = themes.find(({ id }) => id === command);
    if (match) return switchTo(match);
    const ids = themes.map(({ id }) => id).join("|");
    return `usage: quickzsh theme [toggle|open|close|previous|next|choose|list|${ids}]`;
  });

  return (
    <>
      {current?.components.map((Component) => <Component key={Component.name} />)}
      {themeProblems.map(({ id, problem }) => (
        <WidgetProblem key={id} name={`themes/${id}`} message={problem} />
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
          <Row padding={PADDING} gap={GAP}>
            {themes.map((theme, index) => (
              <Card
                key={theme.id}
                theme={theme}
                active={theme === current}
                selected={index === selected}
                onClick={() => switchTo(theme)}
              />
            ))}
          </Row>
        </Surface>
      )}
    </>
  );
}
