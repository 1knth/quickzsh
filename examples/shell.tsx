import { render, Shell, Themes, Widgets } from "quickzsh";

render(
  <Shell>
    <Themes initial="taskbar" hotkey="alt+p" />
    <Widgets />
  </Shell>,
);
