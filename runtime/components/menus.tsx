/** @jsxImportSource quickzsh */
import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { setAudioOutput, setLevel, setSwitch } from "../controls";
import type { Child } from "../jsx-runtime";
import { Box, Column, Icon, Image, Row, Slider, Spacer, Stack, Text } from "../primitives";
import type { Color } from "../protocol";
import {
  useAudio,
  useBattery,
  useClock,
  useCommand,
  useControls,
  useDisk,
  useEffect,
  useFrontApp,
  useHotkeys,
  useMemo,
  useNetwork,
  useRef,
  useState,
  useSystemStats,
  useWindows,
} from "../reconciler";
import { controlApp, controlWindow } from "../windows";

export interface MenuStyle {
  text: Color;
  mutedText: Color;
  accent: Color;
  onAccent: Color;
  warning: Color;
  card: Color;
  hover: Color;
  track: Color;
  radius?: number;
}

export interface MenuProps {
  style: MenuStyle;
  width: number;
  onClose: () => void;
  onBack?: () => void;
}

const ROW_HEIGHT = 36;
const SLIDER_HEIGHT = 30;
const DEFAULT_RADIUS = 12;
const MAX_WINDOWS = 6;
const MAX_BUSY_APPS = 5;
const MAX_DEVICES = 8;
const COPIED_MS = 1200;
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const CALENDAR_WEEKS = 6;
const SEARCH_CHARACTERS = [..."abcdefghijklmnopqrstuvwxyz0123456789"];
const APP_FOLDERS = ["/Applications", "/System/Applications", join(homedir(), "Applications")];
const FINDER = "/System/Library/CoreServices/Finder.app";

