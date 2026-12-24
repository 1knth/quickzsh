import { AGENT_WORKSPACE, useRing } from "./ring";

export interface Workspace {
  name: string;
  number: string;
  label: string;
  focused: boolean;
  urgent: boolean;
}

export function useWorkspaces(): Workspace[] {
  return useRing().workspaces.map(({ name, focused, urgent }) => {
    const [number, label = number] = name === AGENT_WORKSPACE ? ["A"] : name.split(":");
    return { name, number, label, focused, urgent };
  });
}

export function setVolume(percent: number) {
  Bun.spawn(["osascript", "-e", `set volume output volume ${percent}`]);
}

export function toggleMute() {
  Bun.spawn([
    "osascript",
    "-e",
    "set volume output muted not (output muted of (get volume settings))",
  ]);
}
