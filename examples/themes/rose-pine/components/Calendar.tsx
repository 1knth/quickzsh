import { Column, Row, Stack, Text } from "quickzsh";
import { colors } from "..";

const DAY_WIDTH = 37;
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

export function Calendar({ now }: { now: Date }) {
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const blankDays = new Date(now.getFullYear(), now.getMonth(), 1).getDay();
  const weeks = Array.from({ length: Math.ceil((blankDays + daysInMonth) / 7) }, (_, week) =>
    WEEKDAYS.map((_, weekday) => week * 7 + weekday - blankDays + 1),
  );
  return (
    <Column gap={3} align="stretch">
      <Row justify="between">
        {WEEKDAYS.map((weekday) => (
          <Stack key={weekday} width={DAY_WIDTH} height={18}>
            <Text size={11.5} weight="medium" color={colors.mutedText}>
              {weekday}
            </Text>
          </Stack>
        ))}
      </Row>
      {weeks.map((days) => (
        <Row key={days[0]} justify="between">
          {days.map((day) => {
            const today = day === now.getDate();
            return (
              <Stack key={day} width={DAY_WIDTH} height={28} radius={9} background={today ? colors.rose : "clear"}>
                <Text size={13} weight={today ? "bold" : "medium"} color={today ? colors.base : colors.text} tabular>
                  {day >= 1 && day <= daysInMonth ? day : ""}
                </Text>
              </Stack>
            );
          })}
        </Row>
      ))}
    </Column>
  );
}
