/** @jsxImportSource quickzsh */
import {
  Box,
  Icon,
  Row,
  Spacer,
  Stack,
  Surface,
  Text,
  useAudio,
  useBattery,
  useClock,
  useFrontApp,
  useNetwork,
  useState,
  useSystemStats,
} from "quickzsh";
import { ControlCenter } from "./ControlCenter";
import { ring, useRing } from "./ring";
import { batteryIcon, shortDate, shortTime, speakerIcon } from "./system";

const BAR_HEIGHT = 30;
const WORKSPACE_WIDTH = 26;
const BAR_BG = "#22383a";
const TEXT = "#f0f4f0";
const DIM = "#aebfbb";
const ALERT = "#ff9f8a";
const HOVER = "#ffffff17";
const SELECTED = "#ffffff26";
const RIM = "#ffffff2b";

const PALETTE = {
  background: "#1b2d2ff2",
  borderColor: RIM,
  accent: "#7fb8a0",
  badge: "#d5e8df",
  onBadge: "#1d3133",
};

export function HomeBar() {
  const ringState = useRing();
  const { name: app } = useFrontApp();
  const stats = useSystemStats();
  const battery = useBattery();
  const audio = useAudio();
  const network = useNetwork();
  const { now } = useClock();
  const [open, setOpen] = useState(false);

  if (ringState.fullscreen) return null;

  const focusedIndex = ringState.workspaces.findIndex((workspace) => workspace.focused);
  const lowBattery = battery.hasBattery && battery.percent <= 15 && !battery.charging;

  return (
    <>
      <Surface
        id="home-bar"
        anchor="bottom-left"
        screen="all"
        marginX={0}
        marginY={0}
        width="100%"
        height={BAR_HEIGHT}
        radius={0}
        level="floating"
        background={BAR_BG}
        rememberPosition={false}
      >
        <Stack height={BAR_HEIGHT} align="stretch" justify="start">
          <Box height={1} background={RIM} />
          <Row height={BAR_HEIGHT} align="center" gap={8} paddingLeft={8} paddingRight={6}>
            {ringState.workspaces.length > 0 && (
              <Row height={BAR_HEIGHT} onScroll={(deltaY) => ring.cycleWorkspace(deltaY)}>
                {focusedIndex >= 0 && (
                  <Box
                    position="absolute"
                    x={focusedIndex * WORKSPACE_WIDTH + 1}
                    y={4}
                    width={24}
                    height={22}
                    radius={7}
                    background={SELECTED}
                    spring="snappy"
                  />
                )}
                {ringState.workspaces.map((workspace) => (
                  <Row
                    key={workspace.name}
                    width={WORKSPACE_WIDTH}
                    height={BAR_HEIGHT}
                    align="center"
                    justify="center"
                    opacity={workspace.focused || workspace.urgent ? 1 : 0.65}
                    hover={{ opacity: 1 }}
                    onClick={() => ring.focusWorkspace(workspace.name)}
                  >
                    <Text
                      size={12.5}
                      weight={workspace.focused ? "semibold" : "medium"}
                      color={workspace.urgent ? ALERT : TEXT}
                      tabular
                    >
                      {workspace.label}
                    </Text>
                    {workspace.urgent && (
                      <Box position="absolute" x={18} y={6} width={5} height={5} radius={2.5} background={ALERT} />
                    )}
                  </Row>
                ))}
              </Row>
            )}
            <Row height={22} align="center" gap={6} paddingX={9} radius={6} background="#ffffff14">
              <Icon name="macwindow" size={11.5} weight="semibold" color={PALETTE.accent} />
              <Text size={12.5} weight="semibold" color={TEXT} maxWidth={220}>
                {app || "Desktop"}
              </Text>
            </Row>
            <Spacer />
            {ringState.mode && (
              <Row align="center" gap={5} height={20} paddingX={8} radius={6} background={PALETTE.badge}>
                <Icon name="keyboard" size={11} weight="bold" color={PALETTE.onBadge} />
                <Text size={11.5} weight="semibold" color={PALETTE.onBadge}>
                  {ringState.mode}
                </Text>
              </Row>
            )}
            <Row
              height={24}
              radius={7}
              align="center"
              gap={11}
              paddingX={10}
              background={open ? SELECTED : "clear"}
              hover={{ background: open ? SELECTED : HOVER }}
              spring="snappy"
              onClick={() => setOpen((wasOpen) => !wasOpen)}
            >
              {stats.cpu >= 85 && (
                <Row align="center" gap={4}>
                  <Icon name="cpu" size={12} weight="semibold" color={ALERT} />
                  <Text size={12} weight="semibold" color={ALERT} tabular>
                    {`${Math.round(stats.cpu)}%`}
                  </Text>
                </Row>
              )}
              <Icon
                name={network.connected ? "wifi" : "wifi.slash"}
                size={12.5}
                weight="semibold"
                color={network.connected ? TEXT : ALERT}
              />
              <Icon
                name={speakerIcon(audio.volume, audio.muted)}
                size={12.5}
                weight="semibold"
                color={TEXT}
              />
              {battery.hasBattery && (
                <Row align="center" gap={5}>
                  <Icon
                    name={batteryIcon(battery.percent, battery.charging)}
                    width={22}
                    size={12.5}
                    weight="semibold"
                    color={lowBattery ? ALERT : TEXT}
                  />
                  <Text size={12.5} weight="semibold" color={lowBattery ? ALERT : TEXT} tabular>
                    {`${battery.percent}%`}
                  </Text>
                </Row>
              )}
              <Text size={12.5} weight="medium" color={DIM}>
                {shortDate(now)}
              </Text>
              <Text size={12.5} weight="semibold" color={TEXT} tabular>
                {shortTime(now)}
              </Text>
              <Icon name="switch.2" size={12.5} weight="semibold" color={TEXT} />
            </Row>
          </Row>
        </Stack>
      </Surface>
      {open && (
        <ControlCenter
          at="bottom-right"
          marginY={BAR_HEIGHT + 8}
          palette={PALETTE}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
