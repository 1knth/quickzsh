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
