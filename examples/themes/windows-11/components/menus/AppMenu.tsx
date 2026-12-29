import { basename } from "node:path";
import { Column, controlApp, controlWindow, Image, Row, Text, useWindows } from "quickzsh";
import { MenuRow, ROW_HEIGHT, type MenuProps } from "./Menu";

const MAX_WINDOWS = 6;

export function AppMenu({ path, name, style, width, onClose }: MenuProps & { path: string; name: string }) {
  const running = useWindows().apps.find((app) => basename(app.path) === basename(path));
  const choose = (action: () => void) => () => {
    action();
    onClose();
  };
  return (
    <Column width={width} align="stretch">
      <Row height={ROW_HEIGHT} align="center" gap={9} paddingX={8}>
        <Image src={path} width={24} height={24} />
        <Text flex={1} size={13} weight="semibold" color={style.text}>
          {name}
        </Text>
      </Row>
      {running?.windows.slice(0, MAX_WINDOWS).map(({ id, title, focused, minimized }) => (
        <MenuRow
          key={id}
          icon="macwindow"
          label={title || name}
          checked={running.active && focused}
          dimmed={minimized}
          style={style}
          onClick={choose(() => controlWindow(id, "focus"))}
        />
      ))}
      {!running?.windows.length && (
        <MenuRow icon="arrow.up.forward.app" label="Open" style={style} onClick={choose(() => Bun.spawn(["open", path]))} />
      )}
      <MenuRow icon="folder" label="Show in Finder" style={style} onClick={choose(() => Bun.spawn(["open", "-R", path]))} />
      {running && (
        <>
          <MenuRow
            icon={running.hidden ? "eye" : "eye.slash"}
            label={running.hidden ? "Show" : "Hide"}
            style={style}
            onClick={choose(() => controlApp(running.pid, running.hidden ? "unhide" : "hide"))}
          />
          <MenuRow icon="xmark" label="Quit" style={style} onClick={choose(() => controlApp(running.pid, "quit"))} />
        </>
      )}
    </Column>
  );
}
