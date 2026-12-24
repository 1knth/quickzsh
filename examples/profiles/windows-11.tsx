/** @jsxImportSource quickzsh */
import {
  Box,
  Column,
  Icon,
  Path,
  Row,
  Slider,
  Spacer,
  Stack,
  Surface,
  Text,
  useAppearance,
  useAudio,
  useBattery,
  useClock,
  useControl,
  useNetwork,
  useScreen,
  useState,
} from "quickzsh";
import { AppIcon } from "./AppIcon";
import { activate, openApp, openSettings, useTaskbarApps } from "./apps";
import { batteryIcon, shortTime } from "./format";
import { setVolume, toggleMute, useWorkspaces } from "./mac";
import { PinMenu } from "./PinMenu";
import { ring, useRing } from "./ring";

const TASKBAR_HEIGHT = 48;
const BUTTON_WIDTH = 44;
const GAP = 4;
const TRAY_WIDTH = 262;
const TASKBAR = "#eef3faf0";
const PANEL = "#f1f5fbfa";
const INK = "#1b1b1f";
const DIM = "#5d6069";
const ACCENT = "#0067c0";
const URGENT = "#d83b01";
const HIGHLIGHT = "#ffffffc4";
const OUTLINE = "#0000001a";
const PANEL_WIDTH = 362;

function QuickToggle({
  icon,
  label,
  on,
  onClick,
}: {
  icon: string;
  label: string;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <Column width={100} align="center" gap={7} onClick={onClick}>
      <Stack
        width={100}
        height={48}
        radius={6}
        background={on ? ACCENT : "#ffffff"}
        borderColor={on ? ACCENT : OUTLINE}
        borderWidth={1}
        press={{ scale: 0.97 }}
      >
        <Icon name={icon} size={17} color={on ? "#ffffff" : INK} />
      </Stack>
      <Text size={12} color={INK}>
        {label}
      </Text>
    </Column>
  );
}

function QuickSettings({ onClose }: { onClose: () => void }) {
  const { volume, muted } = useAudio();
  const { connected } = useNetwork();
  const { percent, lowPowerMode, charging } = useBattery();
  const { dark } = useAppearance();
  return (
    <Surface
      id="windows-11-quick-settings"
      at="bottom-right"
      marginX={12}
      marginY={TASKBAR_HEIGHT + 12}
      width={PANEL_WIDTH}
      radius={9}
      background={PANEL}
      borderColor={OUTLINE}
      borderWidth={1}
      rememberPosition={false}
      enter="slide-up"
      exit="fade"
      onClickOutside={onClose}
    >
      <Column>
        <Column padding={22} gap={20}>
          <Row justify="between">
            <QuickToggle
              icon="wifi"
              label="Wi‑Fi"
              on={connected}
              onClick={() => openSettings("com.apple.wifi-settings-extension")}
            />
            <QuickToggle icon="speaker.slash.fill" label="Mute" on={muted} onClick={toggleMute} />
            <QuickToggle
              icon="leaf.fill"
              label="Low power"
              on={lowPowerMode}
              onClick={() => openSettings("com.apple.Battery-Settings.extension")}
            />
          </Row>
          <Row justify="between">
            <QuickToggle
              icon="circle.lefthalf.filled"
              label="Dark mode"
              on={dark}
              onClick={() => openSettings("com.apple.Appearance-Settings.extension")}
            />
            <QuickToggle
              icon="display"
              label="Displays"
              on={false}
              onClick={() => openSettings("com.apple.Displays-Settings.extension")}
            />
            <QuickToggle
              icon="accessibility"
              label="Accessibility"
              on={false}
              onClick={() => openSettings("com.apple.Accessibility-Settings.extension")}
            />
          </Row>
          <Row align="center" gap={14}>
            <Icon name="speaker.wave.2.fill" size={16} color={INK} />
            <Slider
              width={250}
              value={volume / 100}
              fillColor={ACCENT}
              trackColor="#00000038"
              knobSize={18}
              showKnobOnHover={false}
              onCommit={(value) => setVolume(Math.round(value * 100))}
            />
            <Text size={12.5} color={INK} tabular>
              {`${volume}`}
            </Text>
          </Row>
        </Column>
        <Row height={46} align="center" paddingX={20} gap={7} background="#0000000d">
          <Icon name={charging ? "battery.100.bolt" : batteryIcon(percent)} size={16} color={INK} />
          <Text size={12.5} color={INK} tabular>
            {`${percent}%`}
          </Text>
          <Spacer />
          <Icon name="gearshape" size={15} color={INK} onClick={() => openApp("System Settings")} />
        </Row>
      </Column>
    </Surface>
  );
}

