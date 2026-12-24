/** @jsxImportSource quickzsh */
import {
  Box,
  Column,
  Icon,
  Image,
  Row,
  setBaseCss,
  Stack,
  Surface,
  Text,
  useControl,
  useEffect,
  useState,
} from "quickzsh";
import { PROFILES, type Profile } from ".";
import { ring, useRing } from "./ring";

const PADDING = 20;
const GAP = 16;
const CARD_WIDTH = 216;
const PREVIEW_HEIGHT = 122;
const OUTLINE = 5;

const SWITCHER_BASE_CSS = `
#profiles {
  background: #131618f0;
  border-color: #ffffff26;
  border-width: 1px;
  border-radius: 24px;
  blur: hud;
  shadow: true;
}
#profiles .card {
  background: #1d2226;
  border-color: #ffffff14;
  border-width: 1px;
  border-radius: 10px;
}
#profiles .ring {
  border-color: #f0f4f0;
  border-width: 2px;
  border-radius: 15px;
}
#profiles .name {
  color: #f0f4f0;
}
#profiles .summary {
  color: #9eb0aa;
}
#profiles .check {
  color: var(--accent, #34d399);
}
`;

export interface ProfileSwitcherProps {
  profiles?: Profile[];
  current: Profile;
  onSwitch: (profile: Profile) => void;
  open?: boolean;
  onClose?: () => void;
}

function Card({
  profile,
  active,
  onClick,
}: {
  profile: Profile;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <Column width={CARD_WIDTH} gap={14} press={{ scale: 0.97 }} onClick={onClick}>
      {typeof profile.preview === "string" ? (
        <Image src={profile.preview} width={CARD_WIDTH} height={PREVIEW_HEIGHT} radius={10} />
      ) : profile.preview ? (
        <Stack className="card" width={CARD_WIDTH} height={PREVIEW_HEIGHT} clip>
          {profile.preview}
        </Stack>
      ) : (
        <Stack className="card" width={CARD_WIDTH} height={PREVIEW_HEIGHT}>
          <Stack width={52} height={52} radius={16} background="#ffffff0f">
            <Icon name={profile.icon ?? "rectangle.stack"} size={24} color="#f0f4f0" />
          </Stack>
        </Stack>
      )}
      <Column gap={3} paddingX={2}>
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

export function ProfileSwitcher({
  profiles = PROFILES,
  current,
  onSwitch,
  open: externalOpen = false,
  onClose,
}: ProfileSwitcherProps) {
  setBaseCss(SWITCHER_BASE_CSS);

  const ringMode = useRing().mode === "profiles";
  const controlledOpen = externalOpen || ringMode;
  const currentIndex = Math.max(
    0,
    profiles.findIndex((profile) => profile.id === current.id),
  );
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(currentIndex);
  const visible = open || controlledOpen;

  useEffect(() => {
    if (controlledOpen) setSelected(currentIndex);
  }, [controlledOpen]);

  const close = () => {
    setOpen(false);
    if (ringMode) ring.leaveMode();
    onClose?.();
  };

  const switchTo = (profile: Profile) => {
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

  useControl("profiles", ([command, arg]) => {
    if (!command || command === "toggle") {
      if (visible) {
        close();
        return "closed";
      }
      setSelected(currentIndex);
      setOpen(true);
      return "open";
    }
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
      const chosen = profiles[selected];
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
      <Stack align="start" justify="start">
        <Box
          className="ring"
          position="absolute"
          x={PADDING + selected * (CARD_WIDTH + GAP) - OUTLINE}
          y={PADDING - OUTLINE}
          width={CARD_WIDTH + OUTLINE * 2}
          height={PREVIEW_HEIGHT + OUTLINE * 2}
          spring="snappy"
        />
        <Row padding={PADDING} gap={GAP}>
          {profiles.map((profile) => (
            <Card
              key={profile.id}
              profile={profile}
              active={profile.id === current.id}
              onClick={() => switchTo(profile)}
            />
          ))}
        </Row>
      </Stack>
    </Surface>
  );
}
