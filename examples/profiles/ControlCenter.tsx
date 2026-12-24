/** @jsxImportSource quickzsh */
import {
  Box,
  Column,
  Icon,
  Row,
  Slider,
  Spacer,
  Stack,
  Surface,
  Text,
  useAudio,
  useBattery,
  useDisk,
  useNetwork,
  useSystemStats,
  type Child,
  type ScreenTarget,
} from "quickzsh";
import { batteryIcon, openSettings, setVolume, speakerIcon, toggleMute } from "./system";

const PANEL_WIDTH = 316;
const CONTENT_WIDTH = PANEL_WIDTH - 24;
const TILE_WIDTH = (CONTENT_WIDTH - 8) / 2;
const CARD_BG = "#ffffff12";
const HOVER = "#ffffff18";
const LINE = "#ffffff18";
const TEXT = "#f0f4f0";
const DIM = "#aebfbb";
const ALERT = "#ff9f8a";

export interface ControlCenterPalette {
  background: string;
  borderColor: string;
  accent: string;
  badge: string;
  onBadge: string;
}

function PanelCard({ width, children }: { width?: number; children?: Child }) {
  return (
    <Column width={width} align="stretch" padding={10} radius={12} background={CARD_BG} gap={6}>
      {children}
    </Column>
  );
}

function ToggleRow({
  icon,
  title,
  detail,
  on,
  palette,
  onClick,
}: {
  icon: string;
  title: string;
  detail: string;
  on: boolean;
  palette: ControlCenterPalette;
  onClick: () => void;
}) {
  return (
    <Row
      height={42}
      align="center"
      gap={9}
      paddingX={6}
      radius={9}
      hover={{ background: HOVER }}
      onClick={onClick}
    >
      <Stack
        width={28}
        height={28}
        radius={14}
        background={on ? palette.badge : "#ffffff17"}
        press={{ scale: 0.94 }}
      >
        <Icon name={icon} size={13} weight="semibold" color={on ? palette.onBadge : TEXT} />
      </Stack>
      <Column flex={1} gap={1}>
        <Text size={12.5} weight="semibold" color={TEXT}>
          {title}
        </Text>
        <Text size={11} color={DIM} maxWidth={86}>
          {detail}
        </Text>
      </Column>
    </Row>
  );
}

function StatItem({
  icon,
  label,
  value,
  detail,
  alert = false,
}: {
  icon: string;
  label: string;
  value: string;
  detail: string;
  alert?: boolean;
}) {
  return (
    <Column flex={1} align="center" gap={3}>
      <Row align="center" gap={4}>
        <Icon name={icon} size={11} weight="semibold" color={alert ? ALERT : DIM} />
        <Text size={10.5} weight="medium" color={DIM}>
          {label}
        </Text>
      </Row>
      <Text size={14} weight="semibold" color={alert ? ALERT : TEXT} tabular>
        {value}
      </Text>
      <Text size={10} color={DIM} tabular>
        {detail}
      </Text>
    </Column>
  );
}

