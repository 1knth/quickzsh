import { useSpaces } from "./reconciler";

export { Fragment, type Child, type ComponentFn, type VNode } from "./jsx-runtime";
export * from "./builder";
export * from "./components";
export { getThemeNumber, getThemeVar, parseStylesheet, setBaseCss, setThemeCss, setStylesheet } from "./css";
export * from "./primitives";
export type * from "./protocol";
export {
  createContext,
  forceCommit,
  handleMessage,
  render,
  renderTree,
  unmount,
  useAppearance,
  useAudio,
  useBattery,
  useCallback,
  useClock,
  useCommand,
  useContext,
  useControls,
  useControl,
  useDisk,
  useEffect,
  useFile,
  useFrontApp,
  useHotkeyErrors,
  useHotkeys,
  useInterval,
  useMemo,
  useNetwork,
  useRef,
  useScreen,
  useState,
  useSystemStats,
  useWindows,
  type Context,
  type ControlHandler,
  type FileSnapshot,
  type Send,
} from "./reconciler";
export const experimental = { useSpaces };
export {
  useBatteryHealth,
  useBluetooth,
  useBusyApps,
  useInstalledApps,
  useNetworkAddresses,
  usePopup,
  useTextInput,
  type BluetoothDevice,
  type BusyApp,
  type InstalledApp,
} from "./hooks";
export { useMedia, type MediaPaths, type MediaStatus, type MediaTrack } from "./media";
export { setWidgets, Widgets, type LoadedWidget } from "./widgets";
export * from "./windows";
export * from "./controls";
export * from "./wm";

declare global {
  interface ImportMeta {
    readonly dir: string;
    readonly path: string;
  }
}
