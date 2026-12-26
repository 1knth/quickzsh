import {
  Column,
  Icon,
  Row,
  setLevel,
  setSwitch,
  Spacer,
  Text,
  useAppearance,
  useAudio,
  useBattery,
  type ControlsSnapshot,
} from "quickzsh";
import type { WinterColors } from "..";
import { batteryIcon, duration, openApp, outputIcon, speakerIcon, turnDisplayOff, useBluetooth } from "../system";
import { Card, CardTitle, IconBadge, LevelSlider, Line, ListRow, TILE_WIDTH, Toggle } from "./controls";

export type PageName = "home" | "wifi" | "sound" | "battery";

export interface PageProps {
  controls: ControlsSnapshot;
  colors: WinterColors;
  onOpen: (page: PageName) => void;
  onSettings: (pane: string) => void;
  onClose: () => void;
}

function Connection({
  icon,
  name,
  detail,
  on,
  colors,
  onToggle,
  onOpen,
}: {
  icon: string;
  name: string;
  detail: string;
  on: boolean;
  colors: WinterColors;
  onToggle: () => void;
  onOpen: () => void;
}) {
  return (
    <Row height={50} align="center" gap={2} paddingLeft={6}>
      <IconBadge icon={icon} on={on} colors={colors} onClick={onToggle} />
      <Row flex={1} height={38} align="center" gap={4} paddingX={6} radius={9} hover={{ background: colors.hover }} onClick={onOpen}>
        <Column flex={1} gap={1}>
          <Text size={12.5} weight="semibold" color={colors.text}>
            {name}
          </Text>
          <Text size={11} weight="medium" color={colors.mutedText} maxWidth={84}>
            {detail}
          </Text>
        </Column>
        <Icon name="chevron.right" size={9} weight="bold" color={colors.mutedText} />
      </Row>
    </Row>
  );
}

function BatteryTile({ colors, onClick }: { colors: WinterColors; onClick: () => void }) {
  const battery = useBattery();
  const color = battery.percent <= 15 && !battery.charging ? colors.warning : colors.text;
  let status = battery.pluggedIn ? "Plugged in" : "On battery";
  if (battery.minutesLeft) {
    status = battery.charging ? `Full in ${duration(battery.minutesLeft)}` : `${duration(battery.minutesLeft)} left`;
  }
  return (
    <Column flex={1} paddingX={10} paddingY={9} radius={9} hover={{ background: colors.hover }} onClick={onClick}>
      <Row>
        <Icon name={batteryIcon(battery.percent, battery.charging)} width={30} size={20} weight="medium" color={color} />
      </Row>
      <Spacer />
      <Text size={21} weight="semibold" color={color} tabular>
        {battery.hasBattery ? `${battery.percent}%` : "Mac"}
      </Text>
      <Text size={11} weight="medium" color={colors.mutedText}>
        {battery.hasBattery ? status : "Power adapter"}
      </Text>
    </Column>
  );
}

function FooterButton({ icon, label, colors, onClick }: { icon: string; label: string; colors: WinterColors; onClick: () => void }) {
  return (
    <Row height={30} align="center" gap={6} paddingX={9} radius={9} hover={{ background: colors.hover }} onClick={onClick}>
      <Icon name={icon} size={12} weight="semibold" color={colors.mutedText} />
      <Text size={12} weight="medium" color={colors.mutedText}>
        {label}
      </Text>
    </Row>
  );
}

