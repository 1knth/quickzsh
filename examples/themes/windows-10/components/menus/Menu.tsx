import { Box, Column, Icon, Image, Row, Slider, Spacer, Stack, Text, type Child, type Color } from "quickzsh";

export const ROW_HEIGHT = 36;
const SLIDER_HEIGHT = 30;
export const DEFAULT_RADIUS = 12;

export interface MenuStyle {
  text: Color;
  mutedText: Color;
  accent: Color;
  onAccent: Color;
  warning: Color;
  card: Color;
  hover: Color;
  track: Color;
  radius?: number;
}

export interface MenuProps {
  style: MenuStyle;
  width: number;
  onClose: () => void;
  onBack?: () => void;
}

export function rowRadius({ radius = DEFAULT_RADIUS }: MenuStyle): number {
  return Math.max(0, radius - 4);
}

export function MenuPage({
  title,
  style,
  width,
  trailing,
  link,
  onBack,
  onClose,
  children,
}: MenuProps & { title: string; trailing?: Child; link?: { label: string; open: string[] }; children: Child }) {
  return (
    <Column width={width} gap={8} align="stretch">
      <Row height={30} align="center">
        <Row
          height={30}
          align="center"
          gap={8}
          paddingX={8}
          radius={rowRadius(style)}
          hover={onBack && { background: style.hover }}
          onClick={onBack}
        >
          {onBack && <Icon name="chevron.left" size={12} weight="semibold" color={style.mutedText} />}
          <Text size={15} weight="semibold" color={style.text}>
            {title}
          </Text>
        </Row>
        <Spacer />
        {trailing}
      </Row>
      {children}
      {link && (
        <Row height={28}>
          <Row
            height={28}
            align="center"
            paddingX={8}
            radius={rowRadius(style)}
            hover={{ background: style.hover }}
            onClick={() => {
              Bun.spawn(["open", ...link.open]);
              onClose();
            }}
          >
            <Text size={12} weight="medium" color={style.mutedText}>
              {link.label}
            </Text>
          </Row>
        </Row>
      )}
    </Column>
  );
}

export function MenuCard({ style, children }: { style: MenuStyle; children: Child }) {
  return (
    <Column padding={4} radius={style.radius ?? DEFAULT_RADIUS} align="stretch" background={style.card}>
      {children}
    </Column>
  );
}

export function CardTitle({ title, value, style }: { title: string; value?: string; style: MenuStyle }) {
  return (
    <Row height={30} align="center" justify="between" paddingX={8}>
      <Text size={12.5} weight="semibold" color={style.text}>
        {title}
      </Text>
      <Text size={12.5} weight="medium" color={style.mutedText} tabular>
        {value}
      </Text>
    </Row>
  );
}

export function MenuRow({
  icon,
  image,
  label,
  detail,
  checked = false,
  dimmed = false,
  selected = false,
  style,
  onClick,
}: {
  icon?: string;
  image?: string;
  label: string;
  detail?: string;
  checked?: boolean;
  dimmed?: boolean;
  selected?: boolean;
  style: MenuStyle;
  onClick?: () => void;
}) {
  return (
    <Row
      height={ROW_HEIGHT}
      align="center"
      gap={9}
      paddingX={8}
      radius={rowRadius(style)}
      background={selected ? style.accent : "clear"}
      hover={onClick && !selected ? { background: style.hover } : undefined}
      onClick={onClick}
    >
      {image && <Image src={image} width={24} height={24} opacity={dimmed ? 0.5 : 1} />}
      {icon && <Icon name={icon} width={20} size={13} weight="semibold" color={style.mutedText} />}
      <Text
        flex={1}
        size={12.5}
        weight="medium"
        color={selected ? style.onAccent : dimmed ? style.mutedText : style.text}
      >
        {label}
      </Text>
      {detail && (
        <Text size={12} weight="medium" color={style.mutedText} tabular>
          {detail}
        </Text>
      )}
      {checked && <Icon name="checkmark" size={12} weight="bold" color={style.text} />}
    </Row>
  );
}

export function MenuSwitch({ on, style, onClick }: { on: boolean; style: MenuStyle; onClick: () => void }) {
  return (
    <Row width={38} height={22} padding={2} radius={11} background={on ? style.accent : style.track} spring="snappy" onClick={onClick}>
      <Box width={on ? 16 : 0} height={18} spring="snappy" />
      <Box width={18} height={18} radius={9} background={on ? style.onAccent : style.mutedText} spring="snappy" />
    </Row>
  );
}

export function MenuSlider({
  icon,
  percent,
  dimmed = false,
  style,
  onChange,
  onIconClick,
}: {
  icon: string;
  percent: number;
  dimmed?: boolean;
  style: MenuStyle;
  onChange: (percent: number) => void;
  onIconClick?: () => void;
}) {
  const iconIsOnTrack = percent < 5;
  return (
    <Row height={SLIDER_HEIGHT + 6} paddingX={6} paddingBottom={6}>
      <Slider
        flex={1}
        height={SLIDER_HEIGHT}
        baseHeight={SLIDER_HEIGHT}
        hoverHeight={SLIDER_HEIGHT}
        radius={rowRadius(style)}
        showKnobOnHover={false}
        value={percent / 100}
        fillColor={dimmed ? style.mutedText : style.accent}
        trackColor={style.track}
        onChange={(fraction) => onChange(fraction * 100)}
        onCommit={(fraction) => onChange(fraction * 100)}
      />
      <Stack
        position="absolute"
        x={6}
        y={0}
        width={32}
        height={SLIDER_HEIGHT}
        press={onIconClick && { scale: 0.9 }}
        onClick={onIconClick}
      >
        <Icon name={icon} size={13} weight="semibold" color={iconIsOnTrack ? style.text : style.onAccent} />
      </Stack>
    </Row>
  );
}

export function Meter({ percent, color, width, style }: { percent: number; color: Color; width: number; style: MenuStyle }) {
  return (
    <Stack width={width} height={6} radius={3} clip background={style.track}>
      <Box position="absolute" x={0} y={0} width={(width * Math.min(100, percent)) / 100} height={6} background={color} spring="gentle" />
    </Stack>
  );
}
