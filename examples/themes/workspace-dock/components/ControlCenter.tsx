import { Column, Surface, useControls, useState } from "quickzsh";
import type { DockColors } from "..";
import { CONTENT_WIDTH, PANEL_WIDTH } from "./controls";
import { HomePage, type PageName } from "./HomePage";
import { BatteryMenu } from "./menus/BatteryMenu";
import { BluetoothMenu } from "./menus/BluetoothMenu";
import { CalendarMenu } from "./menus/CalendarMenu";
import { SoundMenu } from "./menus/SoundMenu";
import { WifiMenu } from "./menus/WifiMenu";

const PAGES = { wifi: WifiMenu, bluetooth: BluetoothMenu, sound: SoundMenu, battery: BatteryMenu, calendar: CalendarMenu };

export function ControlCenter({
  centerX,
  screenWidth,
  marginY,
  colors,
  onClose,
}: {
  centerX: number;
  screenWidth: number;
  marginY: number;
  colors: DockColors;
  onClose: () => void;
}) {
  const [page, setPage] = useState<PageName | null>(null);
  const controls = useControls();
  if (!controls) return null;
  const PageMenu = page && PAGES[page];
  const x = Math.round(Math.max(8, Math.min(screenWidth - PANEL_WIDTH - 8, centerX - PANEL_WIDTH / 2)));

  return (
    <Surface
      id="workspace-dock-controls"
      anchor="bottom-left"
      screen="primary"
      x={x}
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
        {PageMenu ? (
          <PageMenu style={colors} width={CONTENT_WIDTH} onBack={() => setPage(null)} onClose={onClose} />
        ) : (
          <HomePage controls={controls} colors={colors} onOpen={setPage} onClose={onClose} />
        )}
      </Column>
    </Surface>
  );
}
