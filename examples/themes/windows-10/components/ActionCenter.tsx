import {
  Column,
  Icon,
  power,
  Row,
  setLevel,
  setSwitch,
  Stack,
  Text,
  useAppearance,
  useAudio,
  useControls,
  useState,
} from "quickzsh";
import { colors } from "..";
import { CONTENT_WIDTH } from "./Flyout";
import { BluetoothMenu } from "./menus/BluetoothMenu";
import { MenuSlider, type MenuProps } from "./menus/Menu";

const GAP = 4;
const TILE_WIDTH = (CONTENT_WIDTH - GAP * 2) / 3;

function ActionTile({
  icon,
  label,
  on = false,
  onClick,
}: {
  icon: string;
  label: string;
  on?: boolean;
  onClick: () => void;
}) {
  return (
    <Stack
      width={TILE_WIDTH}
      height={72}
      background={on ? colors.accent : colors.search}
      hover={{ background: on ? colors.accent : colors.hover }}
      press={{ scale: 0.97 }}
      onClick={onClick}
    >
      <Icon name={icon} position="absolute" x={10} y={11} size={16} color={colors.text} />
      <Text position="absolute" x={10} bottom={8} size={11.5} weight="medium" color={colors.text}>
        {label}
      </Text>
    </Stack>
  );
}

export function ActionCenter(props: MenuProps) {
  const [page, setPage] = useState<"home" | "bluetooth">("home");
  const controls = useControls();
  const { muted } = useAudio();
  const { dark } = useAppearance();
  if (page === "bluetooth") return <BluetoothMenu {...props} onBack={() => setPage("home")} />;
  if (!controls) return null;
  const { wifiOn = false, nightShift = false, trueTone = false, keepAwake, brightness, keyboardBrightness } = controls;
  return (
    <Column width={props.width} gap={GAP} align="stretch">
      <Row gap={GAP}>
        <ActionTile icon="wifi" label="Wi-Fi" on={wifiOn} onClick={() => setSwitch("wifi", !wifiOn)} />
        <ActionTile icon="wave.3.right" label="Bluetooth" onClick={() => setPage("bluetooth")} />
        <ActionTile
          icon="speaker.slash.fill"
          label="Mute"
          on={muted}
          onClick={() => setSwitch("muted", !muted)}
        />
      </Row>
      <Row gap={GAP}>
        <ActionTile
          icon="circle.lefthalf.filled"
          label="Dark mode"
          on={dark}
          onClick={() => setSwitch("darkMode", !dark)}
        />
        <ActionTile
          icon="sun.horizon.fill"
          label="Night light"
          on={nightShift}
          onClick={() => setSwitch("nightShift", !nightShift)}
        />
        <ActionTile
          icon="sun.max.fill"
          label="True Tone"
          on={trueTone}
          onClick={() => setSwitch("trueTone", !trueTone)}
        />
      </Row>
      <Row gap={GAP} paddingBottom={8}>
        <ActionTile
          icon="cup.and.saucer.fill"
          label="Keep awake"
          on={keepAwake}
          onClick={() => setSwitch("keepAwake", !keepAwake)}
        />
        <ActionTile
          icon="camera.viewfinder"
          label="Screenshot"
          onClick={() => {
            Bun.spawn(["open", "-a", "Screenshot"]);
            props.onClose();
          }}
        />
        <ActionTile
          icon="display"
          label="Screen off"
          onClick={() => {
            power("screen-off");
            props.onClose();
          }}
        />
      </Row>
      {brightness !== undefined && (
        <MenuSlider
          icon="sun.max.fill"
          percent={brightness}
          style={props.style}
          onChange={(percent) => setLevel("brightness", percent)}
        />
      )}
      {keyboardBrightness !== undefined && (
        <MenuSlider
          icon="keyboard"
          percent={keyboardBrightness}
          style={props.style}
          onChange={(percent) => setLevel("keyboardBrightness", percent)}
        />
      )}
    </Column>
  );
}
