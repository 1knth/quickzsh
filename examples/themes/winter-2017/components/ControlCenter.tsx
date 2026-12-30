import { Column, Surface, useControls, useState } from "quickzsh";
import type { WinterColors } from "..";
import { CONTENT_WIDTH, PANEL_WIDTH } from "./controls";
import { HomePage, type PageName } from "./HomePage";
import { BatteryMenu } from "./menus/BatteryMenu";
import { BluetoothMenu } from "./menus/BluetoothMenu";
import { CalendarMenu } from "./menus/CalendarMenu";
import { SoundMenu } from "./menus/SoundMenu";
import { WifiMenu } from "./menus/WifiMenu";

const PAGES = { wifi: WifiMenu, bluetooth: BluetoothMenu, sound: SoundMenu, battery: BatteryMenu, calendar: CalendarMenu };

export function ControlCenter({
  marginY,
  colors,
  onClose,
}: {
  marginY: number;
  colors: WinterColors;
  onClose: () => void;
}) {
  const [page, setPage] = useState<PageName | null>(null);
  const controls = useControls();
  if (!controls) return null;
  const PageMenu = page && PAGES[page];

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
        {PageMenu ? (
          <PageMenu style={colors} width={CONTENT_WIDTH} onBack={() => setPage(null)} onClose={onClose} />
        ) : (
          <HomePage controls={controls} colors={colors} onOpen={setPage} onClose={onClose} />
        )}
      </Column>
    </Surface>
  );
}
