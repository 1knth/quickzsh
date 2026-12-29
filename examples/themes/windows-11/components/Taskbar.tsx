import {
  Box,
  Column,
  Icon,
  Image,
  Row,
  setLevel,
  Stack,
  Surface,
  Text,
  useAudio,
  useBattery,
  useClock,
  useNetwork,
  useReservedBottom,
  useScreen,
  type usePopup,
} from "quickzsh";
import { colors, menuStyle } from "..";
import { openPath, useApps, type App } from "../apps";
import { batteryIcon, shortDate, shortTime } from "../system";
import { CONTENT_WIDTH, Flyout, FLYOUT_WIDTH } from "./Flyout";
import { AppMenu } from "./menus/AppMenu";

export const TASKBAR_HEIGHT = 52;
const BUTTON_WIDTH = 46;
const BUTTON_HEIGHT = 44;
const GAP = 3;
const SEARCH_WIDTH = 190;
const TRAY_WIDTH = 240;

type Popup = ReturnType<typeof usePopup<string>>;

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

function AppButton({ app, menuOpen, onMenu }: { app: App; menuOpen: boolean; onMenu: () => void }) {
  const markerWidth = app.active ? 18 : 6;
  return (
    <Stack
      width={BUTTON_WIDTH}
      height={BUTTON_HEIGHT}
      radius={7}
      background={app.active || menuOpen ? colors.button : "clear"}
      hover={{ background: colors.button }}
      press={{ scale: 0.92 }}
      onClick={() => openPath(app.path)}
      onRightClick={onMenu}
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

function Tray({ popup }: { popup: Popup }) {
  const { now } = useClock(60_000);
  const { volume, muted } = useAudio();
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
        background={popup.open === "settings" ? colors.button : "clear"}
        hover={{ background: colors.button }}
        onClick={() => popup.toggle("settings")}
        onScroll={(delta) => setLevel("volume", Math.max(0, Math.min(100, volume + Math.sign(delta) * 5)))}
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
        background={popup.open === "calendar" ? colors.button : "clear"}
        hover={{ background: colors.button }}
        onClick={() => popup.toggle("calendar")}
      >
        <Text size={12} weight="medium" color={colors.text} tabular>
          {shortTime(now)}
        </Text>
        <Text size={12} weight="medium" color={colors.text} tabular>
          {shortDate(now)}
        </Text>
      </Column>
    </Row>
  );
}

export function Taskbar({ popup }: { popup: Popup }) {
  const apps = useApps();
  const { displays, width: fallbackWidth } = useScreen();
  const keepWindowsClear = useReservedBottom(TASKBAR_HEIGHT);
  const screenWidth = displays.find(({ x, y }) => x === 0 && y === 0)?.width ?? fallbackWidth;
  const appsWidth = screenWidth - TRAY_WIDTH * 2 - SEARCH_WIDTH - BUTTON_WIDTH;
  const visibleApps = apps.slice(0, Math.max(0, Math.floor(appsWidth / (BUTTON_WIDTH + GAP))));
  const startOpen = popup.open === "start";
  const menuIndex = visibleApps.findIndex(({ path }) => path === popup.open);
  const menuApp = visibleApps[menuIndex];
  const buttonsWidth = (visibleApps.length + 1) * (BUTTON_WIDTH + GAP) + SEARCH_WIDTH;
  const menuCenter =
    (screenWidth + buttonsWidth) / 2 - (visibleApps.length - menuIndex) * (BUTTON_WIDTH + GAP) + GAP + BUTTON_WIDTH / 2;
  const closeMenu = () => popup.close(menuApp!.path);

  return (
    <>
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
              background={startOpen ? colors.button : "clear"}
              hover={{ background: colors.button }}
              press={{ scale: 0.92 }}
              onClick={() => popup.toggle("start")}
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
              background={startOpen ? colors.onAccent : colors.button}
              hover={{ background: colors.onAccent }}
              onClick={() => popup.toggle("start")}
            >
              <Icon name="magnifyingglass" size={13} weight="semibold" color={colors.text} />
              <Text size={13} weight="medium" color={colors.mutedText}>
                Search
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
          </Row>
          <Tray popup={popup} />
        </Stack>
      </Surface>
      {menuApp && (
        <Flyout
          name="app"
          anchor="bottom-left"
          x={Math.round(Math.max(8, Math.min(screenWidth - FLYOUT_WIDTH - 8, menuCenter - FLYOUT_WIDTH / 2)))}
          onClose={closeMenu}
        >
          <AppMenu path={menuApp.path} name={menuApp.name} style={menuStyle} width={CONTENT_WIDTH} onClose={closeMenu} />
        </Flyout>
      )}
    </>
  );
}
