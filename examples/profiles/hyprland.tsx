/** @jsxImportSource quickzsh */
import {
  Icon,
  Row,
  Spacer,
  Stack,
  Surface,
  Text,
  useAudio,
  useBattery,
  useClock,
  useDisk,
  useFrontApp,
  useNetwork,
  useScreen,
  useSystemStats,
  type Child,
} from "quickzsh";
import { batteryIcon } from "./format";
import { toggleMute, useWorkspaces } from "./mac";
import { ring, useRing } from "./ring";

const BASE = "#1e1e2ef2";
const SURFACE = "#45475a";
const TEXT = "#cdd6f4";
const MAUVE = "#cba6f7";
const BLUE = "#89b4fa";
const GREEN = "#a6e3a1";
const YELLOW = "#f9e2af";
const PEACH = "#fab387";
const RED = "#f38ba8";
const TEAL = "#94e2d5";

function Module({ children, onClick }: { children?: Child; onClick?: () => void }) {
  return (
    <Row
      height={34}
      align="center"
      gap={16}
      paddingX={14}
      radius={11}
      background={BASE}
      borderColor="#ffffff12"
      borderWidth={1}
      onClick={onClick}
    >
      {children}
    </Row>
  );
}

function Label({ color = TEXT, children }: { color?: string; children: string }) {
  return (
    <Text size={12.5} weight="semibold" color={color} monospace>
      {children}
    </Text>
  );
}

function Reading({
  icon,
  color,
  value,
  onClick,
}: {
  icon: string;
  color: string;
  value: string;
  onClick?: () => void;
}) {
  return (
    <Row align="center" gap={7} onClick={onClick}>
      <Icon name={icon} size={13} weight="semibold" color={color} />
      <Label>{value}</Label>
    </Row>
  );
}

export default function Hyprland() {
  const { width } = useScreen();
  const { now } = useClock();
  const { name: app } = useFrontApp();
  const { cpu, memoryUsedGB } = useSystemStats();
  const { freeGB } = useDisk();
  const { volume, muted } = useAudio();
  const { connected, interfaceName } = useNetwork();
  const { percent, charging } = useBattery();
  const date = now.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const time = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const workspaces = useWorkspaces();
  if (useRing().fullscreen) return null;

  return (
    <Surface
      id="hyprland"
      at="top-left"
      marginX={0}
      marginY={0}
      width="100%"
      height={52}
      radius={0}
      background="clear"
      clickThrough="auto"
      rememberPosition={false}
    >
      <Stack height={52}>
        <Row width={width} height={52} align="center" gap={8} paddingX={10}>
          <Module>
            <Icon name="apple.logo" size={15} color={MAUVE} />
          </Module>
          {workspaces.length > 0 && (
            <Row
              height={34}
              align="center"
              gap={4}
              paddingX={5}
              radius={11}
              background={BASE}
              borderColor="#ffffff12"
              borderWidth={1}
              onScroll={(deltaY) => ring.cycleWorkspace(deltaY)}
            >
              {workspaces.map(({ name, number, focused, urgent }) => (
                <Stack
                  key={name}
                  width={focused ? 42 : 26}
                  height={24}
                  radius={7}
                  background={focused ? MAUVE : "clear"}
                  hover={{ background: focused ? MAUVE : SURFACE }}
                  spring="snappy"
                  onClick={() => ring.focusWorkspace(name)}
                >
                  <Label color={focused ? "#1e1e2e" : urgent ? RED : TEXT}>{number}</Label>
                </Stack>
              ))}
            </Row>
          )}
          <Module>
            <Label>{app}</Label>
          </Module>
          <Spacer />
          <Module>
            <Reading icon="cpu" color={BLUE} value={`${Math.round(cpu)}%`} />
            <Reading icon="memorychip" color={GREEN} value={`${memoryUsedGB}G`} />
            <Reading icon="internaldrive" color={PEACH} value={`${Math.round(freeGB)}G`} />
          </Module>
          <Module>
            <Reading
              icon={connected ? "wifi" : "wifi.slash"}
              color={TEAL}
              value={connected ? interfaceName : "off"}
            />
            <Reading
              icon={muted ? "speaker.slash.fill" : "speaker.wave.2.fill"}
              color={YELLOW}
              value={`${volume}%`}
              onClick={toggleMute}
            />
            <Reading
              icon={charging ? "bolt.fill" : batteryIcon(percent)}
              color={percent > 20 ? GREEN : RED}
              value={`${percent}%`}
            />
          </Module>
        </Row>
        <Module>
          <Label>{date}</Label>
          <Label color={MAUVE}>{time}</Label>
        </Module>
      </Stack>
    </Surface>
  );
}
