import {
  Box,
  Column,
  Icon,
  Image,
  Row,
  Spacer,
  Stack,
  Surface,
  Text,
  useInterval,
  useMedia,
  useState,
  type MediaTrack,
} from "quickzsh";
import { colors } from "..";
import { BAR_WIDTH, MARGIN } from "./Bar";

const WIDTH = 330;
const PADDING = 14;
const CONTENT_WIDTH = WIDTH - PADDING * 2;
const WAVE_HEIGHT = 30;
const WAVE = Array.from({ length: 52 }, (_, index) =>
  Math.round(7 + Math.abs(Math.sin(index * 1.7) + Math.sin(index * 0.6)) * 11),
);
const WAVE_STEP = CONTENT_WIDTH / WAVE.length;

function Prompt({ canTurnOn, onTurnOn }: { canTurnOn: boolean; onTurnOn: () => void }) {
  return (
    <Row width={CONTENT_WIDTH} height={44} align="center" gap={12}>
      <Icon name="music.note" size={18} color={colors.orange} />
      <Text flex={1} size={14} weight="medium" color={colors.text}>
        {canTurnOn ? "Show what's playing here" : "Nothing playing"}
      </Text>
      {canTurnOn && (
        <Row height={34} align="center" paddingX={14} radius={11} background={colors.yellow} onClick={onTurnOn}>
          <Text size={13} weight="bold" color={colors.background}>
            Turn on
          </Text>
        </Row>
      )}
    </Row>
  );
}

function Progress({ track, onSeek }: { track: MediaTrack; onSeek: (positionMs: number) => void }) {
  const [now, setNow] = useState(Date.now());
  useInterval(() => setNow(Date.now()), track.isPlaying ? 1000 : null);
  const playedSince = track.isPlaying ? Math.max(0, now - track.fetchedAt) * track.playbackRate : 0;
  const played = track.durationMs > 0 ? (track.progressMs + playedSince) / track.durationMs : 0;
  return (
    <Row width={CONTENT_WIDTH} height={WAVE_HEIGHT} align="center">
      {WAVE.map((height, index) => (
        <Stack
          key={index}
          width={WAVE_STEP}
          height={WAVE_HEIGHT}
          onClick={() => onSeek((index / WAVE.length) * track.durationMs)}
        >
          <Box
            width={3}
            height={height}
            radius={1.5}
            background={index / WAVE.length < played ? colors.orange : colors.track}
          />
        </Stack>
      ))}
    </Row>
  );
}

function SkipButton({ icon, onClick }: { icon: string; onClick: () => void }) {
  return (
    <Stack width={32} height={44} press={{ scale: 0.9 }} onClick={onClick}>
      <Icon name={icon} size={16} color={colors.text} />
    </Stack>
  );
}

export function MusicCard({ onClose }: { onClose: () => void }) {
  const { status, track, turnOn, playPause, next, previous, seek } = useMedia();
  return (
    <Surface
      id="gruvbox-music"
      anchor="bottom-left"
      marginX={MARGIN + BAR_WIDTH + 14}
      marginY={MARGIN}
      width={WIDTH}
      radius={22}
      background={colors.background}
      shadow
      rememberPosition={false}
      enter="slide-right"
      exit="fade"
      onClickOutside={onClose}
    >
      <Column width={WIDTH} padding={PADDING} gap={PADDING}>
        {track ? (
          <>
            {track.artUrl && <Image src={track.artUrl} width={CONTENT_WIDTH} height={190} radius={12} />}
            <Row width={CONTENT_WIDTH} height={44} align="center">
              <Column gap={2}>
                <Text size={18} weight="bold" color={colors.bright} maxWidth={176}>
                  {track.title}
                </Text>
                <Text size={14} weight="medium" color={colors.mutedText} maxWidth={176}>
                  {track.artist}
                </Text>
              </Column>
              <Spacer />
              <Row gap={6}>
                <SkipButton icon="backward.fill" onClick={previous} />
                <Stack
                  width={44}
                  height={44}
                  radius={14}
                  background={colors.yellow}
                  press={{ scale: 0.94 }}
                  onClick={playPause}
                >
                  <Icon name={track.isPlaying ? "pause.fill" : "play.fill"} size={18} color={colors.background} />
                </Stack>
                <SkipButton icon="forward.fill" onClick={next} />
              </Row>
            </Row>
            <Progress track={track} onSeek={seek} />
          </>
        ) : (
          <Prompt canTurnOn={status === "ask" || status === "off"} onTurnOn={turnOn} />
        )}
      </Column>
    </Surface>
  );
}
