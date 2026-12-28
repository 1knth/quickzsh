import {
  Box,
  getWindowManager,
  Icon,
  Row,
  Surface,
  Text,
  useAudio,
  useBattery,
  useClock,
  useFrontApp,
  useNetwork,
  useReservedBottom,
  useState,
  useWindowManager,
  type Workspace,
} from "quickzsh";
import type { WinterColors } from "..";
import { batteryIcon, shortDate, shortTime, speakerIcon } from "../system";
import { ArrangeMenu, LAYOUTS } from "./ArrangeMenu";
import { ControlCenter } from "./ControlCenter";

const HEIGHT = 38;
const GAP = 8;
const MAX_TABS = 5;

function Pill({
  label,
  active,
  urgent = false,
  colors,
  onClick,
}: {
  label: string;
  active: boolean;
  urgent?: boolean;
  colors: WinterColors;
  onClick: () => void;
}) {
  return (
    <Row
      height={26}
      width={label.length === 1 ? 26 : undefined}
      paddingX={label.length === 1 ? 0 : 9}
      radius={13}
      align="center"
      justify="center"
      background={active ? colors.selected : "clear"}
      hover={{ background: active ? colors.selected : colors.hover }}
      onClick={onClick}
    >
      <Text
        size={12}
        weight={active ? "semibold" : "medium"}
        color={urgent ? colors.warning : active ? colors.text : colors.mutedText}
        maxWidth={120}
      >
        {label}
      </Text>
    </Row>
  );
}

function Divider({ colors }: { colors: WinterColors }) {
  return <Box width={1} height={14} background={colors.lines} />;
}

function dividerKind(previous: Workspace | undefined, current: Workspace): "agent" | "monitor" | null {
  if (!previous) return null;
  if (!previous.agent && current.agent) return "agent";
  if (!previous.agent && !current.agent && previous.output && current.output && previous.output !== current.output) {
    return "monitor";
  }
  return null;
}

function workspaceLabel(workspace: Workspace): string {
  if (workspace.agent && workspace.name.startsWith("agent-")) {
    const slot = workspace.name.slice("agent-".length);
    return slot ? `A:${slot}` : workspace.label;
  }
  return workspace.label;
}

