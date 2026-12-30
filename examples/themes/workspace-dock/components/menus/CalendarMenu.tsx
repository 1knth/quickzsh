import { Icon, Row, Stack, Text, useClock, useState } from "quickzsh";
import { MenuCard, MenuPage, rowRadius, type MenuProps } from "./Menu";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const CALENDAR_WEEKS = 6;

export function CalendarMenu(props: MenuProps) {
  const { style, width } = props;
  const { now } = useClock(60_000);
  const [monthsAway, setMonthsAway] = useState(0);
  const month = new Date(now.getFullYear(), now.getMonth() + monthsAway, 1);
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const dayWidth = Math.floor((width - 8) / 7);
  const arrow = (icon: string, step: number) => (
    <Stack
      width={30}
      height={30}
      radius={rowRadius(style)}
      hover={{ background: style.hover }}
      press={{ scale: 0.9 }}
      onClick={() => setMonthsAway((away) => away + step)}
    >
      <Icon name={icon} size={12} weight="semibold" color={style.mutedText} />
    </Stack>
  );
  return (
    <MenuPage
      {...props}
      title={month.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
      trailing={
        <Row align="center">
          {monthsAway !== 0 && (
            <Row
              height={30}
              align="center"
              paddingX={8}
              radius={rowRadius(style)}
              hover={{ background: style.hover }}
              onClick={() => setMonthsAway(0)}
            >
              <Text size={12} weight="semibold" color={style.text}>
                Today
              </Text>
            </Row>
          )}
          {arrow("chevron.left", -1)}
          {arrow("chevron.right", 1)}
        </Row>
      }
      link={{ label: "Open Calendar", open: ["-a", "Calendar"] }}
    >
      <MenuCard style={style}>
        <Row>
          {WEEKDAYS.map((weekday) => (
            <Stack key={weekday} width={dayWidth} height={24}>
              <Text size={11.5} weight="medium" color={style.mutedText}>
                {weekday}
              </Text>
            </Stack>
          ))}
        </Row>
        {Array.from({ length: CALENDAR_WEEKS }, (_, week) => (
          <Row key={week}>
            {WEEKDAYS.map((weekday, column) => {
              const day = week * 7 + column - month.getDay() + 1;
              const isToday = monthsAway === 0 && day === now.getDate();
              return (
                <Stack key={weekday} width={dayWidth} height={30}>
                  <Stack width={30} height={28} radius={rowRadius(style)} background={isToday ? style.accent : "clear"}>
                    <Text
                      size={13}
                      weight={isToday ? "bold" : "medium"}
                      color={isToday ? style.onAccent : style.text}
                      tabular
                    >
                      {day >= 1 && day <= daysInMonth ? day : ""}
                    </Text>
                  </Stack>
                </Stack>
              );
            })}
          </Row>
        ))}
      </MenuCard>
    </MenuPage>
  );
}
