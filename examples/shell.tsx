import { MusicTab, NotchIsland, OffTab, render, Shell, TimerTab, WeatherTab } from "quickzsh";

render(
  <Shell>
    <NotchIsland>
      <MusicTab />
      <WeatherTab />
      <TimerTab />
      <OffTab />
    </NotchIsland>
  </Shell>,
);
