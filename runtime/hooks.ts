import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { useCommand, useHotkeys, useMemo, useNetwork, useState } from "./reconciler";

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
const TEXT_CHARACTERS = [..."abcdefghijklmnopqrstuvwxyz0123456789"];

export function usePopup<Name extends string>() {
  const [open, setOpen] = useState<Name | null>(null);
  return {
    open,
    toggle: (name: Name) => setOpen((current) => (current === name ? null : name)),
    close: (name: Name) => setOpen((current) => (current === name ? null : current)),
  };
}

export function useTextInput(text: string, onChange: (text: string) => void) {
  const typing = TEXT_CHARACTERS.flatMap((character) => [
    [character, () => onChange(text + character)],
    [`shift+${character}`, () => onChange(text + character)],
  ]);
  useHotkeys({
    ...Object.fromEntries(typing),
    space: () => text && onChange(`${text} `),
    delete: () => onChange(text.slice(0, -1)),
  });
}

export function useInstalledApps(): InstalledApp[] {
  return useMemo(readInstalledApps, []);
}

function readInstalledApps(): InstalledApp[] {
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

export function useBusyApps(): BusyApp[] {
  const { stdout } = useCommand("ps -Ao pcpu=,rss=,comm=", 3000);
  return useMemo(() => readBusyApps(stdout), [stdout]);
}

export function readBusyApps(processes: string): BusyApp[] {
  const apps = new Map<string, BusyApp>();
  for (const line of processes.split("\n")) {
    const [, cpu, kilobytes, path] = line.match(/^\s*([\d.]+)\s+(\d+)\s+(\/.*?\.app)\//) ?? [];
    if (!path) continue;
    const app = apps.get(path) ?? { name: basename(path, ".app"), path, cpu: 0, memoryMB: 0 };
    app.cpu += Number(cpu) / navigator.hardwareConcurrency;
    app.memoryMB += Number(kilobytes) / 1024;
    apps.set(path, app);
  }
  return [...apps.values()].sort((a, b) => b.cpu - a.cpu);
}

export function useBatteryHealth(): { percent: number; cycles: number } | null {
  const { stdout } = useCommand("ioreg -rn AppleSmartBattery");
  if (!stdout) return null;
  const field = (name: string) => Number(stdout.match(new RegExp(`"${name}" = (\\d+)`))?.[1]);
  return {
    percent: Math.round((field("AppleRawMaxCapacity") / field("DesignCapacity")) * 100),
    cycles: field("CycleCount"),
  };
}

export function useNetworkAddresses(): { router: string; dns: string } {
  const { interfaceName } = useNetwork();
  const { stdout } = useCommand(
    `for option in router domain_name_server; do ipconfig getoption ${interfaceName || "en0"} $option || echo; done`,
    5000,
  );
  const [router = "", dns = ""] = stdout.split("\n");
  return { router, dns };
}

export function useBluetooth(): { on: boolean; devices: BluetoothDevice[] } | null {
  const { stdout } = useCommand("system_profiler SPBluetoothDataType -json", 5000);
  return useMemo(() => (stdout ? readBluetooth(stdout) : null), [stdout]);
}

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
