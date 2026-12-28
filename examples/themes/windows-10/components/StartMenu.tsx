import { Column, Icon, Image, Row, Spacer, Stack, Surface, Text } from "quickzsh";
import { colors } from "..";
import { openPath, type App } from "../apps";
import { openApp, openHomeFolder, openSettings, turnDisplayOff } from "../system";
import { TASKBAR_HEIGHT } from "./Taskbar";
import { Tiles } from "./Tiles";

const HEIGHT = 524;
const LISTED_APPS = 8;

function RailButton({ icon, onClick }: { icon: string; onClick: () => void }) {
  return (
    <Stack width={48} height={39} hover={{ background: colors.hover }} onClick={onClick}>
      <Icon name={icon} size={16} color={colors.text} />
    </Stack>
  );
}

function AppList({ apps, onOpen }: { apps: App[]; onOpen: (app: App) => void }) {
  const sorted = apps.slice(0, LISTED_APPS).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Column width={196} paddingTop={10} align="stretch">
      {sorted.map((app, index) => (
        <Column key={app.path} align="stretch">
          {app.name[0] !== sorted[index - 1]?.name[0] && (
            <Row height={21} align="center" paddingX={10}>
              <Text size={12} color={colors.mutedText}>
                {app.name[0]}
              </Text>
            </Row>
          )}
          <Row
            height={36}
            align="center"
            gap={11}
            paddingX={7}
            hover={{ background: colors.hover }}
            onClick={() => onOpen(app)}
          >
            <Image src={app.path} width={30} height={30} />
            <Text flex={1} size={13.5} weight="medium" color={colors.text}>
              {app.name}
            </Text>
          </Row>
        </Column>
      ))}
    </Column>
  );
}

export function StartMenu({ apps, onClose }: { apps: App[]; onClose: () => void }) {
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
          <RailButton
            icon="person.crop.circle"
            onClick={closeAfter(() => openSettings("com.apple.Users-Groups-Settings.extension"))}
          />
          <RailButton icon="doc" onClick={closeAfter(openHomeFolder)} />
          <RailButton icon="photo" onClick={closeAfter(() => openApp("Photos"))} />
          <RailButton icon="gearshape.fill" onClick={closeAfter(() => openApp("System Settings"))} />
          <RailButton icon="power" onClick={closeAfter(turnDisplayOff)} />
        </Column>
        <AppList apps={apps} onOpen={launch} />
        <Column paddingLeft={10} paddingTop={16} gap={9}>
          <Text size={13} weight="semibold" color={colors.text}>
            Right now
          </Text>
          <Tiles apps={apps} onOpen={launch} />
        </Column>
      </Row>
    </Surface>
  );
}
