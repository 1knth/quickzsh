import {
  Box,
  Column,
  Icon,
  Row,
  setLevel,
  setSwitch,
  Slider,
  Spacer,
  Stack,
  Surface,
  Text,
  useAppearance,
  useAudio,
  useBattery,
  useControls,
  type ControlsSnapshot,
} from "quickzsh";
import { colors } from "..";
import { batteryIcon, duration, openApp } from "../system";
import { NowPlaying } from "./NowPlaying";
import { TASKBAR_HEIGHT } from "./Taskbar";

const WIDTH = 356;
const PADDING = 20;
const TOGGLE_WIDTH = 100;
const SLIDER_WIDTH = 248;
const KNOB_SIZE = 18;

function Toggle({ icon, label, on, onClick }: { icon: string; label: string; on: boolean; onClick: () => void }) {
  return (
    <Column width={TOGGLE_WIDTH} align="center" gap={6}>
      <Stack
        width={TOGGLE_WIDTH}
        height={50}
        radius={8}
        background={on ? colors.accent : colors.button}
        spring="snappy"
        press={{ scale: 0.97 }}
        onClick={onClick}
      >
        <Icon name={icon} size={18} color={on ? colors.onAccent : colors.text} />
      </Stack>
      <Text size={12} weight="medium" color={colors.text}>
        {label}
      </Text>
    </Column>
  );
}

function Level({ icon, percent, onChange }: { icon: string; percent: number; onChange: (percent: number) => void }) {
  return (
    <Row height={22} align="center" gap={12}>
      <Icon name={icon} width={20} size={15} color={colors.text} />
      <Stack width={SLIDER_WIDTH} height={22}>
        <Slider
          width={SLIDER_WIDTH}
          height={22}
          value={percent / 100}
          baseHeight={5}
          hoverHeight={5}
          showKnobOnHover={false}
          fillColor={colors.accent}
          trackColor={colors.track}
          onChange={(fraction) => onChange(fraction * 100)}
          onCommit={(fraction) => onChange(fraction * 100)}
        />
        <Box
          position="absolute"
          x={(percent / 100) * (SLIDER_WIDTH - KNOB_SIZE)}
          y={(22 - KNOB_SIZE) / 2}
          width={KNOB_SIZE}
          height={KNOB_SIZE}
          radius={KNOB_SIZE / 2}
          background={colors.accent}
          borderColor={colors.onAccent}
          borderWidth={4.5}
        />
      </Stack>
      <Text width={24} size={13} weight="medium" color={colors.text} textAlign="right" tabular>
        {Math.round(percent)}
      </Text>
    </Row>
  );
}

function Toggles({ controls }: { controls: ControlsSnapshot }) {
  const { muted } = useAudio();
  const { dark } = useAppearance();
  return (
    <Column gap={14}>
      <Row justify="between">
        <Toggle
          icon="wifi"
          label="Wi-Fi"
          on={controls.wifiOn ?? false}
          onClick={() => setSwitch("wifi", !controls.wifiOn)}
        />
        <Toggle
          icon="sun.horizon.fill"
          label="Night Shift"
          on={controls.nightShift ?? false}
          onClick={() => setSwitch("nightShift", !controls.nightShift)}
        />
        <Toggle
          icon="circle.lefthalf.filled"
          label="Dark mode"
          on={dark}
          onClick={() => setSwitch("darkMode", !dark)}
        />
      </Row>
      <Row justify="between">
        <Toggle
          icon="cup.and.saucer.fill"
          label="Keep awake"
          on={controls.keepAwake}
          onClick={() => setSwitch("keepAwake", !controls.keepAwake)}
        />
        <Toggle
          icon="sun.max.fill"
          label="True Tone"
          on={controls.trueTone ?? false}
          onClick={() => setSwitch("trueTone", !controls.trueTone)}
        />
        <Toggle icon="speaker.slash.fill" label="Mute" on={muted} onClick={() => setSwitch("muted", !muted)} />
      </Row>
    </Column>
  );
}

function Footer({ onClose }: { onClose: () => void }) {
  const battery = useBattery();
  return (
    <Row width={WIDTH} height={44} align="center" gap={8} paddingX={18} background={colors.footer}>
      {battery.hasBattery && (
        <>
          <Icon name={batteryIcon(battery.percent, battery.charging)} size={16} color={colors.text} />
          <Text size={13} weight="medium" color={colors.text} tabular>
            {`${battery.percent}%`}
          </Text>
        </>
      )}
      {battery.minutesLeft !== undefined && (
        <Text size={13} weight="medium" color={colors.mutedText}>
          {`${duration(battery.minutesLeft)} ${battery.charging ? "until full" : "left"}`}
        </Text>
      )}
      <Spacer />
      <Stack
        width={30}
        height={30}
        radius={7}
        hover={{ background: colors.hover }}
        onClick={() => {
          openApp("System Settings");
          onClose();
        }}
      >
        <Icon name="gearshape.fill" size={15} color={colors.text} />
      </Stack>
    </Row>
  );
}

export function QuickSettings({ onClose }: { onClose: () => void }) {
  const controls = useControls();
  const { volume } = useAudio();
  if (!controls) return null;
  const { brightness } = controls;

  return (
    <Surface
      id="windows-11-quick-settings"
      anchor="bottom-right"
      screen="primary"
      marginX={12}
      marginY={TASKBAR_HEIGHT + 12}
      width={WIDTH}
      radius={12}
      glass="popover"
      appearance="light"
      borderColor={colors.edge}
      borderWidth={1}
      rememberPosition={false}
      enter="slide-up"
      exit="fade"
      onClickOutside={onClose}
    >
      <Column background={colors.frost} align="stretch">
        <NowPlaying width={WIDTH} />
        <Column padding={PADDING} paddingTop={6} gap={16} align="stretch">
          <Toggles controls={controls} />
          <Level icon="speaker.wave.2.fill" percent={volume} onChange={(percent) => setLevel("volume", percent)} />
          {brightness !== undefined && (
            <Level icon="sun.max.fill" percent={brightness} onChange={(percent) => setLevel("brightness", percent)} />
          )}
        </Column>
        <Footer onClose={onClose} />
      </Column>
    </Surface>
  );
}
