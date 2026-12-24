/** @jsxImportSource quickzsh */
import {
  Box,
  Column,
  Icon,
  Image,
  Row,
  Stack,
  Surface,
  Text,
  useControl,
  useEffect,
  useState,
} from "quickzsh";
import { PROFILES, type Profile } from ".";

const PADDING = 20;
const GAP = 16;
const CARD_WIDTH = 216;
const PREVIEW_HEIGHT = 122;
const OUTLINE = 5;
const TEXT = "#f0f4f0";
const DIM = "#aebfbb";
const RIM = "#ffffff2b";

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
      {profile.preview ? (
        <Image src={profile.preview} width={CARD_WIDTH} height={PREVIEW_HEIGHT} radius={10} />
      ) : (
        <Stack
          width={CARD_WIDTH}
          height={PREVIEW_HEIGHT}
          radius={10}
          background="#1d2226"
          borderColor="#ffffff12"
          borderWidth={1}
        >
          <Stack width={52} height={52} radius={16} background="#ffffff0f">
            <Icon
              name={profile.icon ?? "rectangle.stack"}
              size={24}
              color={profile.accent ?? TEXT}
            />
          </Stack>
        </Stack>
      )}
      <Column gap={3} paddingX={2}>
        <Row align="center" gap={6}>
          <Text size={14} weight="semibold" color={TEXT}>
            {profile.name}
          </Text>
          {active && <Icon name="checkmark" size={10} weight="bold" color={TEXT} />}
        </Row>
        <Text size={12} color={DIM}>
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
      radius={24}
      background="#131618"
      shadow
      borderColor={RIM}
      borderWidth={1}
      rememberPosition={false}
      enter="pop"
      exit="fade"
      onClickOutside={close}
    >
      <Stack align="start" justify="start">
        <Box
          position="absolute"
          x={PADDING + selected * (CARD_WIDTH + GAP) - OUTLINE}
          y={PADDING - OUTLINE}
          width={CARD_WIDTH + OUTLINE * 2}
          height={PREVIEW_HEIGHT + OUTLINE * 2}
          radius={10 + OUTLINE}
          borderColor={TEXT}
          borderWidth={2}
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
