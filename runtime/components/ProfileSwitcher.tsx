/** @jsxImportSource quickzsh */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { setBaseCss, setProfileCss } from "../css";
import type { Child, ComponentFn } from "../jsx-runtime";
import { Box, Column, Icon, Image, Row, Stack, Surface, Text } from "../primitives";
import { useControl, useEffect, useHotkeys, useState } from "../reconciler";

const PADDING = 20;
const GAP = 16;
const CARD_WIDTH = 216;
const PREVIEW_HEIGHT = 122;
const OUTLINE = 5;
const STATE_DIR = join(homedir(), "Library", "Application Support", "quickzsh");
const ACTIVE_FILE = join(STATE_DIR, "active-profile");

const SWITCHER_BASE_CSS = `
#profiles {
  background: #16181cf0;
  border-color: #ffffff24;
  border-width: 1px;
  border-radius: 24px;
  blur: hud;
  shadow: true;
}
#profiles .card {
  background: #1e2128;
  border-color: #ffffff14;
  border-width: 1px;
  border-radius: 10px;
}
#profiles .ring {
  border-color: #f2f4f8;
  border-width: 2px;
  border-radius: 15px;
}
#profiles .name {
  color: #f2f4f8;
}
#profiles .summary {
  color: #9aa3b2;
}
#profiles .check {
  color: var(--accent, #f2f4f8);
}
`;

export interface Profile {
  id: string;
  name: string;
  summary: string;
  components: ComponentFn[];
  css?: string;
  icon?: string;
  preview?: string | Child;
  topSpace?: number;
  bottomSpace?: number;
}

export interface ProfileSwitcherProps<P extends Profile = Profile> {
  profiles: P[];
  current: P;
  onSwitch: (profile: P) => void;
  hotkey?: string;
  open?: boolean;
  onClose?: () => void;
}

export function loadProfile<P extends Profile>(profiles: P[], filePath = ACTIVE_FILE): P {
  let id = "";
  try {
    id = existsSync(filePath) ? readFileSync(filePath, "utf8").trim() : "";
  } catch {}
  return profiles.find((profile) => profile.id === id) ?? profiles[0]!;
}

export function saveProfile(profile: Profile, filePath = ACTIVE_FILE) {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, profile.id);
}

export function useProfile<P extends Profile>(profiles: P[], filePath = ACTIVE_FILE): [P, (next: P) => void] {
  const [profile, setProfile] = useState<P>(() => {
    const initial = loadProfile(profiles, filePath);
    setProfileCss(initial.css ?? "");
    return initial;
  });

  const switchTo = (next: P) => {
    saveProfile(next, filePath);
    setProfileCss(next.css ?? "");
    setProfile(next);
  };

  return [profile, switchTo];
}

function Card({
  profile,
  active,
  selected,
  onClick,
}: {
  profile: Profile;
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
        {typeof profile.preview === "string" ? (
          <Image src={profile.preview} width={CARD_WIDTH} height={PREVIEW_HEIGHT} radius={10} />
        ) : profile.preview ? (
          <Stack className="card" width={CARD_WIDTH} height={PREVIEW_HEIGHT} clip>
            {profile.preview}
          </Stack>
        ) : (
          <Stack className="card" width={CARD_WIDTH} height={PREVIEW_HEIGHT}>
            <Stack width={52} height={52} radius={16} background="#ffffff0f">
              <Icon name={profile.icon ?? "rectangle.stack"} size={24} color="#f2f4f8" />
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
            {profile.name}
          </Text>
          {active && <Icon className="check" name="checkmark" size={10} weight="bold" />}
        </Row>
        <Text className="summary" size={12}>
          {profile.summary}
        </Text>
      </Column>
    </Column>
  );
}

export function ProfileSwitcher<P extends Profile>({
  profiles,
  current,
  onSwitch,
  hotkey,
  open: externalOpen = false,
  onClose,
}: ProfileSwitcherProps<P>) {
  setBaseCss(SWITCHER_BASE_CSS);

  const currentIndex = Math.max(
    0,
    profiles.findIndex((profile) => profile.id === current.id),
  );
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(currentIndex);
  const visible = open || externalOpen;

  useEffect(() => {
    if (externalOpen) setSelected(currentIndex);
  }, [externalOpen]);

  const close = () => {
    setOpen(false);
    onClose?.();
  };

  const switchTo = (profile: P) => {
    onSwitch(profile);
    close();
  };

  const move = (step: number) => {
    if (!visible) {
      setOpen(true);
      setSelected((currentIndex + step + profiles.length) % profiles.length);
    } else {
      setSelected((index) => (index + step + profiles.length) % profiles.length);
    }
  };

  const toggle = () => {
    if (visible) {
      close();
      return "closed";
    }
    setSelected(currentIndex);
    setOpen(true);
    return "open";
  };

  const pickerHotkeys = {
    left: () => move(-1),
    h: () => move(-1),
    right: () => move(1),
    l: () => move(1),
    return: () => switchTo(profiles[selected]!),
    escape: close,
  };
  useHotkeys({ ...(hotkey && { [hotkey]: toggle }), ...(visible && pickerHotkeys) });

  useControl("profiles", ([command, arg]) => {
    if (!command || command === "toggle") return toggle();
    if (command === "open") {
      if (!visible) setSelected(currentIndex);
      setOpen(true);
      return "open";
    }
    if (command === "close") {
      close();
      return "closed";
    }
    if (command === "previous" || command === "prev") {
      move(-1);
      return;
    }
    if (command === "next") {
      move(1);
      return;
    }
    if (command === "choose") {
      if (!visible) return "picker is closed";
      const chosen = profiles[selected]!;
      switchTo(chosen);
      return chosen.id;
    }
    if (command === "list") {
      return profiles
        .map(
          (profile) =>
            `${profile.id === current.id ? "*" : " "} ${profile.id} — ${profile.name} (${profile.summary})`,
        )
        .join("\n");
    }
    const targetId = command === "set" ? arg : command;
    const match = profiles.find((profile) => profile.id === targetId);
    if (match) {
      switchTo(match);
      return match.id;
    }
    return `usage: quickzsh profile [toggle|open|close|previous|next|choose|list|${profiles.map((profile) => profile.id).join("|")}]`;
  });

  if (!visible) return null;

  return (
    <Surface
      id="profiles"
      at="center"
      level="overlay"
      rememberPosition={false}
      enter="pop"
      exit="fade"
      onClickOutside={close}
    >
      <Row padding={PADDING} gap={GAP}>
        {profiles.map((profile, index) => (
          <Card
            key={profile.id}
            profile={profile}
            active={profile.id === current.id}
            selected={index === selected}
            onClick={() => switchTo(profile)}
          />
        ))}
      </Row>
    </Surface>
  );
}
