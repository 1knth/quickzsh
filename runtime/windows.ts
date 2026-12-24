import type { WindowFrame } from "./protocol";
import { sendMessage } from "./reconciler";

export type WindowAction = "focus" | "minimize" | "close" | "fullscreen" | "next-display";
export type AppAction = "hide" | "unhide" | "quit" | "force-quit";

export function controlWindow(windowId: number, action: WindowAction) {
  sendMessage({ type: "window", action, windowId });
}

export function placeWindow(windowId: number, frame: WindowFrame) {
  sendMessage({ type: "window", action: "place", windowId, frame });
}

export function controlApp(pid: number, action: AppAction) {
  sendMessage({ type: "window", action, pid });
}

export function requestWindowAccess() {
  sendMessage({ type: "window", action: "request-access" });
}
