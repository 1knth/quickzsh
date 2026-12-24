/** @jsxImportSource quickzsh */
import {
  Box,
  Column,
  Icon,
  Path,
  Row,
  Spacer,
  Stack,
  Surface,
  Text,
  useAudio,
  useBattery,
  useClock,
  useControl,
  useDisk,
  useNetwork,
  useScreen,
  useState,
  useSystemStats,
  type Child,
} from "quickzsh";
import { AppIcon } from "./AppIcon";
import { activate, openApp, openSettings, useTaskbarApps, type TaskbarApp } from "./apps";
import { batteryIcon, shortTime } from "./format";
import { toggleMute, useWorkspaces } from "./mac";
import { PinMenu } from "./PinMenu";
import { ring, useRing } from "./ring";

const TASKBAR_HEIGHT = 40;
const BUTTON_WIDTH = 48;
const WORKSPACE_WIDTH = 30;
const TRAY_WIDTH = 254;
const TASKBAR = "#101114f2";
const MENU = "#1f2023f7";
const ACCENT = "#0078d7";
const UNDERLINE = "#76b9ed";
const URGENT = "#ff8c00";
const TEXT = "#ffffff";
const DIM = "#ffffff9c";
const HOVER = "#ffffff1f";
const LOGO =
  "M0 2.3L6.5 1.4V7.6H0ZM7.3 1.3L16 0V7.6H7.3ZM0 8.4H6.5V14.6L0 13.7ZM7.3 8.4H16V16L7.3 14.7Z";

const TILE = 100;
const TILE_GAP = 4;
const MAX_LISTED_APPS = 7;

function TaskbarButton({
  width = BUTTON_WIDTH,
  active = false,
  onClick,
  onRightClick,
  children,
}: {
  width?: number;
  active?: boolean;
  onClick?: () => void;
  onRightClick?: () => void;
  children?: Child;
}) {
  return (
    <Stack
      width={width}
      height={TASKBAR_HEIGHT}
      background={active ? HOVER : "clear"}
      hover={{ background: HOVER }}
      onClick={onClick}
      onRightClick={onRightClick}
    >
      {children}
    </Stack>
  );
}

function Tile({
  label,
  wide = false,
  color = ACCENT,
  onClick,
  children,
}: {
  label: string;
  wide?: boolean;
  color?: string;
  onClick?: () => void;
  children?: Child;
}) {
  const width = wide ? TILE * 2 + TILE_GAP : TILE;
  return (
    <Stack width={width} height={TILE} background={color} press={{ scale: 0.96 }} onClick={onClick}>
      {children}
      <Text position="absolute" x={8} bottom={6} size={12} color={TEXT} maxWidth={width - 16}>
        {label}
      </Text>
    </Stack>
  );
}

function LiveNumber({ children }: { children: string }) {
  return (
    <Text size={32} weight="light" color={TEXT} tabular>
      {children}
    </Text>
  );
}

function LiveTiles() {
  const { now } = useClock();
  const { cpu, memoryPercent } = useSystemStats();
  const { usedPercent } = useDisk();
  const { percent } = useBattery();
  const weekday = now.toLocaleDateString("en-US", { weekday: "long" });
  const month = now.toLocaleDateString("en-US", { month: "long" });
  return (
    <Column gap={TILE_GAP}>
      <Row gap={TILE_GAP}>
        <Tile label="Calendar" wide onClick={() => openApp("Calendar")}>
          <Row align="center" gap={14}>
            <Text size={48} weight="light" color={TEXT} tabular>
              {`${now.getDate()}`}
            </Text>
            <Column>
              <Text size={15} color={TEXT}>
                {weekday}
              </Text>
              <Text size={13} color="#ffffffc4">
                {month}
              </Text>
            </Column>
          </Row>
        </Tile>
        <Tile label="Battery" color="#107c10">
          <LiveNumber>{`${percent}%`}</LiveNumber>
        </Tile>
      </Row>
      <Row gap={TILE_GAP}>
        <Tile label="Processor">
          <LiveNumber>{`${Math.round(cpu)}%`}</LiveNumber>
        </Tile>
        <Tile label="Memory" color="#5c2d91">
          <LiveNumber>{`${Math.round(memoryPercent)}%`}</LiveNumber>
        </Tile>
        <Tile label="Storage" color="#ca5010">
          <LiveNumber>{`${Math.round(usedPercent)}%`}</LiveNumber>
        </Tile>
      </Row>
    </Column>
  );
}

