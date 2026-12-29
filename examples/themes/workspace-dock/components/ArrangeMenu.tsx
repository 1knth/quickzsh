import { Column, Icon, Row, Surface, Text, type WindowLayout } from "quickzsh";
import type { DockColors } from "..";

const MENU_WIDTH = 236;

const LAYOUTS: { layout: WindowLayout; icon: string; label: string }[] = [
  { layout: "columns", icon: "rectangle.split.2x1", label: "Side by side" },
  { layout: "rows", icon: "rectangle.split.1x2", label: "Top and bottom" },
  { layout: "tabbed", icon: "rectangle.topthird.inset.filled", label: "Tabs" },
];

function ArrangeRow({
  icon,
  label,
  shortcut,
  selected,
  colors,
  onClick,
}: {
  icon: string;
  label: string;
  shortcut?: string;
  selected: boolean;
  colors: DockColors;
  onClick: () => void;
}) {
  return (
    <Row
      height={32}
      align="center"
      justify="between"
      paddingX={10}
      radius={7}
      background={selected ? colors.accent : "clear"}
      hover={{ background: selected ? colors.accent : colors.hover }}
      onClick={onClick}
    >
      <Row align="center" gap={10}>
        <Icon name={icon} width={20} size={13} color={colors.text} />
        <Text size={12.5} color={colors.text}>
          {label}
        </Text>
      </Row>
      <Text size={12.5} color={selected ? colors.text : colors.mutedText}>
        {shortcut}
      </Text>
    </Row>
  );
}

export function ArrangeMenu({
  centerX,
  screenWidth,
  marginY,
  layout,
  shortcuts,
  canSetLayout,
  canToggleFullscreen,
  colors,
  onSelectLayout,
  onToggleFullscreen,
  onClose,
}: {
  centerX: number;
  screenWidth: number;
  marginY: number;
  layout?: WindowLayout;
  shortcuts?: Partial<Record<WindowLayout | "fullscreen", string>>;
  canSetLayout: boolean;
  canToggleFullscreen: boolean;
  colors: DockColors;
  onSelectLayout: (layout: WindowLayout) => void;
  onToggleFullscreen: () => void;
  onClose: () => void;
}) {
  const showFullscreen = canToggleFullscreen && (!canSetLayout || Boolean(shortcuts?.fullscreen));
  const x = Math.round(Math.max(8, Math.min(screenWidth - MENU_WIDTH - 8, centerX - MENU_WIDTH / 2)));
  return (
    <Surface
      id="workspace-dock-arrange"
      anchor="bottom-left"
      screen="primary"
      x={x}
      marginY={marginY}
      width={MENU_WIDTH}
      level="status"
      radius={12}
      background={colors.menus}
      borderColor={colors.lines}
      borderWidth={1}
      shadow
      rememberPosition={false}
      enter="fade"
      onClickOutside={onClose}
    >
      <Column width={MENU_WIDTH} padding={7} gap={2}>
        {canSetLayout &&
          LAYOUTS.map(({ layout: itemLayout, icon, label }) => (
            <ArrangeRow
              key={itemLayout}
              icon={icon}
              label={label}
              shortcut={shortcuts?.[itemLayout]}
              selected={layout === itemLayout}
              colors={colors}
              onClick={() => onSelectLayout(itemLayout)}
            />
          ))}
        {showFullscreen && (
          <ArrangeRow
            icon="arrow.up.left.and.arrow.down.right"
            label="Fill the screen"
            shortcut={shortcuts?.fullscreen}
            selected={false}
            colors={colors}
            onClick={onToggleFullscreen}
          />
        )}
      </Column>
    </Surface>
  );
}
