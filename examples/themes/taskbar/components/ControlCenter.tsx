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
  useState,
  useSystemStats,
  type Child,
  type ScreenTarget,
} from "quickzsh";
import { menuStyle, type TaskbarColors } from "..";
import { batteryIcon, openSettings, setVolume, speakerIcon } from "../system";
import { BatteryMenu } from "./menus/BatteryMenu";
import { SoundMenu } from "./menus/SoundMenu";
import { SystemMenu } from "./menus/SystemMenu";
import { WifiMenu } from "./menus/WifiMenu";

type ControlCenterColors = TaskbarColors & {
  accent: string;
  badge: string;
  badgeText: string;
};

const PANEL_WIDTH = 316;
const CONTENT_WIDTH = PANEL_WIDTH - 24;
const TILE_WIDTH = (CONTENT_WIDTH - 8) / 2;
const CARD = "#ffffff12";
const PAGES = { wifi: WifiMenu, sound: SoundMenu, battery: BatteryMenu, system: SystemMenu };

function PanelCard({ width, children }: { width?: number; children?: Child }) {
  return (
    <Column width={width} align="stretch" padding={10} radius={12} background={CARD} gap={6}>
      {children}
    </Column>
  );
}

function ToggleRow({
  icon,
  title,
  detail,
  on,
  colors,
  onClick,
}: {
  icon: string;
  title: string;
  detail: string;
  on: boolean;
  colors: ControlCenterColors;
  onClick: () => void;
}) {
  return (
    <Row
      height={42}
      align="center"
      gap={9}
      paddingX={6}
      radius={9}
      hover={{ background: colors.hover }}
      onClick={onClick}
    >
      <Stack
        width={28}
        height={28}
        radius={14}
        background={on ? colors.badge : "#ffffff17"}
        press={{ scale: 0.94 }}
      >
        <Icon name={icon} size={13} weight="semibold" color={on ? colors.badgeText : colors.text} />
      </Stack>
      <Column flex={1} gap={1}>
        <Text size={12.5} weight="semibold" color={colors.text}>
          {title}
        </Text>
        <Text size={11} color={colors.mutedText} maxWidth={86}>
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
  colors,
}: {
  icon: string;
  label: string;
  value: string;
  detail: string;
  alert?: boolean;
  colors: ControlCenterColors;
}) {
  return (
    <Column flex={1} align="center" gap={3}>
      <Row align="center" gap={4}>
        <Icon name={icon} size={11} weight="semibold" color={alert ? colors.warning : colors.mutedText} />
        <Text size={10.5} weight="medium" color={colors.mutedText}>
          {label}
        </Text>
      </Row>
      <Text size={14} weight="semibold" color={alert ? colors.warning : colors.text} tabular>
        {value}
      </Text>
      <Text size={10} color={colors.mutedText} tabular>
        {detail}
      </Text>
    </Column>
  );
}

export function ControlCenter({
  at,
  marginY,
  screen,
  colors,
  onClose,
}: {
  at: "top-right" | "bottom-right";
  marginY: number;
  screen?: ScreenTarget;
  colors: ControlCenterColors;
  onClose: () => void;
}) {
  const [page, setPage] = useState<keyof typeof PAGES | null>(null);
  const PageMenu = page && PAGES[page];
  const audio = useAudio();
  const battery = useBattery();
  const network = useNetwork();
  const stats = useSystemStats();
  const disk = useDisk();

  const batteryColor = battery.percent <= 15 && !battery.charging ? colors.warning : colors.text;
  const batteryDetail = battery.charging
    ? "Charging"
    : battery.pluggedIn
      ? "Power adapter"
      : battery.lowPowerMode
        ? "Low power"
        : "On battery";

  const openAndClose = () => {
    openSettings();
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
      background={colors.menus}
      blur="hud"
      shadow
      borderColor={colors.lines}
      borderWidth={1}
      rememberPosition={false}
      enter={at === "bottom-right" ? "slide-up" : "slide-down"}
      exit="fade"
      onClickOutside={onClose}
    >
      <Column padding={12} gap={8} align="stretch">
        {PageMenu ? (
          <PageMenu
            style={menuStyle(colors, colors.accent)}
            width={CONTENT_WIDTH}
            onBack={() => setPage(null)}
            onClose={onClose}
          />
        ) : (
          <>
            <Row gap={8} align="stretch">
              <PanelCard width={TILE_WIDTH}>
                <ToggleRow
                  icon={network.connected ? "wifi" : "wifi.slash"}
                  title="Wi-Fi"
                  detail={network.connected ? network.interfaceName || "Connected" : "Offline"}
                  on={network.connected}
                  colors={colors}
                  onClick={() => setPage("wifi")}
                />
                <ToggleRow
                  icon={speakerIcon(audio.volume, audio.muted)}
                  title="Sound"
                  detail={audio.muted ? "Muted" : `${audio.volume}%`}
                  on={!audio.muted}
                  colors={colors}
                  onClick={() => setPage("sound")}
                />
              </PanelCard>
              <PanelCard width={TILE_WIDTH}>
                <Column
                  flex={1}
                  paddingX={4}
                  paddingY={2}
                  radius={8}
                  hover={{ background: colors.hover }}
                  onClick={() => setPage("battery")}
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
                  <Text size={11} color={colors.mutedText}>
                    {battery.hasBattery ? batteryDetail : "Desktop power"}
                  </Text>
                </Column>
              </PanelCard>
            </Row>

            <PanelCard>
              <Row align="center" justify="between" paddingX={2}>
                <Text size={12.5} weight="semibold" color={colors.text}>
                  Output
                </Text>
                <Text size={12} color={colors.mutedText} tabular>
                  {audio.muted ? "Muted" : `${audio.volume}%`}
                </Text>
              </Row>
              <Slider
                width={CONTENT_WIDTH - 20}
                value={audio.muted ? 0 : audio.volume / 100}
                fillColor={colors.accent}
                trackColor="#00000040"
                knobSize={16}
                showKnobOnHover={false}
                onCommit={(value) => setVolume(value * 100)}
              />
              <Box height={1} background={colors.lines} />
              <Row
                height={28}
                align="center"
                gap={8}
                paddingX={4}
                radius={8}
                hover={{ background: colors.hover }}
                onClick={() => setPage("sound")}
              >
                <Icon name="speaker.wave.2" size={12.5} color={colors.mutedText} />
                <Text flex={1} size={12} weight="medium" color={colors.text} maxWidth={210}>
                  {audio.deviceName || "System Output"}
                </Text>
                <Icon name="chevron.right" size={10} weight="semibold" color={colors.mutedText} />
              </Row>
            </PanelCard>

            <PanelCard>
              <Row gap={6} radius={8} hover={{ background: colors.hover }} onClick={() => setPage("system")}>
                <StatItem
                  colors={colors}
                  icon="cpu"
                  label="CPU"
                  value={`${Math.round(stats.cpu)}%`}
                  detail="load"
                  alert={stats.cpu >= 85}
                />
                <StatItem
                  colors={colors}
                  icon="memorychip"
                  label="Memory"
                  value={`${stats.memoryUsedGB.toFixed(1)} GB`}
                  detail={`of ${Math.round(stats.memoryTotalGB)} GB`}
                />
                <StatItem
                  colors={colors}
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
              background={CARD}
              hover={{ background: colors.hover }}
              onClick={openAndClose}
            >
              <Icon name="gearshape.fill" size={12} color={colors.mutedText} />
              <Text size={12} weight="medium" color={colors.text}>
                System Settings
              </Text>
            </Row>
          </>
        )}
      </Column>
    </Surface>
  );
}