interface AppsProps {
  apps: TaskbarApp[];
  onOpen: (app: TaskbarApp) => void;
}

function AppTiles({ apps, onOpen }: AppsProps) {
  const rows = [apps.slice(0, 3), apps.slice(3, 6)];
  return (
    <Column gap={TILE_GAP}>
      {rows.map((row, index) => (
        <Row key={index} gap={TILE_GAP}>
          {row.map((app) => (
            <Tile key={app.name} label={app.name} color="#ffffff17" onClick={() => onOpen(app)}>
              <AppIcon appName={app.name} size={44} />
            </Tile>
          ))}
        </Row>
      ))}
    </Column>
  );
}

function AppList({ apps, onOpen }: AppsProps) {
  const sorted = apps.slice(0, MAX_LISTED_APPS).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Column width={248} paddingTop={8}>
      {sorted.map((app, index) => (
        <Column key={app.name}>
          {app.name[0] !== sorted[index - 1]?.name[0] && (
            <Row height={34} align="center" paddingX={12}>
              <Text size={13} weight="medium" color={TEXT}>
                {app.name[0]}
              </Text>
            </Row>
          )}
          <Row
            height={38}
            align="center"
            gap={12}
            paddingX={8}
            hover={{ background: HOVER }}
            onClick={() => onOpen(app)}
          >
            <AppIcon appName={app.name} size={28} />
            <Text size={13} color={TEXT}>
              {app.name}
            </Text>
          </Row>
        </Column>
      ))}
    </Column>
  );
}

function StartMenu({ apps, onClose }: { apps: TaskbarApp[]; onClose: () => void }) {
  const open = (app: TaskbarApp) => {
    activate(app);
    onClose();
  };
  return (
    <Surface
      id="windows-10-start"
      at="bottom-left"
      marginX={0}
      marginY={TASKBAR_HEIGHT}
      width={652}
      height={548}
      radius={0}
      background={MENU}
      rememberPosition={false}
      enter="slide-up"
      exit="fade"
      onClickOutside={onClose}
    >
      <Row height={548}>
        <Column width={48} align="center" paddingTop={16} paddingBottom={16} gap={24}>
          <Icon name="line.3.horizontal" size={16} color={TEXT} />
          <Spacer />
          <Icon name="person.crop.circle" size={17} color={TEXT} />
          <Icon name="doc" size={16} color={TEXT} onClick={() => openApp("Finder")} />
          <Icon name="photo" size={16} color={TEXT} onClick={() => openApp("Photos")} />
          <Icon
            name="gearshape"
            size={17}
            color={TEXT}
            onClick={() => openApp("System Settings")}
          />
          <Icon name="power" size={16} color={TEXT} />
        </Column>
        <AppList apps={apps} onOpen={open} />
        <Column paddingLeft={22} paddingTop={12} gap={8}>
          <Text size={13} weight="medium" color={TEXT}>
            This Mac
          </Text>
          <LiveTiles />
          <Text size={13} weight="medium" color={TEXT} paddingTop={8}>
            Apps
          </Text>
          <AppTiles apps={apps} onOpen={open} />
        </Column>
      </Row>
    </Surface>
  );
}

