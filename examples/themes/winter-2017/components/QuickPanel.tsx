import {
  Box,
  Button,
  Column,
  getWindowManager,
  Icon,
  Row,
  Slider,
  Spacer,
  Surface,
  Text,
  useAudio,
  useWindowManager,
  type WindowLayout,
} from "quickzsh";
import type { WinterColors } from "..";
import { setVolume, speakerIcon, toggleMute } from "../system";

const LAYOUTS: { id: WindowLayout; label: string }[] = [
  { id: "columns", label: "Split" },
  { id: "rows", label: "Stack" },
  { id: "tabbed", label: "Tabbed" },
];

export function QuickPanel({
  marginY,
  colors,
  onClose,
}: {
  marginY: number;
  colors: WinterColors;
  onClose: () => void;
}) {
  const wm = useWindowManager();
  const audio = useAudio();
  const connector = wm.id ? getWindowManager(wm.id) : null;
  const canSetLayout = Boolean(connector?.setLayout);
  const canToggleFullscreen = Boolean(connector?.toggleFullscreen);
  const canArrange = canSetLayout || canToggleFullscreen;

  return (
    <Surface
      id="winter-quick-panel"
      anchor="bottom"
      screen="all"
      marginX={0}
      marginY={marginY}
      width={290}
      radius={16}
      level="floating"
      background={colors.menus}
      rememberPosition={false}
      enter="slide-up"
      exit="fade"
      onClickOutside={onClose}
    >
      <Column padding={14} gap={12} align="stretch">
        <Row align="center">
          <Text size={12} weight="semibold" color={colors.text}>
            {canArrange ? "Layout" : "Sound"}
          </Text>
          <Spacer />
          <Button label="Close" background={colors.hover} onClick={onClose} />
        </Row>
        {canArrange && (
          <Row align="center" gap={6}>
            {canSetLayout &&
              LAYOUTS.map(({ id, label }) => (
                <Button
                  key={id}
                  label={label}
                  background={wm.layout === id ? colors.selected : colors.hover}
                  onClick={() => wm.setLayout(id)}
                />
              ))}
            {canToggleFullscreen && (
              <Button
                label="Full"
                background={wm.fullscreen ? colors.selected : colors.hover}
                onClick={wm.toggleFullscreen}
              />
            )}
          </Row>
        )}
        {canArrange && <Box height={1} background={colors.lines} />}
        <Row align="center" gap={10}>
          <Icon
            name={speakerIcon(audio.volume, audio.muted)}
            width={18}
            size={13}
            color={audio.muted ? colors.warning : colors.text}
            onClick={toggleMute}
          />
          <Slider
            width={188}
            value={audio.muted ? 0 : audio.volume / 100}
            fillColor={colors.accent}
            trackColor={colors.selected}
            onCommit={(value) => setVolume(value * 100)}
          />
          <Text size={11} color={colors.mutedText} tabular>
            {audio.muted ? "Muted" : `${audio.volume}%`}
          </Text>
        </Row>
      </Column>
    </Surface>
  );
}
