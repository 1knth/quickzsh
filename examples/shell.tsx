import { render, Shell, useScreen, Widgets } from "quickzsh";
import { MusicTab, NotchIsland, OffTab, TimerTab, WeatherTab } from "./components/NotchIsland";

function DefaultShell() {
  const screen = useScreen();
  return (
    <Shell>
      {screen.hasNotch && (
        <NotchIsland>
          <MusicTab />
          <WeatherTab />
          <TimerTab />
          <OffTab />
        </NotchIsland>
      )}
      <Widgets />
    </Shell>
  );
}

render(<DefaultShell />);