export function HomePage({ controls, colors, onOpen, onSettings, onClose }: PageProps) {
  const audio = useAudio();
  const bluetooth = useBluetooth();
  const { dark } = useAppearance();
  const wifiOn = controls.wifiOn ?? false;
  const wifiStatus = controls.wifiSignal ? `${controls.wifiSignal}% signal` : "Not connected";

  const openAndClose = (app: string) => {
    openApp(app);
    onClose();
  };

  return (
    <Column gap={8} align="stretch">
      <Row gap={8} align="stretch">
        <Card width={TILE_WIDTH} colors={colors}>
          <Connection
            icon={wifiOn ? "wifi" : "wifi.slash"}
            name="Wi-Fi"
            detail={wifiOn ? wifiStatus : "Off"}
            on={wifiOn}
            colors={colors}
            onToggle={() => setSwitch("wifi", !wifiOn)}
            onOpen={() => onOpen("wifi")}
          />
          <Connection
            icon="bluetooth"
            name="Bluetooth"
            detail={bluetooth.status}
            on={bluetooth.on}
            colors={colors}
            onToggle={() => onSettings("com.apple.BluetoothSettings")}
            onOpen={() => onSettings("com.apple.BluetoothSettings")}
          />
        </Card>
        <Card width={TILE_WIDTH} colors={colors}>
          <BatteryTile colors={colors} onClick={() => onOpen("battery")} />
        </Card>
      </Row>

      <Card colors={colors}>
        <Row>
          <Toggle
            icon="circle.lefthalf.filled"
            label="Dark mode"
            on={dark}
            colors={colors}
            onClick={() => setSwitch("darkMode", !dark)}
          />
          {controls.nightShift !== undefined && (
            <Toggle
              icon="sun.horizon.fill"
              label="Night Shift"
              on={controls.nightShift}
              colors={colors}
              onClick={() => setSwitch("nightShift", !controls.nightShift)}
            />
          )}
          {controls.trueTone !== undefined && (
            <Toggle
              icon="sun.max.fill"
              label="True Tone"
              on={controls.trueTone}
              colors={colors}
              onClick={() => setSwitch("trueTone", !controls.trueTone)}
            />
          )}
          <Toggle
            icon="cup.and.saucer.fill"
            label="Keep awake"
            on={controls.keepAwake}
            colors={colors}
            onClick={() => setSwitch("keepAwake", !controls.keepAwake)}
          />
        </Row>
      </Card>

      <Card colors={colors}>
        <CardTitle
          title="Display"
          value={controls.brightness === undefined ? "" : `${controls.brightness}%`}
          colors={colors}
        />
        <Column gap={6} align="stretch" paddingBottom={6}>
          {controls.brightness !== undefined && (
            <LevelSlider
              icon="sun.max.fill"
              percent={controls.brightness}
              colors={colors}
              onChange={(percent) => setLevel("brightness", percent)}
            />
          )}
          {controls.keyboardBrightness !== undefined && (
            <LevelSlider
              icon="keyboard"
              percent={controls.keyboardBrightness}
              colors={colors}
              onChange={(percent) => setLevel("keyboardBrightness", percent)}
            />
          )}
        </Column>
        <Line colors={colors} />
        <ListRow
          icon="display"
          label="Display Settings"
          colors={colors}
          onClick={() => onSettings("com.apple.Displays-Settings.extension")}
        />
      </Card>

      <Card colors={colors}>
        <CardTitle title="Sound" value={audio.muted ? "Muted" : `${audio.volume}%`} colors={colors} />
        <Column align="stretch" paddingBottom={6}>
          <LevelSlider
            icon={speakerIcon(audio.volume, audio.muted)}
            percent={audio.volume}
            dimmed={audio.muted}
            colors={colors}
            onChange={(percent) => setLevel("volume", percent)}
            onIconClick={() => setSwitch("muted", !audio.muted)}
          />
        </Column>
        <Line colors={colors} />
        <ListRow
          icon={outputIcon(audio.deviceName)}
          label={audio.deviceName}
          colors={colors}
          onClick={() => onOpen("sound")}
        />
      </Card>

      <Row justify="between">
        <FooterButton icon="camera.viewfinder" label="Screenshot" colors={colors} onClick={() => openAndClose("Screenshot")} />
        <FooterButton icon="moon.fill" label="Display off" colors={colors} onClick={turnDisplayOff} />
        <FooterButton icon="gearshape.fill" label="Settings" colors={colors} onClick={() => openAndClose("System Settings")} />
      </Row>
    </Column>
  );
}
