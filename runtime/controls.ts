import { sendMessage } from "./reconciler";

export type SwitchControl = "wifi" | "nightShift" | "trueTone" | "darkMode" | "keepAwake" | "muted";
export type LevelControl = "brightness" | "keyboardBrightness" | "volume" | "inputVolume";

export function setSwitch(control: SwitchControl, on: boolean) {
  sendMessage({ type: "control", control, value: on ? 1 : 0 });
}

export function setLevel(control: LevelControl, percent: number) {
  sendMessage({ type: "control", control, value: percent });
}

export function setAudioOutput(id: number) {
  sendMessage({ type: "control", control: "output", value: id });
}

const POWER_COMMANDS = {
  "screen-off": ["pmset", "displaysleepnow"],
  sleep: ["pmset", "sleepnow"],
  "log-out": loginWindowEvent("aevtlogo"),
  restart: loginWindowEvent("aevtrrst"),
  "shut-down": loginWindowEvent("aevtrsdn"),
};

export type PowerAction = keyof typeof POWER_COMMANDS;

export function power(action: PowerAction) {
  Bun.spawn(POWER_COMMANDS[action]);
}

function loginWindowEvent(code: string): string[] {
  return ["osascript", "-e", `tell application "loginwindow" to «event ${code}»`];
}
