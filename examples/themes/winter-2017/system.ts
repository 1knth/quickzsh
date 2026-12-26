export function shortTime(date: Date): string {
  return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function shortDate(date: Date): string {
  return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

export function longDate(date: Date): string {
  return date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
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

export function setVolume(percent: number) {
  Bun.spawn(["osascript", "-e", `set volume output volume ${Math.round(percent)}`]);
}

export function toggleMute() {
  Bun.spawn([
    "osascript",
    "-e",
    "set volume output muted not (output muted of (get volume settings))",
  ]);
}
