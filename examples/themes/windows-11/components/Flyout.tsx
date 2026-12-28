import { Column, Surface, type Anchor, type Child } from "quickzsh";
import { colors } from "..";
import { TASKBAR_HEIGHT } from "./Taskbar";

const MARGIN = 12;
const PADDING = 16;
export const FLYOUT_WIDTH = 356;
export const CONTENT_WIDTH = FLYOUT_WIDTH - PADDING * 2;

export function Flyout({
  name,
  anchor = "bottom-right",
  x,
  padding = PADDING,
  onClose,
  children,
}: {
  name: string;
  anchor?: Anchor;
  x?: number;
  padding?: number;
  onClose: () => void;
  children: Child;
}) {
  return (
    <Surface
      id={`windows-11-${name}`}
      anchor={anchor}
      screen="primary"
      x={x}
      marginX={MARGIN}
      marginY={TASKBAR_HEIGHT + MARGIN}
      width={FLYOUT_WIDTH}
      radius={12}
      glass="popover"
      appearance="light"
      borderColor={colors.edge}
      borderWidth={1}
      rememberPosition={false}
      enter="slide-up"
      exit="fade"
      onClickOutside={onClose}
    >
      <Column width={FLYOUT_WIDTH} padding={padding} gap={12} background={colors.frost} align="stretch">
        {children}
      </Column>
    </Surface>
  );
}
