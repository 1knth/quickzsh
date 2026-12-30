import { Column, Icon, Image, Row, Stack, Text, useMedia } from "quickzsh";
import { colors } from "..";

function MediaButton({ icon, size, onClick }: { icon: string; size: number; onClick: () => void }) {
  return (
    <Stack width={30} height={28} radius={7} hover={{ background: colors.hover }} press={{ scale: 0.92 }} onClick={onClick}>
      <Icon name={icon} size={size} color={colors.text} />
    </Stack>
  );
}

export function NowPlaying({ width }: { width: number }) {
  const { status, track, turnOn, playPause, next, previous } = useMedia();
  if (!track) {
    const canTurnOn = status === "ask" || status === "off";
    return (
      <Row width={width} height={52} align="center" gap={10} paddingX={18}>
        <Icon name="music.note" size={15} color={colors.text} />
        <Text flex={1} size={13} weight="medium" color={colors.text}>
          {canTurnOn ? "Show what's playing here" : "Nothing playing"}
        </Text>
        {canTurnOn && (
          <Row
            height={30}
            align="center"
            paddingX={12}
            radius={7}
            background={colors.accent}
            press={{ scale: 0.97 }}
            onClick={turnOn}
          >
            <Text size={12} weight="semibold" color={colors.onAccent}>
              Turn on
            </Text>
          </Row>
        )}
      </Row>
    );
  }
  return (
    <Row width={width} padding={14} gap={14} align="center">
      {track.artUrl && <Image src={track.artUrl} width={72} height={72} radius={8} />}
      <Column flex={1} gap={2}>
        <Text size={16} weight="bold" color={colors.text} maxWidth={width - 116}>
          {track.title}
        </Text>
        <Text size={13} weight="medium" color={colors.mutedText} maxWidth={width - 116}>
          {track.artist}
        </Text>
        <Row gap={8} paddingTop={5}>
          <MediaButton icon="backward.fill" size={15} onClick={previous} />
          <MediaButton icon={track.isPlaying ? "pause.fill" : "play.fill"} size={18} onClick={playPause} />
          <MediaButton icon="forward.fill" size={15} onClick={next} />
        </Row>
      </Column>
    </Row>
  );
}