export default function Windows10() {
  const { now } = useClock();
  const { muted } = useAudio();
  const { connected } = useNetwork();
  const { percent } = useBattery();
  const { width } = useScreen();
  const workspaces = useWorkspaces();
  const { apps, togglePin } = useTaskbarApps();
  const [open, setOpen] = useState(false);
  const [menuApp, setMenuApp] = useState("");
  useControl("windows-10", ([command]) => setOpen(command === "open"));

  const time = shortTime(now);
  const date = now.toLocaleDateString("en-US");

  const workspacesWidth = workspaces.length * WORKSPACE_WIDTH;
  const room = width - BUTTON_WIDTH - workspacesWidth - apps.length * BUTTON_WIDTH - TRAY_WIDTH;
  const searchWidth = Math.max(BUTTON_WIDTH, Math.min(320, room));
  const appsLeft = BUTTON_WIDTH + searchWidth + workspacesWidth;
  const menuIndex = apps.findIndex((app) => app.name === menuApp);

  if (useRing().fullscreen) return null;

  return (
    <>
      {open && <StartMenu apps={apps} onClose={() => setOpen(false)} />}
      {menuIndex >= 0 && (
        <PinMenu
          app={apps[menuIndex]}
          iconCenter={appsLeft + (menuIndex + 0.5) * BUTTON_WIDTH}
          bottom={TASKBAR_HEIGHT}
          radius={0}
          background={MENU}
          color={TEXT}
          hover={HOVER}
          onTogglePin={togglePin}
          onClose={() => setMenuApp("")}
        />
      )}
      <Surface
        id="windows-10"
        at="bottom-left"
        marginX={0}
        marginY={0}
        width="100%"
        height={TASKBAR_HEIGHT}
        radius={0}
        background={TASKBAR}
        rememberPosition={false}
      >
        <Row height={TASKBAR_HEIGHT} align="center">
          <TaskbarButton active={open} onClick={() => setOpen(!open)}>
            <Path
              d={LOGO}
              width={16}
              height={16}
              viewBox={[0, 0, 16, 16]}
              fill={open ? UNDERLINE : TEXT}
            />
          </TaskbarButton>
          <Row
            onClick={() => openApp("Launchpad")}
            width={searchWidth}
            height={TASKBAR_HEIGHT}
            align="center"
            gap={12}
            paddingX={13}
            background="#ffffff17"
            borderColor="#ffffff2e"
            borderWidth={1}
          >
            <Icon name="magnifyingglass" size={14} color={TEXT} />
            {searchWidth > 180 && (
              <Text size={13.5} color={DIM}>
                Type here to search
              </Text>
            )}
          </Row>
          {workspaces.length > 0 && (
            <Row onScroll={(deltaY) => ring.cycleWorkspace(deltaY)}>
              {workspaces.map(({ name, label, focused, urgent }) => (
                <TaskbarButton
                  key={name}
                  width={WORKSPACE_WIDTH}
                  active={focused}
                  onClick={() => ring.focusWorkspace(name)}
                >
                  <Text size={13} color={urgent ? URGENT : focused ? TEXT : DIM} tabular>
                    {label}
                  </Text>
                </TaskbarButton>
              ))}
            </Row>
          )}
          {apps.map((app) => (
            <TaskbarButton
              key={app.name}
              active={app.focused}
              onClick={() => activate(app)}
              onRightClick={() => setMenuApp(app.name)}
            >
              <AppIcon appName={app.name} size={26} />
              {app.running && (
                <Box
                  position="absolute"
                  x={app.focused ? 0 : 5}
                  bottom={0}
                  width={app.focused ? 48 : 38}
                  height={2}
                  background={app.urgent ? URGENT : UNDERLINE}
                  opacity={app.onScreen || app.urgent ? 1 : 0.4}
                  spring="snappy"
                />
              )}
            </TaskbarButton>
          ))}
          <Spacer />
          <TaskbarButton width={28}>
            <Icon name="chevron.up" size={11} weight="semibold" color={TEXT} />
          </TaskbarButton>
          <TaskbarButton
            width={32}
            onClick={() => openSettings("com.apple.Battery-Settings.extension")}
          >
            <Icon name={batteryIcon(percent)} size={15} color={TEXT} />
          </TaskbarButton>
          <TaskbarButton
            width={28}
            onClick={() => openSettings("com.apple.wifi-settings-extension")}
          >
            <Icon name={connected ? "wifi" : "wifi.slash"} size={14} color={TEXT} />
          </TaskbarButton>
          <TaskbarButton width={28} onClick={toggleMute}>
            <Icon name={muted ? "speaker.slash" : "speaker.wave.2"} size={14} color={TEXT} />
          </TaskbarButton>
          <TaskbarButton width={84} onClick={() => openApp("Calendar")}>
            <Column align="center" gap={1}>
              <Text size={12} color={TEXT} tabular>
                {time}
              </Text>
              <Text size={12} color={TEXT} tabular>
                {date}
              </Text>
            </Column>
          </TaskbarButton>
          <TaskbarButton>
            <Icon name="text.bubble" size={16} color={TEXT} />
          </TaskbarButton>
          <Box width={1} height={TASKBAR_HEIGHT} background="#ffffff33" />
          <Spacer width={5} />
        </Row>
      </Surface>
    </>
  );
}
