import { useControl, useState } from "quickzsh";
import { QuickSettings } from "./components/QuickSettings";
import { Taskbar } from "./components/Taskbar";

export const colors = {
  frost: "#eef4ff8c",
  edge: "#ffffff90",
  text: "#10131a",
  mutedText: "#10131a99",
  button: "#ffffffb0",
  hover: "#ffffff80",
  track: "#10131a2e",
  footer: "#10131a0d",
  accent: "#0a63d1",
  onAccent: "#ffffff",
};

export const summary = "Frosted taskbar with quick settings";

export default function Windows11Theme() {
  const [open, setOpen] = useState(false);
  const toggle = () => setOpen((wasOpen) => !wasOpen);
  useControl("windows-11", toggle);

  return (
    <>
      <Taskbar settingsOpen={open} onSettings={toggle} />
      {open && <QuickSettings onClose={() => setOpen(false)} />}
    </>
  );
}
