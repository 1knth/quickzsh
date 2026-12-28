export function shortTime(date: Date): string {
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function shortDate(date: Date): string {
  return date.toLocaleDateString("en-US");
}

export function batteryIcon(percent: number, charging: boolean): string {
  if (charging) return "battery.100.bolt";
  return `battery.${Math.round(percent / 25) * 25}`;
}

export function openApp(name: string) {
  Bun.spawn(["open", "-a", name]);
}

export function openAppLauncher() {
  Bun.spawn(["sh", "-c", "open -a Launchpad || open -a Apps"]);
}

export function openSettings(pane: string) {
  Bun.spawn(["open", `x-apple.systempreferences:${pane}`]);
}

export function openHomeFolder() {
  Bun.spawn(["open", Bun.env.HOME!]);
}

export function turnDisplayOff() {
  Bun.spawn(["pmset", "displaysleepnow"]);
}
