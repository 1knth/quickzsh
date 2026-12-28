import { useControl, useState } from "quickzsh";
import { useApps } from "./apps";
import { StartMenu } from "./components/StartMenu";
import { Taskbar } from "./components/Taskbar";

export const colors = {
  bar: "#05070c",
  search: "#ffffff14",
  hover: "#ffffff1f",
  text: "#ffffff",
  mutedText: "#ffffffa6",
  accent: "#0a5bd8",
  underline: "#6db6ff",
  weather: "#1140a8",
  memory: "#4d8dff",
  tile: "#0b2a6b",
  graph: "#7cc0ff",
};

export const weather = { location: "San Francisco", latitude: 37.7749, longitude: -122.4194 };

export const summary = "Start menu with live tiles";

export default function Windows10Theme() {
  const apps = useApps();
  const [open, setOpen] = useState(false);
  const toggle = () => setOpen((wasOpen) => !wasOpen);
  useControl("windows-10", toggle);

  return (
    <>
      <Taskbar apps={apps} menuOpen={open} onStart={toggle} />
      {open && <StartMenu apps={apps} onClose={() => setOpen(false)} />}
    </>
  );
}
