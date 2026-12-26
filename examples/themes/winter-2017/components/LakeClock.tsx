import { Column, Surface, Text, useClock } from "quickzsh";
import type { WinterColors } from "..";
import { longDate, shortTime } from "../system";

export function LakeClock({ colors }: { colors: WinterColors }) {
  const { now } = useClock();

  return (
    <Surface
      id="winter-clock"
      anchor="bottom-left"
      marginX={26}
      marginY={68}
      width={210}
      height={78}
      radius={16}
      level="desktop"
      background={colors.clock}
    >
      <Column padding={14} gap={3} justify="center">
        <Text size={32} weight="light" color={colors.text} tabular>
          {shortTime(now)}
        </Text>
        <Text size={11} color={colors.accent}>
          {longDate(now)}
        </Text>
      </Column>
    </Surface>
  );
}
