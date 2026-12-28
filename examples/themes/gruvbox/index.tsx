import { useControl, useState } from "quickzsh";
import { Bar } from "./components/Bar";
import { MusicCard } from "./components/MusicCard";

export const colors = {
  background: "#1d2021",
  raised: "#32302f",
  track: "#504945",
  text: "#ebdbb2",
  bright: "#fbf1c7",
  mutedText: "#a89984",
  red: "#fb4934",
  green: "#b8bb26",
  yellow: "#fabd2f",
  blue: "#83a598",
  aqua: "#8ec07c",
  orange: "#fe8019",
};

export const summary = "Vertical bar with gauges and music";

export default function GruvboxTheme() {
  const [open, setOpen] = useState(false);
  const toggle = () => setOpen((wasOpen) => !wasOpen);
  useControl("gruvbox", toggle);

  return (
    <>
      <Bar musicOpen={open} onMusic={toggle} />
      {open && <MusicCard onClose={() => setOpen(false)} />}
    </>
  );
}
