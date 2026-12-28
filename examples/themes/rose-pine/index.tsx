import { useControl, useState } from "quickzsh";
import { Bar } from "./components/Bar";
import { Dashboard } from "./components/Dashboard";

export const colors = {
  glass: "#191724a0",
  edge: "#ffffff1f",
  card: "#ffffff12",
  track: "#ffffff14",
  hover: "#ffffff1a",
  base: "#191724",
  text: "#e0def4",
  mutedText: "#a5a1bd",
  empty: "#ffffff55",
  love: "#eb6f92",
  gold: "#f6c177",
  rose: "#ebbcba",
  foam: "#9ccfd8",
  iris: "#c4a7e7",
};

export const summary = "Glass pills and dashboard";

export default function RosePineTheme() {
  const [open, setOpen] = useState(false);
  const toggle = () => setOpen((wasOpen) => !wasOpen);
  useControl("rose-pine", toggle);

  return (
    <>
      <Bar onClock={toggle} />
      {open && <Dashboard onClose={() => setOpen(false)} />}
    </>
  );
}
