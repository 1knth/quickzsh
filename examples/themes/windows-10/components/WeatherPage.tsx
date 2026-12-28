import { Column, Icon, Row, Spacer, Text } from "quickzsh";
import { colors, weather } from "..";
import { useWeather } from "../weather";

export function WeatherPage({ width, onBack }: { width: number; onBack: () => void }) {
  const { temperature, symbol, days } = useWeather(weather);
  return (
    <Column width={width} gap={12} align="stretch">
      <Row height={30}>
        <Row height={30} align="center" gap={8} paddingX={8} hover={{ background: colors.hover }} onClick={onBack}>
          <Icon name="chevron.left" size={12} weight="semibold" color={colors.mutedText} />
          <Text size={15} weight="semibold" color={colors.text}>
            {weather.location}
          </Text>
        </Row>
      </Row>
      <Row height={120} align="center" paddingX={22} background={colors.weather}>
        <Text size={64} weight="bold" color={colors.text} tabular>
          {temperature}
        </Text>
        <Spacer />
        <Icon name={symbol} size={56} color={colors.text} />
      </Row>
      <Column align="stretch" background={colors.search} paddingY={6}>
        {days.map(({ name, symbol: daySymbol, high, low }) => (
          <Row key={name} height={38} align="center" gap={14} paddingX={14}>
            <Icon name={daySymbol} width={24} size={16} color={colors.text} />
            <Text flex={1} size={13.5} weight="medium" color={colors.text}>
              {name}
            </Text>
            <Text size={13.5} weight="semibold" color={colors.text} tabular>
              {high}
            </Text>
            <Text width={34} size={13.5} weight="medium" color={colors.mutedText} textAlign="right" tabular>
              {low}
            </Text>
          </Row>
        ))}
      </Column>
    </Column>
  );
}
