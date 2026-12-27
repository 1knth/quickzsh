import { Box, Column, Icon, Path, Row, Slider, Text, type Child } from "quickzsh";
import type { WinterColors } from "..";

export const PANEL_WIDTH = 352;
const CONTENT_WIDTH = PANEL_WIDTH - 24;
export const TILE_WIDTH = (CONTENT_WIDTH - 8) / 2;
const SLIDER_HEIGHT = 30;

export function Card({ colors, width = CONTENT_WIDTH, children }: { colors: WinterColors; width?: number; children: Child }) {
  return (
    <Column
      width={width}
      padding={4}
      radius={13}
      align="stretch"
      background={colors.card}
      borderColor={colors.lines}
      borderWidth={0.5}
    >
      {children}
    </Column>
  );
}

export function Line({ colors }: { colors: WinterColors }) {
  return (
    <Row height={1} paddingX={8}>
      <Box flex={1} height={1} background={colors.lines} />
    </Row>
  );
}

function BluetoothLogo({ color }: { color: string }) {
  return (
    <Path
      d="M2.5 6.5 13 15.5 8 20V2l5 4.5L2.5 15.5"
      viewBox={[0, 0, 16, 22]}
      width={11}
      height={15}
      stroke={color}
      strokeWidth={2.2}
      lineCap="round"
      lineJoin="round"
    />
  );
}

export function IconBadge({
  icon,
  on,
  colors,
  onClick,
}: {
  icon: string;
  on: boolean;
  colors: WinterColors;
  onClick?: () => void;
}) {
  const color = on ? colors.onAccent : colors.text;
  return (
    <Row
      width={30}
      height={30}
      radius={15}
      align="center"
      justify="center"
      background={on ? colors.accent : colors.selected}
      spring="snappy"
      press={onClick && { scale: 0.92 }}
      onClick={onClick}
    >
      {icon === "bluetooth" ? <BluetoothLogo color={color} /> : <Icon name={icon} size={13} weight="semibold" color={color} />}
    </Row>
  );
}

export function Toggle({
  icon,
  label,
  on,
  colors,
  onClick,
}: {
  icon: string;
  label: string;
  on: boolean;
  colors: WinterColors;
  onClick: () => void;
}) {
  return (
    <Column flex={1} align="center" gap={5} paddingY={8} radius={9} hover={{ background: colors.hover }} onClick={onClick}>
      <IconBadge icon={icon} on={on} colors={colors} />
      <Text size={11} weight="medium" color={on ? colors.text : colors.mutedText}>
        {label}
      </Text>
    </Column>
  );
}

export function LevelSlider({
  icon,
  percent,
  dimmed = false,
  colors,
  onChange,
  onIconClick,
}: {
  icon: string;
  percent: number;
  dimmed?: boolean;
  colors: WinterColors;
  onChange: (percent: number) => void;
  onIconClick?: () => void;
}) {
  const iconIsOnTrack = percent < 5;
  return (
    <Row height={SLIDER_HEIGHT} paddingX={6}>
      <Slider
        flex={1}
        height={SLIDER_HEIGHT}
        baseHeight={SLIDER_HEIGHT}
        hoverHeight={SLIDER_HEIGHT}
        showKnobOnHover={false}
        value={percent / 100}
        fillColor={dimmed ? colors.mutedText : colors.accent}
        trackColor={colors.track}
        onChange={(fraction) => onChange(fraction * 100)}
        onCommit={(fraction) => onChange(fraction * 100)}
      />
      <Row
        position="absolute"
        x={6}
        y={0}
        width={32}
        height={SLIDER_HEIGHT}
        align="center"
        justify="center"
        press={onIconClick && { scale: 0.9 }}
        onClick={onIconClick}
      >
        <Icon name={icon} size={13} weight="semibold" color={iconIsOnTrack ? colors.mutedText : colors.onAccent} />
      </Row>
    </Row>
  );
}

export function CardTitle({ title, value, colors }: { title: string; value: string; colors: WinterColors }) {
  return (
    <Row height={30} align="center" justify="between" paddingX={8}>
      <Text size={12.5} weight="semibold" color={colors.text}>
        {title}
      </Text>
      <Text size={12.5} weight="medium" color={colors.mutedText} tabular>
        {value}
      </Text>
    </Row>
  );
}

export function ListRow({
  icon,
  label,
  trailing = "chevron.right",
  colors,
  onClick,
}: {
  icon: string;
  label: string;
  trailing?: "chevron.right" | "checkmark" | "none";
  colors: WinterColors;
  onClick: () => void;
}) {
  return (
    <Row height={36} align="center" gap={9} paddingX={8} radius={9} hover={{ background: colors.hover }} onClick={onClick}>
      <Icon name={icon} width={19} size={13} weight="semibold" color={colors.mutedText} />
      <Text flex={1} size={12.5} weight="semibold" color={colors.text}>
        {label}
      </Text>
      {trailing !== "none" && (
        <Icon
          name={trailing}
          size={trailing === "checkmark" ? 12 : 9}
          weight="bold"
          color={trailing === "checkmark" ? colors.text : colors.mutedText}
        />
      )}
    </Row>
  );
}

export function InfoCard({ rows, colors }: { rows: [string, string][]; colors: WinterColors }) {
  return (
    <Card colors={colors}>
      {rows.map(([label, value]) => (
        <CardTitle key={label} title={label} value={value} colors={colors} />
      ))}
    </Card>
  );
}

export function DetailPage({
  title,
  settingsLabel,
  colors,
  onBack,
  onSettings,
  children,
}: {
  title: string;
  settingsLabel: string;
  colors: WinterColors;
  onBack: () => void;
  onSettings: () => void;
  children: Child;
}) {
  return (
    <Column gap={8} align="stretch">
      <Row height={30}>
        <Row height={30} align="center" gap={8} paddingX={9} radius={9} hover={{ background: colors.hover }} onClick={onBack}>
          <Icon name="chevron.left" size={12} weight="semibold" color={colors.mutedText} />
          <Text size={14} weight="semibold" color={colors.text}>
            {title}
          </Text>
        </Row>
      </Row>
      {children}
      <Row height={30}>
        <Row height={30} align="center" paddingX={9} radius={9} hover={{ background: colors.hover }} onClick={onSettings}>
          <Text size={12} weight="medium" color={colors.mutedText}>
            {settingsLabel}
          </Text>
        </Row>
      </Row>
    </Column>
  );
}
