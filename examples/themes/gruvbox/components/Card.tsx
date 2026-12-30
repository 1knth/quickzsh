import { Column, Surface, type Anchor, type Child } from "quickzsh";
import { colors } from "..";
import { BAR_WIDTH, MARGIN } from "./Bar";

const WIDTH = 330;
const PADDING = 14;
export const CONTENT_WIDTH = WIDTH - PADDING * 2;

export function Card({
  name,
  anchor = "bottom-left",
  onClose,
  children,
}: {
  name: string;
  anchor?: Anchor;
  onClose: () => void;
  children: Child;
}) {
  return (
    <Surface
      id={`gruvbox-${name}`}
      anchor={anchor}
      marginX={MARGIN + BAR_WIDTH + 14}
      marginY={MARGIN}
      width={WIDTH}
      radius={22}
      background={colors.background}
      shadow
      rememberPosition={false}
      enter="slide-right"
      exit="fade"
      onClickOutside={onClose}
    >
      <Column width={WIDTH} padding={PADDING} gap={PADDING}>
        {children}
      </Column>
    </Surface>
  );
}
