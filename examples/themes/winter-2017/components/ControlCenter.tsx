import { Column, Surface, useControls, useState } from "quickzsh";
import type { WinterColors } from "..";
import { openSettings } from "../system";
import { BatteryPage } from "./BatteryPage";
import { PANEL_WIDTH } from "./controls";
import { HomePage, type PageName } from "./HomePage";
import { SoundPage } from "./SoundPage";
import { WifiPage } from "./WifiPage";

const PAGES = { home: HomePage, wifi: WifiPage, sound: SoundPage, battery: BatteryPage };

export function ControlCenter({
  marginY,
  colors,
  onClose,
}: {
  marginY: number;
  colors: WinterColors;
  onClose: () => void;
}) {
  const [page, setPage] = useState<PageName>("home");
  const controls = useControls();
  if (!controls) return null;
  const Page = PAGES[page];

  return (
    <Surface
      id="winter-control-center"
      anchor="bottom"
      screen="all"
      marginX={0}
      marginY={marginY}
      width={PANEL_WIDTH}
      radius={19}
      level="floating"
      background={colors.menus}
      borderColor={colors.lines}
      borderWidth={0.75}
      rememberPosition={false}
      enter="slide-up"
      exit="fade"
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