export default function Windows11() {
  const { now } = useClock();
  const { muted } = useAudio();
  const { connected } = useNetwork();
  const { percent } = useBattery();
  const { width } = useScreen();
  const workspaces = useWorkspaces();
  const { apps, togglePin } = useTaskbarApps();
  const [open, setOpen] = useState(false);
  const [menuApp, setMenuApp] = useState("");
  useControl("windows-11", ([command]) => setOpen(command === "open"));

  const time = shortTime(now);
  const date = now.toLocaleDateString("en-US");

  const buttonsWidth = BUTTON_WIDTH + GAP + apps.length * (BUTTON_WIDTH + GAP);
  const searchWidth = Math.max(BUTTON_WIDTH, Math.min(190, width - 2 * TRAY_WIDTH - buttonsWidth));
  const appsRight = (width + buttonsWidth + searchWidth) / 2;
  const menuIndex = apps.findIndex((app) => app.name === menuApp);

  if (useRing().fullscreen) return null;

  return (
    <>
      {open && <QuickSettings onClose={() => setOpen(false)} />}
      {menuIndex >= 0 && (
        <PinMenu
          app={apps[menuIndex]}
          iconCenter={
            appsRight - (apps.length - 1 - menuIndex) * (BUTTON_WIDTH + GAP) - BUTTON_WIDTH / 2
          }
          bottom={TASKBAR_HEIGHT + 8}
          radius={8}
          background={PANEL}
          color={INK}
          hover={OUTLINE}
          onTogglePin={togglePin}
          onClose={() => setMenuApp("")}
        />
      )}
      <Surface
        id="windows-11"
        at="bottom-left"
        marginX={0}
        marginY={0}
        width="100%"
        height={TASKBAR_HEIGHT}
        radius={0}
        background={TASKBAR}
        rememberPosition={false}
      >
        <Stack height={TASKBAR_HEIGHT} align="stretch">
          <Row height={TASKBAR_HEIGHT} align="center" justify="center" gap={GAP}>
            <Stack
              width={BUTTON_WIDTH}
              height={40}
              radius={5}
              hover={{ background: HIGHLIGHT }}
              onClick={() => openApp("Launchpad")}
            >
              <Box
                width={22}
                height={22}
                gradient={["#33bdf2", "#0a63d1"]}
                gradientDirection="diagonal"
                radius={2}
              />
              <Path
                d="M11 0V22M0 11H22"
                width={22}
                height={22}
                viewBox={[0, 0, 22, 22]}
                stroke="#eef3fa"
                strokeWidth={1.6}
              />
            </Stack>
            <Row
              onClick={() => openApp("Launchpad")}
              width={searchWidth}
              height={34}
              radius={17}
              align="center"
              gap={9}
              paddingX={13}
              background={HIGHLIGHT}
              borderColor={OUTLINE}
              borderWidth={1}
            >
              <Icon name="magnifyingglass" size={13} weight="semibold" color={INK} />
              {searchWidth > 90 && (
                <Text size={13.5} color={DIM}>
                  Search
                </Text>
              )}
            </Row>
            {apps.map((app) => (
              <Stack
                key={app.name}
                width={BUTTON_WIDTH}
                height={40}
                radius={5}
                background={app.focused ? HIGHLIGHT : "clear"}
                hover={{ background: HIGHLIGHT }}
                press={{ scale: 0.92 }}
                onClick={() => activate(app)}
                onRightClick={() => setMenuApp(app.name)}
              >
                <AppIcon appName={app.name} size={29} />
                {app.running && (
                  <Box
                    position="absolute"
                    x={app.focused ? 14 : 19}
                    bottom={0}
                    width={app.focused ? 16 : 6}
                    height={3}
                    radius={1.5}
                    background={app.urgent ? URGENT : app.focused ? ACCENT : "#7d828c"}
                    opacity={app.onScreen || app.urgent ? 1 : 0.4}
                    spring="snappy"
                  />
                )}
              </Stack>
            ))}
          </Row>
          {workspaces.length > 0 && (
            <Row
              position="absolute"
              left={12}
              height={TASKBAR_HEIGHT}
              align="center"
              gap={2}
              onScroll={(deltaY) => ring.cycleWorkspace(deltaY)}
            >
              {workspaces.map(({ name, label, focused, urgent }) => (
                <Stack
                  key={name}
                  width={32}
                  height={40}
                  radius={5}
                  background={focused ? HIGHLIGHT : "clear"}
                  hover={{ background: HIGHLIGHT }}
                  onClick={() => ring.focusWorkspace(name)}
                >
                  <Text size={13} color={urgent ? URGENT : focused ? INK : DIM} tabular>
                    {label}
                  </Text>
                </Stack>
              ))}
            </Row>
          )}
          <Row position="absolute" right={12} height={TASKBAR_HEIGHT} align="center" gap={4}>
            <Row
              height={40}
              radius={5}
              align="center"
              gap={9}
              paddingX={9}
              background={open ? HIGHLIGHT : "clear"}
              hover={{ background: HIGHLIGHT }}
              onClick={() => setOpen(!open)}
            >
              <Icon name={connected ? "wifi" : "wifi.slash"} size={14} color={INK} />
              <Icon name={muted ? "speaker.slash" : "speaker.wave.2"} size={14} color={INK} />
              <Icon name={batteryIcon(percent)} size={16} color={INK} />
            </Row>
            <Column align="end" gap={1} paddingX={8}>
              <Text size={12} color={INK} tabular>
                {time}
              </Text>
              <Text size={12} color={INK} tabular>
                {date}
              </Text>
            </Column>
            <Icon name="bell" size={14} color={INK} />
          </Row>
        </Stack>
      </Surface>
    </>
  );
}
