export function openApp(name: string) {
  Bun.spawn(["open", "-a", name]);
}

export function openAppLauncher() {
  Bun.spawn(["sh", "-c", "open -a Launchpad || open -a Apps"]);
}

export function openSettings(pane: string) {
  Bun.spawn(["open", `x-apple.systempreferences:${pane}`]);
}

export function shortTime(date: Date): string {
  return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}
