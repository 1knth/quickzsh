import {
  Box,
  Column,
  Icon,
  Image,
  Row,
  Stack,
  Surface,
  Text,
  useAudio,
  useBattery,
  useClock,
  useNetwork,
  useReservedBottom,
  useScreen,
} from "quickzsh";
import { colors } from "..";
import { openPath, useApps, type App } from "../apps";
import { batteryIcon, openApp, openAppLauncher, openSettings, shortDate, shortTime } from "../system";

export const TASKBAR_HEIGHT = 52;
const BUTTON_WIDTH = 46;
const BUTTON_HEIGHT = 44;
const GAP = 3;
const SEARCH_WIDTH = 190;
const TRAY_WIDTH = 240;

function Logo() {
  return (
    <Column gap={1.5}>
      <Row gap={1.5}>
        <Box width={11.5} height={11.5} background="#45c8ff" />
        <Box width={11.5} height={11.5} background="#2ba0ee" />
      </Row>
      <Row gap={1.5}>
        <Box width={11.5} height={11.5} background="#2ba0ee" />
        <Box width={11.5} height={11.5} background="#0a6ad4" />
      </Row>
    </Column>
  );
}

function AppButton({ app }: { app: App }) {
  const markerWidth = app.active ? 18 : 6;
  return (
    <Stack
      width={BUTTON_WIDTH}
      height={BUTTON_HEIGHT}
      radius={7}
      background={app.active ? colors.button : "clear"}
      hover={{ background: colors.button }}
      press={{ scale: 0.92 }}
      onClick={() => openPath(app.path)}
    >
      <Image src={app.path} width={34} height={34} />
      {app.running && (
        <Box
          position="absolute"
          x={(BUTTON_WIDTH - markerWidth) / 2}
          bottom={1}
          width={markerWidth}
          height={3}
          radius={1.5}
          background={app.active ? colors.accent : colors.mutedText}
          spring="snappy"
        />
      )}
    </Stack>
  );
}

function Tray({ settingsOpen, onSettings }: { settingsOpen: boolean; onSettings: () => void }) {
  const { now } = useClock(60_000);
  const { muted } = useAudio();
  const { connected } = useNetwork();
  const battery = useBattery();
  return (
    <Row position="absolute" right={10} y={0} height={TASKBAR_HEIGHT} align="center" gap={4}>
      <Row
        height={42}
        align="center"
        gap={11}
        paddingX={11}
        radius={7}
        background={settingsOpen ? colors.button : "clear"}
        hover={{ background: colors.button }}
        onClick={onSettings}
      >
        <Icon name={connected ? "wifi" : "wifi.slash"} size={15} color={colors.text} />
        <Icon name={muted ? "speaker.slash.fill" : "speaker.wave.2.fill"} size={14} color={colors.text} />
        {battery.hasBattery && (
          <Icon name={batteryIcon(battery.percent, battery.charging)} size={16} color={colors.text} />
        )}
      </Row>
      <Column
        height={42}
        align="end"
        justify="center"
        gap={1}
        paddingX={8}
        radius={7}
        hover={{ background: colors.button }}
        onClick={() => openApp("Calendar")}
      >
        <Text size={12} weight="medium" color={colors.text} tabular>
          {shortTime(now)}
        </Text>
        <Text size={12} weight="medium" color={colors.text} tabular>
          {shortDate(now)}
        </Text>
      </Column>
      <Stack
        width={32}
        height={42}
        radius={7}
        hover={{ background: colors.button }}
        onClick={() => openSettings("com.apple.Notifications-Settings.extension")}
      >
        <Icon name="bell" size={15} color={colors.text} />
      </Stack>
    </Row>
  );
}

export function Taskbar({ settingsOpen, onSettings }: { settingsOpen: boolean; onSettings: () => void }) {
  const apps = useApps();
  const { displays, width: fallbackWidth } = useScreen();
  const keepWindowsClear = useReservedBottom(TASKBAR_HEIGHT);
  const screenWidth = displays.find(({ x, y }) => x === 0 && y === 0)?.width ?? fallbackWidth;
  const appsWidth = screenWidth - TRAY_WIDTH * 2 - SEARCH_WIDTH - BUTTON_WIDTH;
  const appCount = Math.floor(appsWidth / (BUTTON_WIDTH + GAP));

  return (
    <Surface
      id="windows-11"
      anchor="bottom-left"
      screen="primary"
      marginX={0}
      marginY={0}
      width="100%"
      height={TASKBAR_HEIGHT}
      radius={0}
      glass="popover"
      appearance="light"
      shadow={false}
      rememberPosition={false}
      reserveSpace={keepWindowsClear}
    >
      <Stack width={screenWidth} height={TASKBAR_HEIGHT} background={colors.frost}>
        <Box position="absolute" x={0} y={0} width={screenWidth} height={1} background={colors.edge} />
        <Row height={TASKBAR_HEIGHT} align="center" gap={GAP}>
          <Stack
            width={BUTTON_WIDTH}
            height={BUTTON_HEIGHT}
            radius={7}
            hover={{ background: colors.button }}
            press={{ scale: 0.92 }}
            onClick={openAppLauncher}
          >
            <Logo />
          </Stack>
          <Row
            width={SEARCH_WIDTH}
            height={36}
            radius={18}
            align="center"
            gap={9}
            paddingX={13}
            background={colors.button}
            hover={{ background: colors.onAccent }}
            onClick={openAppLauncher}
          >
            <Icon name="magnifyingglass" size={13} weight="semibold" color={colors.text} />
            <Text size={13} weight="medium" color={colors.mutedText}>
              Search
            </Text>
          </Row>
          {apps.slice(0, appCount).map((app) => (
            <AppButton key={app.path} app={app} />
          ))}
        </Row>
        <Tray settingsOpen={settingsOpen} onSettings={onSettings} />
      </Stack>
    </Surface>
  );
}