export function WinterBar({ colors }: { colors: WinterColors }) {
  const keepWindowsClear = useReservedBottom(HEIGHT + GAP * 2);
  const wm = useWindowManager();
  const { name: app } = useFrontApp();
  const battery = useBattery();
  const audio = useAudio();
  const network = useNetwork();
  const { now } = useClock(60_000);
  const [popup, setPopup] = useState<"arrange" | "controls" | null>(null);
  const toggle = (next: "arrange" | "controls") => setPopup(popup === next ? null : next);
  const close = () => setPopup(null);

  const connector = wm.id ? getWindowManager(wm.id) : null;
  const canSetLayout = Boolean(connector?.setLayout);
  const windows = wm.workspaces.find((workspace) => workspace.focused)?.windows ?? [];
  const lowBattery = battery.hasBattery && battery.percent <= 15 && !battery.charging;

  return (
    <>
      <Surface
        id="winter-bar"
        anchor="bottom"
        screen="all"
        marginX={0}
        marginY={GAP}
        height={HEIGHT}
        radius={HEIGHT / 2}
        level="floating"
        background={colors.bar}
        rememberPosition={false}
        reserveSpace={keepWindowsClear}
      >
        <Row height={HEIGHT} align="center" gap={GAP} paddingX={6}>
          {wm.workspaces.length > 0 && (
            <Row align="center" gap={2} onScroll={wm.cycleWorkspace}>
              {wm.workspaces.flatMap((workspace, index) => {
                const kind = dividerKind(wm.workspaces[index - 1], workspace);
                const pill = (
                  <Pill
                    key={workspace.name}
                    label={workspaceLabel(workspace)}
                    active={workspace.focused}
                    urgent={workspace.urgent}
                    colors={colors}
                    onClick={() => wm.focusWorkspace(workspace.name)}
                  />
                );
                if (!kind) return [pill];
                const divider =
                  kind === "agent" ? (
                    <Row key={`agent-divider-${workspace.name}`} width={9} height={26} align="center" justify="center">
                      <Box width={1} height={16} background={colors.text} opacity={0.28} />
                    </Row>
                  ) : (
                    <Row key={`monitor-divider-${workspace.name}`} width={7} height={26} align="center" justify="center">
                      <Box width={1} height={10} background={colors.lines} />
                    </Row>
                  );
                return [divider, pill];
              })}
            </Row>
          )}
          {wm.workspaces.length > 0 && <Divider colors={colors} />}

          <Row align="center" gap={2} onScroll={wm.cycleTab}>
            {wm.tabs.length > 0 ? (
              wm.tabs.slice(0, MAX_TABS).map((tab) => (
                <Pill
                  key={tab.id}
                  label={tab.app || tab.title}
                  active={tab.active}
                  urgent={tab.urgent}
                  colors={colors}
                  onClick={() => wm.focusTab(tab.id)}
                />
              ))
            ) : windows.length > 0 ? (
              windows.slice(0, MAX_TABS).map((window) => (
                <Pill
                  key={window.id}
                  label={window.app}
                  active={window.focused}
                  colors={colors}
                  onClick={() => wm.focusWindow(window.id)}
                />
              ))
            ) : (
              <Text size={12} weight="medium" color={colors.text} paddingX={8} maxWidth={220}>
                {app || "Desktop"}
              </Text>
            )}
          </Row>
          {canSetLayout && <Divider colors={colors} />}
          {canSetLayout && (
            <Row
              width={26}
              height={26}
              radius={13}
              align="center"
              justify="center"
              background={popup === "arrange" ? colors.selected : "clear"}
              hover={{ background: popup === "arrange" ? colors.selected : colors.hover }}
              onClick={() => toggle("arrange")}
            >
              <Icon name={LAYOUTS[wm.layout ?? "columns"].icon} size={12} color={colors.accent} />
            </Row>
          )}
          <Divider colors={colors} />

          <Row
            height={26}
            paddingX={9}
            radius={13}
            align="center"
            gap={10}
            background={popup === "controls" ? colors.selected : "clear"}
            hover={{ background: popup === "controls" ? colors.selected : colors.hover }}
            onClick={() => toggle("controls")}
          >
            <Icon
              name={network.connected ? "wifi" : "wifi.slash"}
              size={12}
              color={network.connected ? colors.mutedText : colors.warning}
            />
            <Icon
              name={speakerIcon(audio.volume, audio.muted)}
              size={12}
              color={audio.muted ? colors.warning : colors.mutedText}
            />
            {battery.hasBattery && (
              <Row align="center" gap={4}>
                <Icon
                  name={batteryIcon(battery.percent, battery.charging)}
                  width={22}
                  size={13}
                  color={lowBattery ? colors.warning : colors.mutedText}
                />
                <Text size={11} color={lowBattery ? colors.warning : colors.mutedText} tabular>
                  {`${battery.percent}%`}
                </Text>
              </Row>
            )}
            <Text size={11} color={colors.mutedText}>
              {shortDate(now)}
            </Text>
            <Text size={12} weight="semibold" color={colors.text} tabular>
              {shortTime(now)}
            </Text>
            <Icon name="switch.2" size={11.5} color={colors.accent} />
          </Row>
        </Row>
      </Surface>
      {popup === "arrange" && canSetLayout && (
        <ArrangeMenu marginY={HEIGHT + GAP * 2} colors={colors} onClose={close} />
      )}
      {popup === "controls" && <ControlCenter marginY={HEIGHT + GAP * 2} colors={colors} onClose={close} />}
    </>
  );
}
