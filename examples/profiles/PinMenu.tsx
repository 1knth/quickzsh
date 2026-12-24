/** @jsxImportSource quickzsh */
import { Column, Icon, Row, Surface, Text } from "quickzsh";
import { AppIcon } from "./AppIcon";
import { activate, type TaskbarApp } from "./apps";

const WIDTH = 208;

interface PinMenuProps {
  app: TaskbarApp;
  iconCenter: number;
  bottom: number;
  radius: number;
  background: string;
  color: string;
  hover: string;
  onTogglePin: (name: string) => void;
  onClose: () => void;
}

export function PinMenu({
  app,
  iconCenter,
  bottom,
  radius,
  background,
  color,
  hover,
  onTogglePin,
  onClose,
}: PinMenuProps) {
  const item = {
    width: WIDTH - 8,
    height: 34,
    align: "center" as const,
    gap: 11,
    paddingX: 10,
    radius: radius / 2,
    hover: { background: hover },
  };
  return (
    <Surface
      id="taskbar-pin-menu"
      at="bottom-left"
      marginX={Math.max(4, iconCenter - WIDTH / 2)}
      marginY={bottom}
      width={WIDTH}
      radius={radius}
      background={background}
      borderColor={hover}
      borderWidth={1}
      rememberPosition={false}
      enter="slide-up"
      exit="fade"
      onClickOutside={onClose}
    >
      <Column padding={4}>
        <Row
          {...item}
          onClick={() => {
            activate(app);
            onClose();
          }}
        >
          <AppIcon appName={app.name} size={16} />
          <Text size={12.5} color={color} maxWidth={150}>
            {app.name}
          </Text>
        </Row>
        <Row
          {...item}
          onClick={() => {
            onTogglePin(app.name);
            onClose();
          }}
        >
          <Icon name={app.pinned ? "pin.slash" : "pin"} width={16} size={13} color={color} />
          <Text size={12.5} color={color}>
            {app.pinned ? "Unpin from taskbar" : "Pin to taskbar"}
          </Text>
        </Row>
      </Column>
    </Surface>
  );
}
