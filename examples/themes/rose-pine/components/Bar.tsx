import {
  Icon,
  Row,
  setLevel,
  Stack,
  Surface,
  Text,
  useAudio,
  useBattery,
  useClock,
  useCommand,
  useFrontApp,
  useNetwork,
  useReservedSpace,
  useScreen,
  useWindowManager,
  type Anchor,
  type Child,
} from "quickzsh";
import { colors } from "..";
import { shortTime } from "../system";

export const MARGIN_X = 12;
const BAR_HEIGHT = 28;
const GAP = 6;
const NOTCH_GAP = 12;
const ITEM_HEIGHT = 22;

export type PanelName = "apps" | "app" | "wifi" | "sound" | "battery" | "dashboard";

export interface BarPosition {
  y: number;
  panelY: number;
  besideNotch: boolean;
}

export function useBarPosition(): BarPosition | null {
  const { hasNotch, menuBarHeight } = useScreen();
  const { stdout, loading } = useCommand("defaults read -g _HIHideMenuBar");
  const besideNotch = hasNotch && stdout.trim() === "1";
  const y = besideNotch ? (menuBarHeight - BAR_HEIGHT) / 2 : menuBarHeight + GAP;
  useReservedSpace({ top: loading || besideNotch ? 0 : BAR_HEIGHT + GAP });
  return loading ? null : { y, panelY: y + BAR_HEIGHT + GAP + 4, besideNotch };
}

function GlassPill({
  id,
  anchor,
  marginX = MARGIN_X,
  y,
  children,
}: {
  id: string;
  anchor: Anchor;
  marginX?: number;
  y: number;
  children: Child;
}) {
  return (
    <Surface
      id={id}
      anchor={anchor}
      marginX={marginX}
      y={y}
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
      height={ITEM_HEIGHT}
      align="center"
      gap={6}
      paddingX={8}
      radius={ITEM_HEIGHT / 2}
      hover={{ background: colors.hover }}
      onClick={onClick}
      onScroll={onScroll}
    >
      <Icon name={icon} size={12} weight="semibold" color={color} />
      <Text size={13} weight="medium" color={colors.text} tabular>
        {children}
      </Text>
    </Row>
  );
}

function FrontApp({ y, onOpen }: { y: number; onOpen: (panel: PanelName) => void }) {
  const { name } = useFrontApp();
  return (
    <GlassPill id="rose-pine-app" anchor="top-left" y={y}>
      <Row height={BAR_HEIGHT} align="center" gap={2} paddingX={3}>
        <Stack
          width={34}
          height={ITEM_HEIGHT}
          radius={ITEM_HEIGHT / 2}
          hover={{ background: colors.hover }}
          press={{ scale: 0.94 }}
          onClick={() => onOpen("apps")}
        >
          <Icon name="apple.logo" size={14} color={colors.rose} />
        </Stack>
        <Row
          height={ITEM_HEIGHT}
          align="center"
          paddingX={9}
          radius={ITEM_HEIGHT / 2}
          hover={{ background: colors.hover }}
          onClick={() => onOpen("app")}
        >
          <Text size={13} weight="medium" color={colors.text} maxWidth={200}>
            {name}
          </Text>
        </Row>
      </Row>
    </GlassPill>
  );
}

function Workspaces({ y, besideNotch }: { y: number; besideNotch: boolean }) {
  const { workspaces, focusWorkspace, cycleWorkspace } = useWindowManager();
  const { width, notchCenterX, notchWidth } = useScreen();
  if (workspaces.length === 0) return null;
  const notchLeft = notchCenterX - notchWidth / 2;
  return (
    <GlassPill
      id="rose-pine-workspaces"
      anchor={besideNotch ? "top-right" : "top"}
      marginX={width - notchLeft + NOTCH_GAP}
      y={y}
    >
      <Row height={BAR_HEIGHT} align="center" gap={7} paddingX={12} onScroll={cycleWorkspace}>
        {workspaces.map(({ name, focused, windows = [] }) => (
          <Stack
            key={name}
            width={focused ? 28 : 10}
            height={10}
            radius={5}
            background={focused ? colors.rose : windows.length > 0 ? colors.iris : colors.empty}
            spring="snappy"
            onClick={() => focusWorkspace(name)}
          />
        ))}
      </Row>
    </GlassPill>
  );
}

function Status({ y, onOpen }: { y: number; onOpen: (panel: PanelName) => void }) {
  const { now } = useClock(60_000);
  const { connected } = useNetwork();
  const { volume, muted } = useAudio();
  const battery = useBattery();
  return (
    <GlassPill id="rose-pine" anchor="top-right" y={y}>
      <Row height={BAR_HEIGHT} align="center" gap={2} paddingX={3}>
        <Reading icon={connected ? "wifi" : "wifi.slash"} color={colors.foam} onClick={() => onOpen("wifi")}>
          {connected ? "Online" : "Offline"}
        </Reading>
        <Reading
          icon={muted ? "speaker.slash.fill" : "speaker.wave.2.fill"}
          color={colors.iris}
          onClick={() => onOpen("sound")}
          onScroll={(delta) => setLevel("volume", Math.max(0, Math.min(100, volume + Math.sign(delta) * 5)))}
        >
          {`${volume}%`}
        </Reading>
        {battery.hasBattery && (
          <Reading icon="bolt.fill" color={colors.gold} onClick={() => onOpen("battery")}>
            {`${battery.percent}%`}
          </Reading>
        )}
        <Row
          height={ITEM_HEIGHT}
          align="center"
          paddingX={11}
          radius={ITEM_HEIGHT / 2}
          background={colors.rose}
          press={{ scale: 0.96 }}
          onClick={() => onOpen("dashboard")}
        >
          <Text size={13} weight="bold" color={colors.base} tabular>
            {shortTime(now)}
          </Text>
        </Row>
      </Row>
    </GlassPill>
  );
}

export function Bar({ position, onOpen }: { position: BarPosition; onOpen: (panel: PanelName) => void }) {
  const { y, besideNotch } = position;
  return (
    <>
      <FrontApp y={y} onOpen={onOpen} />
      <Workspaces y={y} besideNotch={besideNotch} />
      <Status y={y} onOpen={onOpen} />
    </>
  );
}
