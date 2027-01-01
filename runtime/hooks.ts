import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { useCallback, useCommand, useEffect, useHotkeys, useMemo, useNetwork, useRef, useState } from "./reconciler";

export interface InstalledApp {
  name: string;
  path: string;
}

export interface BusyApp {
  name: string;
  path: string;
  cpu: number;
  memoryMB: number;
}

export interface BluetoothDevice {
  name: string;
  kind: string;
  connected: boolean;
  battery?: string;
}

const APP_FOLDERS = ["/Applications", "/System/Applications", join(homedir(), "Applications")];
const FINDER = "/System/Library/CoreServices/Finder.app";
const LETTERS = [..."abcdefghijklmnopqrstuvwxyz"];
const DIGITS = [..."0123456789"];
const INTERFACE_NAME = /^[a-zA-Z0-9._-]+$/;
const GRAPHEME_SEGMENTER = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export function deleteLastGrapheme(text: string): string {
  if (!text) return "";
  let lastIndex = 0;
  for (const segment of GRAPHEME_SEGMENTER.segment(text)) {
    lastIndex = segment.index;
  }
  return text.slice(0, lastIndex);
}

export function usePopup<Name extends string>() {
  const [open, setOpen] = useState<Name | null>(null);
  const toggle = useCallback((name: Name) => setOpen((current) => (current === name ? null : name)), []);
  const close = useCallback((name: Name) => setOpen((current) => (current === name ? null : current)), []);
  return { open, toggle, close };
}

export function useTextInput(text: string, onChange: (text: string) => void) {
  const current = useRef(text);
  current.current = text;
  const update = (next: string) => {
    current.current = next;
    onChange(next);
  };
  const typing = [
    ...LETTERS.flatMap((character) => [
      [character, () => update(current.current + character)],
      [`shift+${character}`, () => update(current.current + character)],
    ]),
    ...DIGITS.map((digit) => [digit, () => update(current.current + digit)]),
  ];
  useHotkeys({
    ...Object.fromEntries(typing),
    space: () => current.current && update(`${current.current} `),
    delete: () => update(deleteLastGrapheme(current.current)),
  });
}

export function useInstalledApps(): InstalledApp[] {
  return useMemo(readInstalledApps, []);
}

export function readInstalledApps(folders: string[] = APP_FOLDERS): InstalledApp[] {
  const seen = new Set<string>([FINDER]);
  const apps = [{ name: "Finder", path: FINDER }];
  for (const folder of folders.filter(existsSync)) {
    for (const pattern of ["*.app", "*/*.app"]) {
      for (const entry of new Bun.Glob(pattern).scanSync({ cwd: folder, onlyFiles: false })) {
        let resolved: string;
        try {
          resolved = realpathSync(join(folder, entry));
        } catch {
          continue;
        }
        if (seen.has(resolved)) continue;
        seen.add(resolved);
        apps.push({ name: basename(entry, ".app"), path: resolved });
      }
    }
  }
  return apps.sort((a, b) => a.name.localeCompare(b.name));
}

export function useBusyApps(): BusyApp[] {
  const { stdout } = useCommand("LC_ALL=C ps -Ao pcpu=,rss=,comm=", 3000);
  return useMemo(() => readBusyApps(stdout), [stdout]);
}

export function readBusyApps(processes: string): BusyApp[] {
  const cores = navigator.hardwareConcurrency || 1;
  const apps = new Map<string, BusyApp>();
  for (const line of processes.split("\n")) {
    const [, cpu, kilobytes, path] = line.match(/^\s*([\d.]+)\s+(\d+)\s+(\/.*?\.app)\//) ?? [];
    if (!path) continue;
    const app = apps.get(path) ?? { name: basename(path, ".app"), path, cpu: 0, memoryMB: 0 };
    app.cpu += Number(cpu) / cores;
    app.memoryMB += Number(kilobytes) / 1024;
    apps.set(path, app);
  }
  return [...apps.values()].sort((a, b) => b.cpu - a.cpu);
}

export function readBatteryHealth(report: string): { percent: number; cycles: number } | null {
  if (!report) return null;
  const field = (name: string) => Number(report.match(new RegExp(`"${name}"\\s*=\\s*(\\d+)`))?.[1]);
  const rawMax = field("AppleRawMaxCapacity");
  const design = field("DesignCapacity");
  const cycles = field("CycleCount");
  if (!Number.isFinite(rawMax) || !Number.isFinite(design) || design <= 0 || !Number.isFinite(cycles)) {
    return null;
  }
  return {
    percent: Math.min(100, Math.round((rawMax / design) * 100)),
    cycles,
  };
}

export function useBatteryHealth(): { percent: number; cycles: number } | null {
  const { stdout } = useCommand("ioreg -rn AppleSmartBattery");
  return useMemo(() => readBatteryHealth(stdout), [stdout]);
}

async function readIpconfigOption(interfaceName: string, option: string): Promise<string> {
  try {
    const child = Bun.spawn(["/usr/sbin/ipconfig", "getoption", interfaceName, option], {
      stdout: "pipe",
      stderr: "ignore",
    });
    const [stdout, exitCode] = await Promise.all([new Response(child.stdout).text(), child.exited]);
    return exitCode === 0 ? stdout.trim().split("\n")[0]?.trim() ?? "" : "";
  } catch {
    return "";
  }
}

export function useNetworkAddresses(): { router: string; dns: string } {
  const { connected, interfaceName, ip } = useNetwork();
  const [addresses, setAddresses] = useState({ router: "", dns: "" });

  useEffect(() => {
    if (!connected || !interfaceName || !INTERFACE_NAME.test(interfaceName)) {
      setAddresses((prev) => (prev.router === "" && prev.dns === "" ? prev : { router: "", dns: "" }));
      return;
    }
    let cancelled = false;
    const read = async () => {
      const [router, dns] = await Promise.all([
        readIpconfigOption(interfaceName, "router"),
        readIpconfigOption(interfaceName, "domain_name_server"),
      ]);
      if (cancelled) return;
      setAddresses((prev) => (prev.router === router && prev.dns === dns ? prev : { router, dns }));
    };
    void read();
    const timer = setInterval(() => void read(), 15_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [connected, interfaceName, ip]);

  return addresses;
}

export function useBluetooth(): { on: boolean; devices: BluetoothDevice[] } | null {
  const { stdout } = useCommand("system_profiler SPBluetoothDataType -json", 5000);
  return useMemo(() => (stdout ? readBluetooth(stdout) : null), [stdout]);
}

export function readBluetooth(report: string): { on: boolean; devices: BluetoothDevice[] } | null {
  let bluetooth: Record<string, any> | undefined;
  try {
    const parsed = JSON.parse(report);
    const list = parsed?.SPBluetoothDataType;
    if (!Array.isArray(list)) return null;
    bluetooth = list[0];
  } catch {
    return null;
  }
  const read = (entries: Record<string, Record<string, string>>[] = [], connected: boolean) =>
    entries.flatMap(Object.entries<Record<string, string>>).flatMap(([name, device]) => {
      const kind = device.device_minorType;
      if (!kind && !connected) return [];
      const battery =
        device.device_batteryLevelMain ??
        device.device_batteryLevelLeft ??
        device.device_batteryLevelRight ??
        device.device_batteryLevelCase;
      return [{ name, kind: kind ?? "", connected, battery }];
    });
  return {
    on: bluetooth?.controller_properties?.controller_state === "attrib_on",
    devices: [...read(bluetooth?.device_connected, true), ...read(bluetooth?.device_not_connected, false)],
  };
}
