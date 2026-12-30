import { Column, Surface, type Child } from "quickzsh";
import { colors } from "..";
import { MARGIN_X } from "./Bar";

const WIDTH = 348;
const PADDING = 14;
export const CONTENT_WIDTH = WIDTH - PADDING * 2;

export interface PanelProps {
  name: string;
  y: number;
  onClose: () => void;
}

export function Panel({
  name,
  y,
  side = "right",
  onClose,
  children,
}: PanelProps & { side?: "left" | "right"; children: Child }) {
  return (
    <Surface
      id={`rose-pine-${name}`}
      anchor={side === "left" ? "top-left" : "top-right"}
      marginX={MARGIN_X}
      y={y}
      width={WIDTH}
      radius={26}
      glass="hud"
      borderColor={colors.edge}
      borderWidth={1}
      rememberPosition={false}
      enter="slide-down"
      exit="fade"
      onClickOutside={onClose}
    >
      <Column width={WIDTH} padding={PADDING} gap={10} background={colors.glass}>
        {children}
      </Column>
    </Surface>
  );
}