export function ControlCenter({
  at,
  marginY,
  screen,
  palette,
  onClose,
}: {
  at: "top-right" | "bottom-right";
  marginY: number;
  screen?: ScreenTarget;
  palette: ControlCenterPalette;
  onClose: () => void;
}) {
  const audio = useAudio();
  const battery = useBattery();
  const network = useNetwork();
  const stats = useSystemStats();
  const disk = useDisk();

  const batteryColor = battery.percent <= 15 && !battery.charging ? ALERT : TEXT;
  const batteryDetail = battery.charging
    ? "Charging"
    : battery.pluggedIn
      ? "Power adapter"
      : battery.lowPowerMode
        ? "Low power"
        : "On battery";

  const openAndClose = (pane?: string) => {
    openSettings(pane);
    onClose();
  };

  return (
    <Surface
      id="control-center"
      at={at}
      marginX={10}
      marginY={marginY}
      screen={screen}
      width={PANEL_WIDTH}
      radius={18}
      background={palette.background}
      blur="hud"
      shadow
      borderColor={palette.borderColor}
      borderWidth={1}
      rememberPosition={false}
      enter={at === "bottom-right" ? "slide-up" : "slide-down"}
      exit="fade"
      onClickOutside={onClose}
    >
      <Column padding={12} gap={8} align="stretch">
        <Row gap={8} align="stretch">
          <PanelCard width={TILE_WIDTH}>
            <ToggleRow
              icon={network.connected ? "wifi" : "wifi.slash"}
              title="Wi-Fi"
              detail={network.connected ? network.interfaceName || "Connected" : "Offline"}
              on={network.connected}
              palette={palette}
              onClick={() => openAndClose("com.apple.wifi-settings-extension")}
            />
            <ToggleRow
              icon={speakerIcon(audio.volume, audio.muted)}
              title="Sound"
              detail={audio.muted ? "Muted" : `${audio.volume}%`}
              on={!audio.muted}
              palette={palette}
              onClick={toggleMute}
            />
          </PanelCard>
          <PanelCard width={TILE_WIDTH}>
            <Column
              flex={1}
              paddingX={4}
              paddingY={2}
              radius={8}
              hover={{ background: HOVER }}
              onClick={() => openAndClose("com.apple.Battery-Settings.extension")}
            >
              <Icon
                name={batteryIcon(battery.percent, battery.charging)}
                width={28}
                size={20}
                weight="medium"
                color={batteryColor}
              />
              <Spacer />
              <Text size={22} weight="semibold" color={batteryColor} tabular>
                {battery.hasBattery ? `${battery.percent}%` : "AC"}
              </Text>
              <Text size={11} color={DIM}>
                {battery.hasBattery ? batteryDetail : "Desktop power"}
              </Text>
            </Column>
          </PanelCard>
        </Row>

        <PanelCard>
          <Row align="center" justify="between" paddingX={2}>
            <Text size={12.5} weight="semibold" color={TEXT}>
              Output
            </Text>
            <Text size={12} color={DIM} tabular>
              {audio.muted ? "Muted" : `${audio.volume}%`}
            </Text>
          </Row>
          <Slider
            width={CONTENT_WIDTH - 20}
            value={audio.muted ? 0 : audio.volume / 100}
            fillColor={palette.accent}
            trackColor="#00000040"
            knobSize={16}
            showKnobOnHover={false}
            onCommit={(value) => setVolume(value * 100)}
          />
          <Box height={1} background={LINE} />
          <Row
            height={28}
            align="center"
            gap={8}
            paddingX={4}
            radius={8}
            hover={{ background: HOVER }}
            onClick={() => openAndClose("com.apple.Sound-Settings.extension")}
          >
            <Icon name="speaker.wave.2" size={12.5} color={DIM} />
            <Text flex={1} size={12} weight="medium" color={TEXT} maxWidth={210}>
              {audio.deviceName || "System Output"}
            </Text>
            <Icon name="chevron.right" size={10} weight="semibold" color={DIM} />
          </Row>
        </PanelCard>

        <PanelCard>
          <Row gap={6}>
            <StatItem
              icon="cpu"
              label="CPU"
              value={`${Math.round(stats.cpu)}%`}
              detail="load"
              alert={stats.cpu >= 85}
            />
            <StatItem
              icon="memorychip"
              label="Memory"
              value={`${stats.memoryUsedGB.toFixed(1)} GB`}
              detail={`of ${Math.round(stats.memoryTotalGB)} GB`}
            />
            <StatItem
              icon="internaldrive"
              label="Storage"
              value={`${Math.round(disk.freeGB)} GB`}
              detail="free"
              alert={disk.freeGB < 10}
            />
          </Row>
        </PanelCard>

        <Row
          height={30}
          align="center"
          justify="center"
          gap={7}
          radius={9}
          background={CARD_BG}
          hover={{ background: HOVER }}
          onClick={() => openAndClose()}
        >
          <Icon name="gearshape.fill" size={12} color={DIM} />
          <Text size={12} weight="medium" color={TEXT}>
            System Settings
          </Text>
        </Row>
      </Column>
    </Surface>
  );
}
