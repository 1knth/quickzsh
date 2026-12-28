import {
  Box,
  Column,
  Icon,
  Image,
  Path,
  Row,
  setSwitch,
  Spacer,
  Stack,
  Surface,
  Text,
  useAudio,
  useBattery,
  useClock,
  useNetwork,
  useReservedBottom,
  useScreen,
  type Child,
} from "quickzsh";
import { colors } from "..";
import { openPath, type App } from "../apps";
import { batteryIcon, openApp, openAppLauncher, openSettings, shortDate, shortTime } from "../system";

export const TASKBAR_HEIGHT = 44;
const START_WIDTH = 48;
const SEARCH_WIDTH = 250;
const APP_WIDTH = 50;
const TRAY_WIDTH = 280;
const LOGO =
  "M0 2.3L6.5 1.4V7.6H0ZM7.3 1.3L16 0V7.6H7.3ZM0 8.4H6.5V14.6L0 13.7ZM7.3 8.4H16V16L7.3 14.7Z";

function BarButton({
  width,
  background = "clear",
  onClick,
  children,
}: {
  width: number;
  background?: string;
  onClick: () => void;
  children: Child;
}) {
  return (
    <Stack
      width={width}
      height={TASKBAR_HEIGHT}
      background={background}
      hover={{ background: background === "clear" ? colors.hover : background }}
      onClick={onClick}
    >
      {children}
    </Stack>
  );
}

function AppButton({ app }: { app: App }) {
  const inset = app.active ? 0 : 6;
  return (
    <BarButton width={APP_WIDTH} background={app.active ? colors.hover : "clear"} onClick={() => openPath(app.path)}>
      <Image src={app.path} width={30} height={30} />
      {app.running && (
        <Box
          position="absolute"
          x={inset}
          bottom={0}
          width={APP_WIDTH - inset * 2}
          height={3}
          background={colors.underline}
          spring="snappy"
        />
      )}
    </BarButton>
  );
}

function Tray() {
  const { now } = useClock(60_000);
  const { muted } = useAudio();
  const { connected } = useNetwork();
  const battery = useBattery();
  return (
    <Row height={TASKBAR_HEIGHT} align="center">
      {battery.hasBattery && (
        <BarButton width={38} onClick={() => openSettings("com.apple.Battery-Settings.extension")}>
          <Icon name={batteryIcon(battery.percent, battery.charging)} size={16} color={colors.text} />
        </BarButton>
      )}
      <BarButton width={34} onClick={() => openSettings("com.apple.wifi-settings-extension")}>
        <Icon name={connected ? "wifi" : "wifi.slash"} size={15} color={colors.text} />
      </BarButton>
      <BarButton width={34} onClick={() => setSwitch("muted", !muted)}>
        <Icon name={muted ? "speaker.slash.fill" : "speaker.wave.2.fill"} size={14} color={colors.text} />
      </BarButton>
      <BarButton width={88} onClick={() => openApp("Calendar")}>
        <Column align="center" gap={1}>
          <Text size={12} weight="medium" color={colors.text} tabular>
            {shortTime(now)}
          </Text>
          <Text size={12} weight="medium" color={colors.text} tabular>
            {shortDate(now)}
          </Text>
        </Column>
      </BarButton>
      <BarButton width={42} onClick={() => openSettings("com.apple.Notifications-Settings.extension")}>
        <Icon name="text.bubble" size={16} color={colors.text} />
      </BarButton>
    </Row>
  );
}

export function Taskbar({ apps, menuOpen, onStart }: { apps: App[]; menuOpen: boolean; onStart: () => void }) {
  const { displays, width: fallbackWidth } = useScreen();
  const keepWindowsClear = useReservedBottom(TASKBAR_HEIGHT);
  const screenWidth = displays.find(({ x, y }) => x === 0 && y === 0)?.width ?? fallbackWidth;
  const appCount = Math.floor((screenWidth - START_WIDTH - SEARCH_WIDTH - TRAY_WIDTH) / APP_WIDTH);

  return (
    <Surface
      id="windows-10"
      anchor="bottom-left"
      screen="primary"
      marginX={0}
      marginY={0}
      width="100%"
      height={TASKBAR_HEIGHT}
      radius={0}
      background={colors.bar}
      rememberPosition={false}
      reserveSpace={keepWindowsClear}
    >
      <Row height={TASKBAR_HEIGHT} align="center">
        <BarButton width={START_WIDTH} background={menuOpen ? colors.accent : "clear"} onClick={onStart}>
          <Path d={LOGO} width={17} height={17} viewBox={[0, 0, 16, 16]} fill={colors.text} />
        </BarButton>
        <Row
          width={SEARCH_WIDTH}
          height={TASKBAR_HEIGHT}
          align="center"
          gap={11}
          paddingX={14}
          background={colors.search}
          hover={{ background: colors.hover }}
          onClick={openAppLauncher}
        >
          <Icon name="magnifyingglass" size={14} color={colors.mutedText} />
          <Text size={13.5} color={colors.mutedText}>
            Type here to search
          </Text>
        </Row>
        {apps.slice(0, appCount).map((app) => (
          <AppButton key={app.path} app={app} />
        ))}
        <Spacer />
        <Tray />
      </Row>
    </Surface>
  );
}
