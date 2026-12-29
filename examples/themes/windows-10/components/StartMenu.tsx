import { Column, Icon, Row, Spacer, Stack, Surface, Text, useState } from "quickzsh";
import { colors, menuStyle } from "..";
import { openPath, type App } from "../apps";
import { openApp, openHomeFolder } from "../system";
import { TASKBAR_HEIGHT } from "./Taskbar";
import { Tiles, TILES_WIDTH, type Page } from "./Tiles";
import { WeatherPage } from "./WeatherPage";
import { AppsMenu } from "./menus/AppsMenu";
import { BatteryMenu } from "./menus/BatteryMenu";
import { CalendarMenu } from "./menus/CalendarMenu";
import { PowerMenu } from "./menus/PowerMenu";
import { SystemMenu } from "./menus/SystemMenu";

const HEIGHT = 584;
const PAGES = { calendar: CalendarMenu, weather: WeatherPage, battery: BatteryMenu, system: SystemMenu };

function RailButton({ icon, onClick }: { icon: string; onClick: () => void }) {
  return (
    <Stack width={48} height={39} hover={{ background: colors.hover }} onClick={onClick}>
      <Icon name={icon} size={16} color={colors.text} />
    </Stack>
  );
}

export function StartMenu({ apps, onClose }: { apps: App[]; onClose: () => void }) {
  const [page, setPage] = useState<Page | null>(null);
  const PageMenu = page && PAGES[page];
  const menu = { style: menuStyle, onClose };
  const closeAfter = (action: () => void) => () => {
    action();
    onClose();
  };
  const launch = (app: App) => {
    openPath(app.path);
    onClose();
  };
  return (
    <Surface
      id="windows-10-start"
      anchor="bottom-left"
      screen="primary"
      marginX={0}
      marginY={TASKBAR_HEIGHT}
      height={HEIGHT}
      radius={0}
      background={colors.bar}
      shadow
      rememberPosition={false}
      enter="slide-up"
      exit="fade"
      onClickOutside={onClose}
    >
      <Row height={HEIGHT} paddingRight={18}>
        <Column width={48} height={HEIGHT} paddingBottom={6}>
          <Spacer />
          <RailButton icon="doc" onClick={closeAfter(openHomeFolder)} />
          <RailButton icon="photo" onClick={closeAfter(() => openApp("Photos"))} />
          <RailButton icon="gearshape.fill" onClick={closeAfter(() => openApp("System Settings"))} />
        </Column>
        <Column paddingTop={16}>
          <AppsMenu {...menu} width={232} rows={14} />
        </Column>
        <Column width={TILES_WIDTH + 16} height={HEIGHT} paddingLeft={16} paddingTop={16} paddingBottom={10} gap={9}>
          {PageMenu ? (
            <PageMenu {...menu} width={TILES_WIDTH} onBack={() => setPage(null)} />
          ) : (
            <>
              <Text size={13} weight="semibold" color={colors.text}>
                Right now
              </Text>
              <Tiles apps={apps} onOpen={launch} onPage={setPage} onClose={onClose} />
              <Spacer />
              <PowerMenu {...menu} width={TILES_WIDTH} />
            </>
          )}
        </Column>
      </Row>
    </Surface>
  );
}
