export function shortTime(date: Date): string {
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function batteryIcon(percent: number): string {
  return `battery.${Math.round(percent / 25) * 25}`;
}
