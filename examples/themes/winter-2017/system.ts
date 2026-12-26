import { useCommand } from "quickzsh";

export function shortTime(date: Date): string {
  return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function shortDate(date: Date): string {
  return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

export function longDate(date: Date): string {
  return date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}

export function weekOf(date: Date): Date[] {
  const sunday = date.getDate() - date.getDay();
  return [0, 1, 2, 3, 4, 5, 6].map((day) => new Date(date.getFullYear(), date.getMonth(), sunday + day));
}

export function batteryIcon(percent: number, charging: boolean): string {
  if (charging) return "battery.100.bolt";
  return `battery.${Math.round(percent / 25) * 25}`;
}

export function speakerIcon(volume: number, muted: boolean): string {
  if (muted || volume <= 0) return "speaker.slash.fill";
  if (volume < 34) return "speaker.wave.1.fill";
  if (volume < 67) return "speaker.wave.2.fill";
  return "speaker.wave.3.fill";
}

export function outputIcon(name: string): string {
  if (/macbook/i.test(name)) return "laptopcomputer";
  if (/display|hdmi/i.test(name)) return "display";
  if (/airpods|headphone|^w[hf]-/i.test(name)) return "headphones";
  return "hifispeaker.fill";
}

export function duration(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours === 0 ? `${minutes} min` : `${hours} h ${minutes} min`;
}

export function openSettings(pane: string) {
  Bun.spawn(["open", `x-apple.systempreferences:${pane}`]);
}

export function openApp(name: string) {
  Bun.spawn(["open", "-a", name]);
}

export function turnDisplayOff() {
  Bun.spawn(["pmset", "displaysleepnow"]);
}

export function useBluetooth() {
  const { stdout } = useCommand("system_profiler SPBluetoothDataType -json", 5000);
  if (!stdout) return { on: false, status: "Checking…" };
  const [bluetooth] = JSON.parse(stdout).SPBluetoothDataType;
  const on = bluetooth?.controller_properties?.controller_state === "attrib_on";
  const devices: string[] = (bluetooth?.device_connected ?? []).flatMap(Object.keys);
  let status = "Off";
  if (on) status = devices.length > 1 ? `${devices.length} devices` : (devices[0] ?? "On");
  return { on, status };
}
