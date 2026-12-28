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
  Text,
  useAppearance,
  useAudio,
  useBattery,
  useControls,
  useState,
  type ControlsSnapshot,
} from "quickzsh";
import { colors, menuStyle } from "..";
import { batteryIcon, duration, openApp } from "../system";
import { NowPlaying } from "./NowPlaying";
import { CONTENT_WIDTH, Flyout, FLYOUT_WIDTH } from "./Flyout";
import { BatteryMenu } from "./menus/BatteryMenu";
import { SoundMenu } from "./menus/SoundMenu";
import { WifiMenu } from "./menus/WifiMenu";

const PADDING = 20;
const TOGGLE_WIDTH = 100;
const SLIDER_WIDTH = 212;
const KNOB_SIZE = 18;
const PAGES = { wifi: WifiMenu, sound: SoundMenu, battery: BatteryMenu };

type Page = keyof typeof PAGES;

function OpenButton({ color, onClick }: { color: string; onClick: () => void }) {
  return (
    <Stack width={30} height={30} radius={7} hover={{ background: colors.hover }} press={{ scale: 0.9 }} onClick={onClick}>
      <Icon name="chevron.right" size={11} weight="bold" color={color} />
    </Stack>
  );
}

function Toggle({
  icon,
  label,
  on,
  onClick,
  onOpen,
}: {
  icon: string;
  label: string;
  on: boolean;
  onClick: () => void;
  onOpen?: () => void;
}) {
  const color = on ? colors.onAccent : colors.text;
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
        <Row width={TOGGLE_WIDTH} height={50} align="center" justify={onOpen ? "between" : "center"} paddingLeft={onOpen ? 20 : 0} paddingRight={onOpen ? 8 : 0}>
          <Icon name={icon} size={18} color={color} />
          {onOpen && <OpenButton color={color} onClick={onOpen} />}
        </Row>
      </Stack>
      <Text size={12} weight="medium" color={colors.text}>
        {label}
      </Text>
    </Column>
  );
}

function Level({
  icon,
  percent,
  onChange,
  onOpen,
}: {
  icon: string;
  percent: number;
  onChange: (percent: number) => void;
  onOpen?: () => void;
}) {
  return (
    <Row height={30} align="center" gap={12}>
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
      <Text width={30} size={13} weight="medium" color={colors.text} textAlign="right" tabular>
        {Math.round(percent)}
      </Text>
      {onOpen && <OpenButton color={colors.text} onClick={onOpen} />}
    </Row>
  );
}

function Toggles({ controls, onOpen }: { controls: ControlsSnapshot; onOpen: (page: Page) => void }) {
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
          onOpen={() => onOpen("wifi")}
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

function Footer({ onOpen, onClose }: { onOpen: (page: Page) => void; onClose: () => void }) {
  const battery = useBattery();
  return (
    <Row width={FLYOUT_WIDTH} height={44} align="center" paddingX={12} background={colors.footer}>
      {battery.hasBattery && (
        <Row
          height={30}
          align="center"
          gap={8}
          paddingX={7}
          radius={7}
          hover={{ background: colors.hover }}
          onClick={() => onOpen("battery")}
        >
          <Icon name={batteryIcon(battery.percent, battery.charging)} size={16} color={colors.text} />
          <Text size={13} weight="medium" color={colors.text} tabular>
            {`${battery.percent}%`}
          </Text>
          {battery.minutesLeft !== undefined && (
            <Text size={13} weight="medium" color={colors.mutedText}>
              {`${duration(battery.minutesLeft)} ${battery.charging ? "until full" : "left"}`}
            </Text>
          )}
        </Row>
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
  const [page, setPage] = useState<Page | null>(null);
  const controls = useControls();
  const { volume } = useAudio();
  if (!controls) return null;
  const { brightness } = controls;
  const PageMenu = page && PAGES[page];

  return (
    <Flyout name="settings" padding={PageMenu ? undefined : 0} onClose={onClose}>
      {PageMenu ? (
        <PageMenu style={menuStyle} width={CONTENT_WIDTH} onBack={() => setPage(null)} onClose={onClose} />
      ) : (
        <Column align="stretch">
          <NowPlaying width={FLYOUT_WIDTH} />
          <Column padding={PADDING} paddingTop={6} gap={14} align="stretch">
            <Toggles controls={controls} onOpen={setPage} />
            <Level
              icon="speaker.wave.2.fill"
              percent={volume}
              onChange={(percent) => setLevel("volume", percent)}
              onOpen={() => setPage("sound")}
            />
            {brightness !== undefined && (
              <Level icon="sun.max.fill" percent={brightness} onChange={(percent) => setLevel("brightness", percent)} />
            )}
          </Column>
          <Footer onOpen={setPage} onClose={onClose} />
        </Column>
      )}
    </Flyout>
  );
}
