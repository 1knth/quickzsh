import { render, Shell, Themes, Widgets } from "quickzsh";

render(
  <Shell>
    <Themes initial="home" hotkey="alt+p" />
    <Widgets />
  </Shell>,
);
