import { Box, Column, Row, Stack, Surface, Text, useClock } from "quickzsh";
import type { WinterColors } from "..";
import { longDate, shortTime, weekOf } from "../system";

const DAY_WIDTH = 32;
const PADDING = 18;

export function LakeClock({ colors }: { colors: WinterColors }) {
  const { now } = useClock(60_000);

  return (
    <Surface
      id="winter-clock"
      anchor="bottom-left"
      marginX={26}
      marginY={68}
      width={DAY_WIDTH * 7 + PADDING * 2}
      radius={19}
      level="desktop"
      background={colors.clock}
      blur="hud"
      appearance="dark"
      borderColor={colors.lines}
      borderWidth={0.75}
    >
      <Column padding={PADDING} paddingBottom={14} gap={12} align="stretch">
        <Column gap={2} paddingX={6}>
          <Text size={52} weight="light" color={colors.text} tabular>
            {shortTime(now)}
          </Text>
          <Text size={13} weight="medium" color={colors.accent}>
            {longDate(now)}
          </Text>
        </Column>
        <Box height={1} background={colors.lines} />
        <Row>
          {weekOf(now).map((day) => {
            const isToday = day.getDate() === now.getDate();
            return (
              <Column key={day.getDay()} width={DAY_WIDTH} align="center" gap={4}>
                <Text size={10.5} weight="medium" color={colors.mutedText}>
                  {day.toLocaleDateString("en-US", { weekday: "narrow" })}
                </Text>
                <Stack width={26} height={26} radius={13} background={isToday ? colors.accent : "clear"}>
                  <Text size={12} weight={isToday ? "bold" : "medium"} color={isToday ? colors.onAccent : colors.text} tabular>
                    {day.getDate()}
                  </Text>
                </Stack>
              </Column>
            );
          })}
        </Row>
      </Column>
    </Surface>
  );
}
