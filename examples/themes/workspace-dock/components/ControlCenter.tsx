import { Column, Surface, useControls, useState } from "quickzsh";
import type { DockColors } from "..";
import { openSettings } from "../system";
import { BatteryPage } from "./BatteryPage";
import { PANEL_WIDTH } from "./controls";
import { HomePage, type PageName } from "./HomePage";
import { SoundPage } from "./SoundPage";
import { WifiPage } from "./WifiPage";

const PAGES = { home: HomePage, wifi: WifiPage, sound: SoundPage, battery: BatteryPage };

export function ControlCenter({
  centerX,
  marginY,
  colors,
  onClose,
}: {
  centerX: number;
  marginY: number;
  colors: DockColors;
  onClose: () => void;
}) {
  const [page, setPage] = useState<PageName>("home");
  const controls = useControls();
  if (!controls) return null;
  const Page = PAGES[page];

  return (
    <Surface
      id="workspace-dock-controls"
      anchor="bottom-left"
      screen="primary"
      x={Math.round(centerX - PANEL_WIDTH / 2)}
      marginY={marginY}
      width={PANEL_WIDTH}
      radius={16}
      level="status"
      background={colors.menus}
      borderColor={colors.lines}
      borderWidth={1}
      shadow
      rememberPosition={false}
      enter="fade"
      onClickOutside={onClose}
    >
      <Column padding={12} align="stretch">
        <Page
          key={page}
          controls={controls}
          colors={colors}
          onOpen={setPage}
          onSettings={(pane: string) => {
            openSettings(pane);
            onClose();
          }}
          onClose={onClose}
        />
      </Column>
    </Surface>
  );
}
