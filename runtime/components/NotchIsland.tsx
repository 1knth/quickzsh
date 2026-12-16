/** @jsxImportSource quickzsh */
import type { Child } from "../jsx-runtime";
import type { NotchIslandSpec, NotchTabSpec } from "../protocol";

export type BuiltinMode = "music" | "weather" | "timer" | "off";

export interface NotchTabProps extends Omit<NotchTabSpec, "builtin" | "idle" | "peek" | "panel"> {
  icon: string;
  idle?: Child;
  peek?: Child;
  panel?: Child;
}

export interface NotchIslandProps extends Omit<NotchIslandSpec, "tabs"> {
  id?: string;
  modes?: BuiltinMode[];
  children?: Child;
}

export function NotchTab({ idle, peek, panel, ...tab }: NotchTabProps) {
  return (
    <notch-tab {...tab}>
      <notch-slot name="idle">{idle}</notch-slot>
      <notch-slot name="peek">{peek}</notch-slot>
      <notch-slot name="panel">{panel}</notch-slot>
    </notch-tab>
  );
}

export function MusicTab() {
  return <notch-tab id="music" builtin="music" />;
}

export function WeatherTab() {
  return <notch-tab id="weather" builtin="weather" />;
}

export function TimerTab() {
  return <notch-tab id="timer" builtin="timer" />;
}

export function OffTab() {
  return <notch-tab id="off" builtin="off" />;
}

const BUILTIN_TABS = { music: MusicTab, weather: WeatherTab, timer: TimerTab, off: OffTab };
const DEFAULT_MODES: BuiltinMode[] = ["music", "weather", "timer", "off"];

export function NotchIsland({ id = "island", modes, children, ...spec }: NotchIslandProps) {
  const builtinModes = modes ?? (children ? [] : DEFAULT_MODES);
  return (
    <notch-island id={id} {...spec}>
      {builtinModes.map((mode) => {
        const Tab = BUILTIN_TABS[mode];
        return <Tab key={mode} />;
      })}
      {children}
    </notch-island>
  );
}
