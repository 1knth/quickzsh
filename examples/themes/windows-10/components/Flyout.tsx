import { Column, Surface, type Child } from "quickzsh";
import { colors } from "..";
import { TASKBAR_HEIGHT } from "./Taskbar";

export const FLYOUT_WIDTH = 336;
const PADDING = 14;
export const CONTENT_WIDTH = FLYOUT_WIDTH - PADDING * 2;

export function Flyout({
  name,
  x,
  onClose,
  children,
}: {
  name: string;
  x?: number;
  onClose: () => void;
  children: Child;
}) {
  return (
    <Surface
      id={`windows-10-${name}`}
      anchor={x === undefined ? "bottom-right" : "bottom-left"}
      screen="primary"
      x={x}
      marginX={0}
      marginY={TASKBAR_HEIGHT}
      width={FLYOUT_WIDTH}
      radius={0}
      background={colors.bar}
      shadow
      rememberPosition={false}
      enter="slide-up"
      exit="fade"
      onClickOutside={onClose}
    >
      <Column width={FLYOUT_WIDTH} padding={PADDING}>
        {children}
      </Column>
    </Surface>
  );
}
