import {
  Icon,
  Row,
  setLevel,
  setSwitch,
  Stack,
  Surface,
  Text,
  useAudio,
  useBattery,
  useClock,
  useFrontApp,
  useNetwork,
  useWindowManager,
  type Anchor,
  type Child,
} from "quickzsh";
import { colors } from "..";
import { openAppLauncher, openSettings, shortTime } from "../system";

export const MARGIN_X = 16;
export const MARGIN_Y = 14;
export const BAR_HEIGHT = 42;

function GlassPill({ id, anchor, children }: { id: string; anchor: Anchor; children: Child }) {
  return (
    <Surface
      id={id}
      anchor={anchor}
      marginX={MARGIN_X}
      marginY={MARGIN_Y}
      height={BAR_HEIGHT}
      radius={BAR_HEIGHT / 2}
      glass="hud"
      borderColor={colors.edge}
      borderWidth={1}
      rememberPosition={false}
    >
      <Row height={BAR_HEIGHT} align="center" background={colors.glass}>
        {children}
      </Row>
    </Surface>
  );
}

function Reading({
  icon,
  color,
  children,
  onClick,
  onScroll,
}: {
  icon: string;
  color: string;
  children: string;
  onClick: () => void;
  onScroll?: (delta: number) => void;
}) {
  return (
    <Row
      height={28}
      align="center"
      gap={7}
      paddingX={8}
      radius={14}
      hover={{ background: colors.hover }}
      onClick={onClick}
      onScroll={onScroll}
    >
      <Icon name={icon} size={13} weight="semibold" color={color} />
      <Text size={13} weight="medium" color={colors.text} tabular>
        {children}
      </Text>
    </Row>
  );
}

function FrontApp() {
  const { name } = useFrontApp();
  return (
    <GlassPill id="rose-pine-app" anchor="top-left">
      <Row
        height={BAR_HEIGHT}
        align="center"
        gap={16}
        paddingX={18}
        hover={{ background: colors.hover }}
        onClick={openAppLauncher}
      >
        <Icon name="apple.logo" size={17} color={colors.rose} />
        <Text size={13} weight="medium" color={colors.text} maxWidth={200}>
          {name}
        </Text>
      </Row>
    </GlassPill>
  );
}

function Workspaces() {
  const { workspaces, focusWorkspace, cycleWorkspace } = useWindowManager();
  if (workspaces.length === 0) return null;
  return (
    <GlassPill id="rose-pine-workspaces" anchor="top">
      <Row height={BAR_HEIGHT} align="center" gap={8} paddingX={18} onScroll={cycleWorkspace}>
        {workspaces.map(({ name, focused, windows = [] }) => (
          <Stack
            key={name}
            width={focused ? 32 : 11}
            height={11}
            radius={5.5}
            background={focused ? colors.rose : windows.length > 0 ? colors.iris : colors.empty}
            spring="snappy"
            onClick={() => focusWorkspace(name)}
          />
        ))}
      </Row>
    </GlassPill>
  );
}

function Status({ onClock }: { onClock: () => void }) {
  const { now } = useClock(60_000);
  const { connected } = useNetwork();
  const { volume, muted } = useAudio();
  const battery = useBattery();
  return (
    <GlassPill id="rose-pine" anchor="top-right">
      <Row height={BAR_HEIGHT} align="center" gap={2} paddingLeft={10} paddingRight={7}>
        <Reading
          icon={connected ? "wifi" : "wifi.slash"}
          color={colors.foam}
          onClick={() => openSettings("com.apple.wifi-settings-extension")}
        >
          {connected ? "Online" : "Offline"}
        </Reading>
        <Reading
          icon={muted ? "speaker.slash.fill" : "speaker.wave.2.fill"}
          color={colors.iris}
          onClick={() => setSwitch("muted", !muted)}
          onScroll={(delta) => setLevel("volume", Math.max(0, Math.min(100, volume + Math.sign(delta) * 5)))}
        >
          {`${volume}%`}
        </Reading>
        {battery.hasBattery && (
          <Reading
            icon="bolt.fill"
            color={colors.gold}
            onClick={() => openSettings("com.apple.Battery-Settings.extension")}
          >
            {`${battery.percent}%`}
          </Reading>
        )}
        <Row
          height={28}
          align="center"
          paddingX={13}
          radius={14}
          background={colors.rose}
          press={{ scale: 0.96 }}
          onClick={onClock}
        >
          <Text size={13} weight="bold" color={colors.base} tabular>
            {shortTime(now)}
          </Text>
        </Row>
      </Row>
    </GlassPill>
  );
}

export function Bar({ onClock }: { onClock: () => void }) {
  return (
    <>
      <FrontApp />
      <Workspaces />
      <Status onClock={onClock} />
    </>
  );
}
