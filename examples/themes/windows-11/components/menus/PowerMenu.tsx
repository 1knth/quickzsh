import { Column, Icon, power, Row, Text, type PowerAction } from "quickzsh";
import { rowRadius, type MenuProps } from "./Menu";

const POWER_BUTTONS: { icon: string; label: string; action: PowerAction }[] = [
  { icon: "display", label: "Screen off", action: "screen-off" },
  { icon: "moon.fill", label: "Sleep", action: "sleep" },
  { icon: "rectangle.portrait.and.arrow.right", label: "Log out", action: "log-out" },
  { icon: "arrow.clockwise", label: "Restart", action: "restart" },
  { icon: "power", label: "Shut down", action: "shut-down" },
];

export function PowerMenu({ style, width, onClose }: MenuProps) {
  return (
    <Row width={width}>
      {POWER_BUTTONS.map(({ icon, label, action }) => (
        <Column
          key={label}
          width={width / POWER_BUTTONS.length}
          height={52}
          align="center"
          justify="center"
          gap={6}
          radius={rowRadius(style)}
          hover={{ background: style.hover }}
          press={{ scale: 0.95 }}
          onClick={() => {
            power(action);
            onClose();
          }}
        >
          <Icon name={icon} height={16} size={14} weight="semibold" color={style.text} />
          <Text size={10} weight="medium" color={style.mutedText}>
            {label}
          </Text>
        </Column>
      ))}
    </Row>
  );
}
