import { Column, getWindowManager, Icon, Row, Surface, Text, useWindowManager, type WindowLayout } from "quickzsh";
import type { WinterColors } from "..";

export const LAYOUTS: Record<WindowLayout, { icon: string; label: string }> = {
  columns: { icon: "rectangle.split.2x1", label: "Side by side" },
  rows: { icon: "rectangle.split.1x2", label: "Top and bottom" },
  tabbed: { icon: "rectangle.topthird.inset.filled", label: "Tabs" },
};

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
  colors: WinterColors;
  onClick: () => void;
}) {
  const background = selected ? colors.accent : "clear";
  const color = selected ? colors.onAccent : colors.text;
  return (
    <Row
      height={32}
      align="center"
      justify="between"
      paddingX={10}
      radius={11}
      background={background}
      hover={{ background: selected ? background : colors.hover }}
      onClick={onClick}
    >
      <Row align="center" gap={10}>
        <Icon name={icon} width={20} size={13} color={color} />
        <Text size={12.5} weight="medium" color={color}>
          {label}
        </Text>
      </Row>
      <Text size={12.5} color={selected ? colors.onAccent : colors.mutedText}>
        {shortcut}
      </Text>
    </Row>
  );
}

export function ArrangeMenu({
  marginY,
  colors,
  onClose,
}: {
  marginY: number;
  colors: WinterColors;
  onClose: () => void;
}) {
  const wm = useWindowManager();
  const canToggleFullscreen = Boolean(wm.id && getWindowManager(wm.id)?.toggleFullscreen);
  return (
    <Surface
      id="winter-arrange"
      anchor="bottom"
      screen="all"
      marginX={0}
      marginY={marginY}
      width={236}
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
      <Column padding={8} gap={2} align="stretch">
        {(["columns", "rows", "tabbed"] as const).map((layout) => (
          <ArrangeRow
            key={layout}
            {...LAYOUTS[layout]}
            shortcut={wm.shortcuts?.[layout]}
            selected={!wm.fullscreen && wm.layout === layout}
            colors={colors}
            onClick={() => {
              wm.setLayout(layout);
              onClose();
            }}
          />
        ))}
        {canToggleFullscreen && (
          <ArrangeRow
            icon="arrow.up.left.and.arrow.down.right"
            label="Fill the screen"
            shortcut={wm.shortcuts?.fullscreen}
            selected={Boolean(wm.fullscreen)}
            colors={colors}
            onClick={() => {
              wm.toggleFullscreen();
              onClose();
            }}
          />
        )}
      </Column>
    </Surface>
  );
}
