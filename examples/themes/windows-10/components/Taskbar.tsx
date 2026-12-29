import {
  Box,
  Column,
  Icon,
  Image,
  Path,
  Row,
  setLevel,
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
  type usePopup,
} from "quickzsh";
import { colors, menuStyle } from "..";
import { openPath, type App } from "../apps";
import { batteryIcon, shortDate, shortTime } from "../system";
import { CONTENT_WIDTH, Flyout, FLYOUT_WIDTH } from "./Flyout";
import { AppMenu } from "./menus/AppMenu";

export const TASKBAR_HEIGHT = 44;
const START_WIDTH = 48;
const SEARCH_WIDTH = 250;
const APP_WIDTH = 50;
const TRAY_WIDTH = 280;

type Popup = ReturnType<typeof usePopup<string>>;

const LOGO =
  "M0 2.3L6.5 1.4V7.6H0ZM7.3 1.3L16 0V7.6H7.3ZM0 8.4H6.5V14.6L0 13.7ZM7.3 8.4H16V16L7.3 14.7Z";

function BarButton({
  width,
  background = "clear",
  onClick,
  onRightClick,
  onScroll,
  children,
}: {
  width: number;
  background?: string;
  onClick: () => void;
  onRightClick?: () => void;
  onScroll?: (deltaY: number) => void;
  children: Child;
}) {
  return (
    <Stack
      width={width}
      height={TASKBAR_HEIGHT}
      background={background}
      hover={{ background: background === "clear" ? colors.hover : background }}
      onClick={onClick}
      onRightClick={onRightClick}
      onScroll={onScroll}
    >
      {children}
    </Stack>
  );
}

function AppButton({ app, menuOpen, onMenu }: { app: App; menuOpen: boolean; onMenu: () => void }) {
  const inset = app.active ? 0 : 6;
  return (
    <BarButton
      width={APP_WIDTH}
      background={app.active || menuOpen ? colors.hover : "clear"}
      onClick={() => openPath(app.path)}
      onRightClick={onMenu}
    >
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

function Tray({ popup }: { popup: Popup }) {
  const { now } = useClock(60_000);
  const { volume, muted } = useAudio();
  const { connected } = useNetwork();
  const battery = useBattery();
  const opens = (name: string) => ({
    background: popup.open === name ? colors.hover : "clear",
    onClick: () => popup.toggle(name),
  });
  return (
    <Row height={TASKBAR_HEIGHT} align="center">
      {battery.hasBattery && (
        <BarButton width={38} {...opens("battery")}>
          <Icon name={batteryIcon(battery.percent, battery.charging)} size={16} color={colors.text} />
        </BarButton>
      )}
      <BarButton width={34} {...opens("wifi")}>
        <Icon name={connected ? "wifi" : "wifi.slash"} size={15} color={colors.text} />
      </BarButton>
      <BarButton
        width={34}
        {...opens("sound")}
        onScroll={(delta) => setLevel("volume", Math.max(0, Math.min(100, volume + Math.sign(delta) * 5)))}
      >
        <Icon name={muted ? "speaker.slash.fill" : "speaker.wave.2.fill"} size={14} color={colors.text} />
      </BarButton>
      <BarButton width={88} {...opens("calendar")}>
        <Column align="center" gap={1}>
          <Text size={12} weight="medium" color={colors.text} tabular>
            {shortTime(now)}
          </Text>
          <Text size={12} weight="medium" color={colors.text} tabular>
            {shortDate(now)}
          </Text>
        </Column>
      </BarButton>
      <BarButton width={42} {...opens("actions")}>
        <Icon name="text.bubble" size={16} color={colors.text} />
      </BarButton>
    </Row>
  );
}

export function Taskbar({ apps, popup }: { apps: App[]; popup: Popup }) {
  const { displays, width: fallbackWidth } = useScreen();
  const keepWindowsClear = useReservedBottom(TASKBAR_HEIGHT);
  const screenWidth = displays.find(({ x, y }) => x === 0 && y === 0)?.width ?? fallbackWidth;
  const appsLeft = START_WIDTH + SEARCH_WIDTH;
  const visibleApps = apps.slice(0, Math.max(0, Math.floor((screenWidth - appsLeft - TRAY_WIDTH) / APP_WIDTH)));
  const startOpen = popup.open === "start";
  const menuIndex = visibleApps.findIndex(({ path }) => path === popup.open);
  const menuApp = visibleApps[menuIndex];
  const closeMenu = () => popup.close(menuApp!.path);

  return (
    <>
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
          <BarButton width={START_WIDTH} background={startOpen ? colors.accent : "clear"} onClick={() => popup.toggle("start")}>
            <Path d={LOGO} width={17} height={17} viewBox={[0, 0, 16, 16]} fill={colors.text} />
          </BarButton>
          <Row
            width={SEARCH_WIDTH}
            height={TASKBAR_HEIGHT}
            align="center"
            gap={11}
            paddingX={14}
            background={startOpen ? colors.hover : colors.search}
            hover={{ background: colors.hover }}
            onClick={() => popup.toggle("start")}
          >
            <Icon name="magnifyingglass" size={14} color={colors.mutedText} />
            <Text size={13.5} color={colors.mutedText}>
              Type here to search
            </Text>
          </Row>
          {visibleApps.map((app) => (
            <AppButton
              key={app.path}
              app={app}
              menuOpen={app === menuApp}
              onMenu={() => popup.toggle(app.path)}
            />
          ))}
          <Spacer />
          <Tray popup={popup} />
        </Row>
      </Surface>
      {menuApp && (
        <Flyout
          name="app"
          x={Math.min(appsLeft + menuIndex * APP_WIDTH, screenWidth - FLYOUT_WIDTH)}
          onClose={closeMenu}
        >
          <AppMenu path={menuApp.path} name={menuApp.name} style={menuStyle} width={CONTENT_WIDTH} onClose={closeMenu} />
        </Flyout>
      )}
    </>
  );
}