export function usePopup<Name extends string>() {
  const [open, setOpen] = useState<Name | null>(null);
  return {
    open,
    toggle: (name: Name) => setOpen((current) => (current === name ? null : name)),
    close: (name: Name) => setOpen((current) => (current === name ? null : current)),
  };
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

function duration(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours === 0 ? `${minutes} min` : `${hours} h ${minutes} min`;
}

function rowRadius({ radius = DEFAULT_RADIUS }: MenuStyle): number {
  return Math.max(0, radius - 4);
}

function MenuPage({
  title,
  style,
  width,
  trailing,
  link,
  onBack,
  onClose,
  children,
}: MenuProps & { title: string; trailing?: Child; link?: { label: string; open: string[] }; children: Child }) {
  return (
    <Column width={width} gap={8} align="stretch">
      <Row height={30} align="center">
        <Row
          height={30}
          align="center"
          gap={8}
          paddingX={8}
          radius={rowRadius(style)}
          hover={onBack && { background: style.hover }}
          onClick={onBack}
        >
          {onBack && <Icon name="chevron.left" size={12} weight="semibold" color={style.mutedText} />}
          <Text size={15} weight="semibold" color={style.text}>
            {title}
          </Text>
        </Row>
        <Spacer />
        {trailing}
      </Row>
      {children}
      {link && (
        <Row height={28}>
          <Row
            height={28}
            align="center"
            paddingX={8}
            radius={rowRadius(style)}
            hover={{ background: style.hover }}
            onClick={() => {
              Bun.spawn(["open", ...link.open]);
              onClose();
            }}
          >
            <Text size={12} weight="medium" color={style.mutedText}>
              {link.label}
            </Text>
          </Row>
        </Row>
      )}
    </Column>
  );
}

function MenuCard({ style, children }: { style: MenuStyle; children: Child }) {
  return (
    <Column padding={4} radius={style.radius ?? DEFAULT_RADIUS} align="stretch" background={style.card}>
      {children}
    </Column>
  );
}

function CardTitle({ title, value, style }: { title: string; value?: string; style: MenuStyle }) {
  return (
    <Row height={30} align="center" justify="between" paddingX={8}>
      <Text size={12.5} weight="semibold" color={style.text}>
        {title}
      </Text>
      <Text size={12.5} weight="medium" color={style.mutedText} tabular>
        {value}
      </Text>
    </Row>
  );
}

function CopyRow({ label, value, style }: { label: string; value: string; style: MenuStyle }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = () => {
    Bun.spawn(["pbcopy"], { stdin: new Blob([value]) });
    setCopied(true);
  };
  return (
    <Row
      height={30}
      align="center"
      justify="between"
      paddingX={8}
      radius={rowRadius(style)}
      hover={value ? { background: style.hover } : undefined}
      onClick={value ? copy : undefined}
    >
      <Text size={12.5} weight="semibold" color={style.text}>
        {label}
      </Text>
      <Text size={12.5} weight="medium" color={copied ? style.text : style.mutedText} tabular>
        {copied ? "Copied" : value || "—"}
      </Text>
    </Row>
  );
}

function MenuRow({
  icon,
  image,
  label,
  detail,
  checked = false,
  dimmed = false,
  selected = false,
  style,
  onClick,
}: {
  icon?: string;
  image?: string;
  label: string;
  detail?: string;
  checked?: boolean;
  dimmed?: boolean;
  selected?: boolean;
  style: MenuStyle;
  onClick?: () => void;
}) {
  return (
    <Row
      height={ROW_HEIGHT}
      align="center"
      gap={9}
      paddingX={8}
      radius={rowRadius(style)}
      background={selected ? style.accent : "clear"}
      hover={onClick && !selected ? { background: style.hover } : undefined}
      onClick={onClick}
    >
      {image && <Image src={image} width={24} height={24} opacity={dimmed ? 0.5 : 1} />}
      {icon && <Icon name={icon} width={20} size={13} weight="semibold" color={style.mutedText} />}
      <Text
        flex={1}
        size={12.5}
        weight="medium"
        color={selected ? style.onAccent : dimmed ? style.mutedText : style.text}
      >
        {label}
      </Text>
      {detail && (
        <Text size={12} weight="medium" color={style.mutedText} tabular>
          {detail}
        </Text>
      )}
      {checked && <Icon name="checkmark" size={12} weight="bold" color={style.text} />}
    </Row>
  );
}

function MenuSwitch({ on, style, onClick }: { on: boolean; style: MenuStyle; onClick: () => void }) {
  return (
    <Row width={38} height={22} padding={2} radius={11} background={on ? style.accent : style.track} spring="snappy" onClick={onClick}>
      <Box width={on ? 16 : 0} height={18} spring="snappy" />
      <Box width={18} height={18} radius={9} background={on ? style.onAccent : style.mutedText} spring="snappy" />
    </Row>
  );
}

export function MenuSlider({
  icon,
  percent,
  dimmed = false,
  style,
  onChange,
  onIconClick,
}: {
  icon: string;
  percent: number;
  dimmed?: boolean;
  style: MenuStyle;
  onChange: (percent: number) => void;
  onIconClick?: () => void;
}) {
  const iconIsOnTrack = percent < 5;
  return (
    <Row height={SLIDER_HEIGHT + 6} paddingX={6} paddingBottom={6}>
      <Slider
        flex={1}
        height={SLIDER_HEIGHT}
        baseHeight={SLIDER_HEIGHT}
        hoverHeight={SLIDER_HEIGHT}
        radius={rowRadius(style)}
        showKnobOnHover={false}
        value={percent / 100}
        fillColor={dimmed ? style.mutedText : style.accent}
        trackColor={style.track}
        onChange={(fraction) => onChange(fraction * 100)}
        onCommit={(fraction) => onChange(fraction * 100)}
      />
      <Stack
        position="absolute"
        x={6}
        y={0}
        width={32}
        height={SLIDER_HEIGHT}
        press={onIconClick && { scale: 0.9 }}
        onClick={onIconClick}
      >
        <Icon name={icon} size={13} weight="semibold" color={iconIsOnTrack ? style.text : style.onAccent} />
      </Stack>
    </Row>
  );
}

export function WifiMenu(props: MenuProps) {
  const { style } = props;
  const network = useNetwork();
  const controls = useControls();
  const on = controls?.wifiOn ?? false;
  const { stdout } = useCommand(
    `for option in router domain_name_server; do ipconfig getoption ${network.interfaceName || "en0"} $option || echo; done`,
    5000,
  );
  const [router = "", dns = ""] = stdout.split("\n");
  const status = controls?.wifiSignal ? `${controls.wifiSignal}%` : on ? "Not connected" : "Off";
  return (
    <MenuPage
      {...props}
      title="Wi-Fi"
      trailing={<MenuSwitch on={on} style={style} onClick={() => setSwitch("wifi", !on)} />}
      link={{ label: "Choose a network…", open: ["x-apple.systempreferences:com.apple.wifi-settings-extension"] }}
    >
      <MenuCard style={style}>
        <CardTitle title="Signal" value={status} style={style} />
        <CopyRow label="IP address" value={network.ip} style={style} />
        <CopyRow label="Router" value={router} style={style} />
        <CopyRow label="DNS" value={dns} style={style} />
      </MenuCard>
    </MenuPage>
  );
}

function speakerIcon(volume: number, muted: boolean): string {
  if (muted || volume <= 0) return "speaker.slash.fill";
  if (volume < 34) return "speaker.wave.1.fill";
  if (volume < 67) return "speaker.wave.2.fill";
  return "speaker.wave.3.fill";
}

function outputIcon(name: string): string {
  if (/macbook/i.test(name)) return "laptopcomputer";
  if (/display|hdmi/i.test(name)) return "display";
  if (/airpods|headphone|^w[hf]-/i.test(name)) return "headphones";
  return "hifispeaker.fill";
}

export function SoundMenu(props: MenuProps) {
  const { style } = props;
  const { volume, muted } = useAudio();
  const controls = useControls();
  const inputVolume = controls?.inputVolume;
  return (
    <MenuPage
      {...props}
      title="Sound"
      link={{ label: "Sound Settings…", open: ["x-apple.systempreferences:com.apple.Sound-Settings.extension"] }}
    >
      <MenuCard style={style}>
        <CardTitle title="Volume" value={muted ? "Muted" : `${volume}%`} style={style} />
        <MenuSlider
          icon={speakerIcon(volume, muted)}
          percent={volume}
          dimmed={muted}
          style={style}
          onChange={(percent) => setLevel("volume", percent)}
          onIconClick={() => setSwitch("muted", !muted)}
        />
        {controls?.outputs.map(({ id, name }) => (
          <MenuRow
            key={id}
            icon={outputIcon(name)}
            label={name}
            checked={id === controls.outputId}
            style={style}
            onClick={() => setAudioOutput(id)}
          />
        ))}
      </MenuCard>
      {inputVolume !== undefined && (
        <MenuCard style={style}>
          <CardTitle title="Microphone" value={`${inputVolume}%`} style={style} />
          <MenuSlider
            icon="mic.fill"
            percent={inputVolume}
            style={style}
            onChange={(percent) => setLevel("inputVolume", percent)}
          />
        </MenuCard>
      )}
    </MenuPage>
  );
}

export function BatteryMenu(props: MenuProps) {
  const { style } = props;
  const battery = useBattery();
  const keepAwake = useControls()?.keepAwake ?? false;
  const { stdout } = useCommand("ioreg -rn AppleSmartBattery");
  const field = (name: string) => Number(stdout.match(new RegExp(`"${name}" = (\\d+)`))?.[1]);
  const health = Math.round((field("AppleRawMaxCapacity") / field("DesignCapacity")) * 100);
  const cycles = field("CycleCount");
  const low = battery.percent <= 15 && !battery.charging;
  let status = battery.pluggedIn ? "Plugged in" : "On battery";
  if (battery.minutesLeft) {
    status = battery.charging ? `Full in ${duration(battery.minutesLeft)}` : `${duration(battery.minutesLeft)} left`;
  }
  return (
    <MenuPage
      {...props}
      title="Battery"
      link={{ label: "Battery Settings…", open: ["x-apple.systempreferences:com.apple.Battery-Settings.extension"] }}
    >
      <MenuCard style={style}>
        <Row height={48} align="center" paddingX={8}>
          <Text size={28} weight="semibold" color={low ? style.warning : style.text} tabular>
            {`${battery.percent}%`}
          </Text>
          <Spacer />
          <Text size={12.5} weight="medium" color={style.mutedText} tabular>
            {status}
          </Text>
        </Row>
        <Row height={14} paddingX={8}>
          <Meter percent={battery.percent} color={low ? style.warning : style.accent} width={props.width - 24} style={style} />
        </Row>
        <CardTitle title="Low Power Mode" value={battery.lowPowerMode ? "On" : "Off"} style={style} />
        <CardTitle title="Health" value={health ? `${health}%` : "—"} style={style} />
        <CardTitle title="Cycles" value={cycles ? String(cycles) : "—"} style={style} />
      </MenuCard>
      <MenuCard style={style}>
        <Row height={ROW_HEIGHT} align="center" paddingX={8}>
          <Text flex={1} size={12.5} weight="semibold" color={style.text}>
            Keep awake
          </Text>
          <MenuSwitch on={keepAwake} style={style} onClick={() => setSwitch("keepAwake", !keepAwake)} />
        </Row>
      </MenuCard>
    </MenuPage>
  );
}

function Meter({ percent, color, width, style }: { percent: number; color: Color; width: number; style: MenuStyle }) {
  return (
    <Stack width={width} height={6} radius={3} clip background={style.track}>
      <Box position="absolute" x={0} y={0} width={(width * clamp(percent, 0, 100)) / 100} height={6} background={color} spring="gentle" />
    </Stack>
  );
}

interface BusyApp {
  path: string;
  cpu: number;
  memoryMB: number;
}

export function readBusyApps(processes: string): BusyApp[] {
  const apps = new Map<string, BusyApp>();
  for (const line of processes.split("\n")) {
    const [, cpu, kilobytes, path] = line.match(/^\s*([\d.]+)\s+(\d+)\s+(\/.*?\.app)\//) ?? [];
    if (!path) continue;
    const app = apps.get(path) ?? { path, cpu: 0, memoryMB: 0 };
    app.cpu += Number(cpu) / navigator.hardwareConcurrency;
    app.memoryMB += Number(kilobytes) / 1024;
    apps.set(path, app);
  }
  return [...apps.values()].sort((a, b) => b.cpu - a.cpu).slice(0, MAX_BUSY_APPS);
}

function memorySize(megabytes: number): string {
  return megabytes < 1000 ? `${Math.round(megabytes)} MB` : `${(megabytes / 1024).toFixed(1)} GB`;
}

export function SystemMenu(props: MenuProps) {
  const { style, width, onClose } = props;
  const { cpu, memoryPercent, memoryUsedGB, memoryTotalGB } = useSystemStats();
  const { freeGB, usedPercent } = useDisk();
  const { stdout } = useCommand("ps -Ao pcpu=,rss=,comm=", 3000);
  const levels = [
    { name: "Processor", percent: cpu, detail: `${Math.round(cpu)}%` },
    { name: "Memory", percent: memoryPercent, detail: `${memoryUsedGB.toFixed(1)} of ${Math.round(memoryTotalGB)} GB` },
    { name: "Storage", percent: usedPercent, detail: `${Math.round(freeGB)} GB free` },
  ];
  return (
    <MenuPage {...props} title="System" link={{ label: "Open Activity Monitor", open: ["-a", "Activity Monitor"] }}>
      <MenuCard style={style}>
        {levels.map(({ name, percent, detail }) => (
          <Column key={name} align="stretch" paddingBottom={8}>
            <CardTitle title={name} value={detail} style={style} />
            <Row paddingX={8}>
              <Meter percent={percent} color={percent >= 90 ? style.warning : style.accent} width={width - 24} style={style} />
            </Row>
          </Column>
        ))}
      </MenuCard>
      <MenuCard style={style}>
        <CardTitle title="Busiest apps" style={style} />
        {readBusyApps(stdout).map(({ path, cpu: share, memoryMB }) => (
          <MenuRow
            key={path}
            image={path}
            label={basename(path, ".app")}
            detail={`${share.toFixed(1)}%  ${memorySize(memoryMB)}`}
            style={style}
            onClick={() => {
              Bun.spawn(["open", path]);
              onClose();
            }}
          />
        ))}
      </MenuCard>
    </MenuPage>
  );
}

export function CalendarMenu(props: MenuProps) {
  const { style, width } = props;
  const { now } = useClock(60_000);
  const [monthsAway, setMonthsAway] = useState(0);
  const month = new Date(now.getFullYear(), now.getMonth() + monthsAway, 1);
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const dayWidth = Math.floor((width - 8) / 7);
  const arrow = (icon: string, step: number) => (
    <Stack
      width={30}
      height={30}
      radius={rowRadius(style)}
      hover={{ background: style.hover }}
      press={{ scale: 0.9 }}
      onClick={() => setMonthsAway((away) => away + step)}
    >
      <Icon name={icon} size={12} weight="semibold" color={style.mutedText} />
    </Stack>
  );
  return (
    <MenuPage
      {...props}
      title={month.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
      trailing={
        <Row align="center">
          {monthsAway !== 0 && (
            <Row
              height={30}
              align="center"
              paddingX={8}
              radius={rowRadius(style)}
              hover={{ background: style.hover }}
              onClick={() => setMonthsAway(0)}
            >
              <Text size={12} weight="semibold" color={style.text}>
                Today
              </Text>
            </Row>
          )}
          {arrow("chevron.left", -1)}
          {arrow("chevron.right", 1)}
        </Row>
      }
      link={{ label: "Open Calendar", open: ["-a", "Calendar"] }}
    >
      <MenuCard style={style}>
        <Row>
          {WEEKDAYS.map((weekday) => (
            <Stack key={weekday} width={dayWidth} height={24}>
              <Text size={11.5} weight="medium" color={style.mutedText}>
                {weekday}
              </Text>
            </Stack>
          ))}
        </Row>
        {Array.from({ length: CALENDAR_WEEKS }, (_, week) => (
          <Row key={week}>
            {WEEKDAYS.map((weekday, column) => {
              const day = week * 7 + column - month.getDay() + 1;
              const isToday = monthsAway === 0 && day === now.getDate();
              return (
                <Stack key={weekday} width={dayWidth} height={30}>
                  <Stack width={30} height={28} radius={rowRadius(style)} background={isToday ? style.accent : "clear"}>
                    <Text
                      size={13}
                      weight={isToday ? "bold" : "medium"}
                      color={isToday ? style.onAccent : style.text}
                      tabular
                    >
                      {day >= 1 && day <= daysInMonth ? day : ""}
                    </Text>
                  </Stack>
                </Stack>
              );
            })}
          </Row>
        ))}
      </MenuCard>
    </MenuPage>
  );
}

interface BluetoothDevice {
  name: string;
  kind: string;
  connected: boolean;
  battery?: string;
}

const DEVICE_ICONS: Record<string, string> = {
  Keyboard: "keyboard.fill",
  Mouse: "computermouse.fill",
  Trackpad: "rectangle.and.hand.point.up.left.fill",
  Headphones: "headphones",
  Headset: "headphones",
  Speaker: "hifispeaker.fill",
  Gamepad: "gamecontroller.fill",
};

export function readBluetooth(report: string): { on: boolean; devices: BluetoothDevice[] } {
  const [bluetooth] = JSON.parse(report).SPBluetoothDataType;
  const read = (entries: Record<string, Record<string, string>>[] = [], connected: boolean) =>
    entries.flatMap(Object.entries<Record<string, string>>).flatMap(([name, device]) => {
      const kind = device.device_minorType;
      if (!kind && !connected) return [];
      return [{ name, kind: kind ?? "", connected, battery: device.device_batteryLevelMain ?? device.device_batteryLevelLeft }];
    });
  return {
    on: bluetooth?.controller_properties?.controller_state === "attrib_on",
    devices: [...read(bluetooth?.device_connected, true), ...read(bluetooth?.device_not_connected, false)],
  };
}

export function useBluetooth() {
  const { stdout } = useCommand("system_profiler SPBluetoothDataType -json", 5000);
  return useMemo(() => (stdout ? readBluetooth(stdout) : null), [stdout]);
}

export function BluetoothMenu(props: MenuProps) {
  const { style } = props;
  const bluetooth = useBluetooth();
  const devices = bluetooth?.devices ?? [];
  let message = "";
  if (!bluetooth) message = "Looking for devices…";
  else if (!bluetooth.on) message = "Bluetooth is off";
  else if (devices.length === 0) message = "No devices";
  return (
    <MenuPage
      {...props}
      title="Bluetooth"
      link={{ label: "Connect a device…", open: ["x-apple.systempreferences:com.apple.BluetoothSettings"] }}
    >
      <MenuCard style={style}>
        {message && <CardTitle title={message} style={style} />}
        {!message &&
          devices
            .slice(0, MAX_DEVICES)
            .map(({ name, kind, connected, battery }) => (
              <MenuRow
                key={name}
                icon={DEVICE_ICONS[kind] ?? "wave.3.right"}
                label={name}
                detail={connected ? (battery ?? "Connected") : undefined}
                dimmed={!connected}
                style={style}
              />
            ))}
      </MenuCard>
    </MenuPage>
  );
}

function readInstalledApps(): { name: string; path: string }[] {
  const apps = [{ name: "Finder", path: FINDER }];
  for (const folder of APP_FOLDERS.filter(existsSync)) {
    for (const pattern of ["*.app", "*/*.app"]) {
      for (const path of new Bun.Glob(pattern).scanSync({ cwd: folder, onlyFiles: false })) {
        apps.push({ name: basename(path, ".app"), path: realpathSync(join(folder, path)) });
      }
    }
  }
  return apps.sort((a, b) => a.name.localeCompare(b.name));
}

export function searchApps<App extends { name: string }>(apps: App[], query: string): App[] {
  const wanted = query.trim().toLowerCase();
  const rank = ({ name }: App) => {
    const title = name.toLowerCase();
    if (title.startsWith(wanted)) return 0;
    return title.includes(` ${wanted}`) ? 1 : 2;
  };
  return apps.filter(({ name }) => name.toLowerCase().includes(wanted)).sort((a, b) => rank(a) - rank(b));
}

export function AppsMenu({ style, width, rows = 9, onClose }: MenuProps & { rows?: number }) {
  const installed = useMemo(readInstalledApps, []);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const [firstRow, setFirstRow] = useState(0);
  const scrolled = useRef(0);
  const frontApp = useFrontApp().bundleId;
  const openedOver = useRef(frontApp);
  const apps = searchApps(installed, query);

  useEffect(() => {
    if (!openedOver.current) openedOver.current = frontApp;
    else if (frontApp !== openedOver.current) onClose();
  }, [frontApp]);

  const launch = (path: string) => {
    Bun.spawn(["open", path]);
    onClose();
  };
  const search = (next: string) => {
    setQuery(next);
    setSelected(0);
    setFirstRow(0);
  };
  const move = (step: number) => {
    const next = clamp(selected + step, 0, Math.max(0, apps.length - 1));
    setSelected(next);
    setFirstRow(clamp(firstRow, next - rows + 1, next));
  };
  const scroll = (deltaY: number) => {
    scrolled.current -= deltaY;
    const steps = Math.trunc(scrolled.current / ROW_HEIGHT);
    scrolled.current -= steps * ROW_HEIGHT;
    const first = clamp(firstRow + steps, 0, Math.max(0, apps.length - rows));
    setFirstRow(first);
    setSelected(clamp(selected, first, first + rows - 1));
  };

  const typing = SEARCH_CHARACTERS.flatMap((character) => [
    [character, () => search(query + character)],
    [`shift+${character}`, () => search(query + character)],
  ]);
  useHotkeys({
    ...Object.fromEntries(typing),
    space: () => query && search(`${query} `),
    delete: () => search(query.slice(0, -1)),
    up: () => move(-1),
    down: () => move(1),
    return: () => apps[selected] && launch(apps[selected].path),
    escape: () => (query ? search("") : onClose()),
  });

  return (
    <Column width={width} gap={8} align="stretch">
      <Row height={ROW_HEIGHT} align="center" gap={9} paddingX={12} radius={style.radius ?? DEFAULT_RADIUS} background={style.card}>
        <Icon name="magnifyingglass" size={13} weight="semibold" color={style.mutedText} />
        <Row align="center" gap={1}>
          <Text size={13.5} weight="medium" color={query ? style.text : style.mutedText} maxWidth={width - 70}>
            {query || "Type to find an app"}
          </Text>
          {query && <Box width={1.5} height={16} background={style.accent} />}
        </Row>
      </Row>
      <Column height={rows * ROW_HEIGHT} align="stretch" onScroll={scroll}>
        {apps.slice(firstRow, firstRow + rows).map(({ name, path }, index) => (
          <MenuRow
            key={path}
            image={path}
            label={name}
            selected={firstRow + index === selected}
            style={style}
            onClick={() => launch(path)}
          />
        ))}
        {apps.length === 0 && <CardTitle title={`No app called “${query}”`} style={style} />}
      </Column>
    </Column>
  );
}

export function AppMenu({ path, name, style, width, onClose }: MenuProps & { path: string; name: string }) {
  const running = useWindows().apps.find((app) => basename(app.path) === basename(path));
  const choose = (action: () => void) => () => {
    action();
    onClose();
  };
  return (
    <Column width={width} align="stretch">
      <Row height={ROW_HEIGHT} align="center" gap={9} paddingX={8}>
        <Image src={path} width={24} height={24} />
        <Text flex={1} size={13} weight="semibold" color={style.text}>
          {name}
        </Text>
      </Row>
      {running?.windows.slice(0, MAX_WINDOWS).map(({ id, title, focused, minimized }) => (
        <MenuRow
          key={id}
          icon="macwindow"
          label={title || name}
          checked={running.active && focused}
          dimmed={minimized}
          style={style}
          onClick={choose(() => controlWindow(id, "focus"))}
        />
      ))}
      {!running?.windows.length && (
        <MenuRow icon="arrow.up.forward.app" label="Open" style={style} onClick={choose(() => Bun.spawn(["open", path]))} />
      )}
      <MenuRow icon="folder" label="Show in Finder" style={style} onClick={choose(() => Bun.spawn(["open", "-R", path]))} />
      {running && (
        <>
          <MenuRow
            icon={running.hidden ? "eye" : "eye.slash"}
            label={running.hidden ? "Show" : "Hide"}
            style={style}
            onClick={choose(() => controlApp(running.pid, running.hidden ? "unhide" : "hide"))}
          />
          <MenuRow icon="xmark" label="Quit" style={style} onClick={choose(() => controlApp(running.pid, "quit"))} />
        </>
      )}
    </Column>
  );
}

const POWER_ACTIONS = [
  { icon: "display", label: "Screen off", command: ["pmset", "displaysleepnow"] },
  { icon: "moon.fill", label: "Sleep", command: ["pmset", "sleepnow"] },
  { icon: "rectangle.portrait.and.arrow.right", label: "Log out", command: loginWindowEvent("aevtlogo") },
  { icon: "arrow.clockwise", label: "Restart", command: loginWindowEvent("aevtrrst") },
  { icon: "power", label: "Shut down", command: loginWindowEvent("aevtrsdn") },
];

function loginWindowEvent(code: string): string[] {
  return ["osascript", "-e", `tell application "loginwindow" to «event ${code}»`];
}

export function PowerMenu({ style, width, onClose }: MenuProps) {
  return (
    <Row width={width}>
      {POWER_ACTIONS.map(({ icon, label, command }) => (
        <Column
          key={label}
          width={width / POWER_ACTIONS.length}
          height={52}
          align="center"
          justify="center"
          gap={6}
          radius={rowRadius(style)}
          hover={{ background: style.hover }}
          press={{ scale: 0.95 }}
          onClick={() => {
            Bun.spawn(command);
            onClose();
          }}
        >
          <Icon name={icon} height={16} size={14} weight="semibold" color={style.text} />
          <Text size={10} weight="medium" color={style.mutedText}>
            {label}
          </Text>
        </Column>
      ))}
    </Row>
  );
}
