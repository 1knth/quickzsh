/** @jsxImportSource quickzsh */
import { getThemeNumber, getThemeVar, isSurfaceCssKey, resolveCssForNode } from "../css";
import type { Child, VNode } from "../jsx-runtime";
import {
  Box,
  Circle,
  Column,
  Icon,
  Row,
  Stack,
  Surface,
  Text,
  type BoxProps,
  type SurfaceProps,
  type VisualPatchInput,
} from "../primitives";
import type { AnimateMode, BlurMaterial, Color, FontWeight, TextAlign } from "../protocol";
import { getCurrentAncestors, getCurrentWidgetId } from "../reconciler";

export interface KitSurfaceProps extends SurfaceProps {
  color?: Color;
  font?: string;
  size?: number;
  weight?: FontWeight;
  letterSpacing?: number;
  textAlign?: TextAlign;
  hover?: VisualPatchInput;
  press?: VisualPatchInput;
  animate?: AnimateMode;
  animateDuration?: number;
  delay?: number;
  onClick?: () => void;
  onRightClick?: () => void;
  onScroll?: (deltaY: number) => void;
  onHoverStart?: () => void;
  onHoverEnd?: () => void;
}

export interface PillProps extends KitSurfaceProps {}

export interface CardProps extends KitSurfaceProps {
  title?: string;
  subtitle?: string;
  icon?: string;
  accent?: Color;
}

function pickDefined<T>(...values: (T | undefined)[]): T | undefined {
  for (const v of values) {
    if (v !== undefined) return v;
  }
  return undefined;
}

function resolveKitSurface(role: "pill" | "card", props: KitSurfaceProps) {
  const {
    id,
    glass,
    blur,
    shadow,
    radius,
    r,
    draggable,
    padding,
    p,
    paddingX,
    px,
    paddingY,
    py,
    paddingTop,
    paddingRight,
    paddingBottom,
    paddingLeft,
    gap,
    align,
    justify,
    borderColor,
    borderWidth,
    gradient,
    gradientDirection,
    opacity,
    hover,
    press,
    animate,
    animateDuration,
    delay,
    className,
    class: cls,
    color,
    font,
    size,
    weight,
    letterSpacing,
    textAlign,
    onClick,
    onRightClick,
    onScroll,
    onHoverStart,
    onHoverEnd,
    children,
    ...surfaceRest
  } = props;

  const mergedClass = [role, cls, className].filter(Boolean).join(" ");
  const effectiveId = id ?? getCurrentWidgetId();
  const css = resolveCssForNode(["surface", role], effectiveId, mergedClass, getCurrentAncestors());

  const explicitBlur =
    blur !== undefined
      ? blur
      : glass === false
        ? ""
        : glass === true
          ? "hud"
          : typeof glass === "string"
            ? glass
            : undefined;
  const resolvedBlur = pickDefined<string>(explicitBlur, css.blur, getThemeVar("--glass", "hud"));
  const resolvedShadow = pickDefined<boolean>(shadow, css.shadow, resolvedBlur !== "");
  const resolvedRadius = pickDefined<number>(radius, r, css.radius, getThemeNumber("--radius", 16));
  const resolvedBorderColor = pickDefined<string>(borderColor, css.borderColor, getThemeVar("--border", "#ffffff1c"));
  const resolvedBorderWidth = pickDefined<number>(borderWidth, css.borderWidth, 0.75);
  const resolvedDraggable = pickDefined<boolean>(draggable, css.draggable);

  const cssSurfaceExtras: Record<string, any> = {};
  for (const k in css) {
    const v = css[k];
    if (isSurfaceCssKey(k) && v !== undefined) cssSurfaceExtras[k] = v;
  }

  const defaultPadX = role === "pill" ? getThemeNumber("--pill-px", 12) : getThemeNumber("--card-pad", 14);
  const defaultPadY = role === "pill" ? getThemeNumber("--pill-py", 7) : getThemeNumber("--card-pad", 14);
  const explicitAll = padding ?? p;
  const explicitX = paddingX ?? px;
  const explicitY = paddingY ?? py;
  const hasAnyExplicitSide =
    paddingTop !== undefined || paddingRight !== undefined || paddingBottom !== undefined || paddingLeft !== undefined;
  const hasAnyCssPad =
    css.padding !== undefined ||
    css.paddingX !== undefined ||
    css.paddingY !== undefined ||
    css.paddingTop !== undefined ||
    css.paddingRight !== undefined ||
    css.paddingBottom !== undefined ||
    css.paddingLeft !== undefined;

  let padProps: Record<string, number | undefined>;
  if (explicitAll !== undefined) {
    padProps = { padding: explicitAll, paddingX: explicitX, paddingY: explicitY, paddingTop, paddingRight, paddingBottom, paddingLeft };
  } else if (explicitX !== undefined || explicitY !== undefined || hasAnyExplicitSide) {
    padProps = {
      paddingX: pickDefined(explicitX, css.paddingX, css.padding, defaultPadX),
      paddingY: pickDefined(explicitY, css.paddingY, css.padding, defaultPadY),
      paddingTop,
      paddingRight,
      paddingBottom,
      paddingLeft,
    };
  } else if (hasAnyCssPad) {
    padProps = {
      padding: css.padding,
      paddingX: css.paddingX,
      paddingY: css.paddingY,
      paddingTop: css.paddingTop,
      paddingRight: css.paddingRight,
      paddingBottom: css.paddingBottom,
      paddingLeft: css.paddingLeft,
    };
  } else if (role === "card") {
    padProps = { padding: defaultPadX };
  } else {
    padProps = { paddingX: defaultPadX, paddingY: defaultPadY };
  }

  const surfaceProps: Record<string, any> = {
    ...cssSurfaceExtras,
    ...surfaceRest,
    id,
    className: mergedClass,
    blur: resolvedBlur as BlurMaterial,
    shadow: resolvedShadow,
    radius: resolvedRadius,
    draggable: resolvedDraggable,
    borderColor: resolvedBorderColor,
    borderWidth: resolvedBorderWidth,
    __kitOwnedContainer: true,
  };

  const containerProps: BoxProps = {
    align: pickDefined(align, css.align, role === "pill" ? "center" : undefined),
    justify: pickDefined(justify, css.justify),
    gap: pickDefined(gap, css.gap, getThemeNumber("--gap", 8)),
    ...padProps,
    gradient: pickDefined(gradient, css.gradient),
    gradientDirection: pickDefined(gradientDirection, css.gradientDirection),
    opacity: pickDefined(opacity, css.opacity),
    hover: pickDefined(hover, css.hover),
    press: pickDefined(press, css.press),
    animate: pickDefined(animate, css.animate),
    animateDuration: pickDefined(animateDuration, css.animateDuration),
    delay: pickDefined(delay, css.delay),
    color: pickDefined(color, css.color),
    font: pickDefined(font, css.font),
    size: pickDefined(size, css.size),
    weight: pickDefined(weight, css.weight),
    letterSpacing: pickDefined(letterSpacing, css.letterSpacing),
    textAlign: pickDefined(textAlign, css.textAlign),
    onClick,
    onRightClick,
    onScroll,
    onHoverStart,
    onHoverEnd,
  };

  return { surfaceProps, containerProps, children };
}

export function Pill(props: PillProps): VNode {
  const { surfaceProps, containerProps, children } = resolveKitSurface("pill", props);
  return (
    <Surface {...surfaceProps}>
      <Row {...containerProps}>{children}</Row>
    </Surface>
  );
}

export function Card({ title, subtitle, icon, accent, ...rest }: CardProps): VNode {
  const { surfaceProps, containerProps, children } = resolveKitSurface("card", rest);
  const resolvedAccent = accent ?? getThemeVar("--accent", "#34d399");
  return (
    <Surface {...surfaceProps}>
      <Column {...containerProps}>
        {(title || icon || subtitle) && (
          <Row align="center" gap={6}>
            {icon && <Icon name={icon} size={13} color={resolvedAccent} />}
            {title && (
              <Text className="card-title" size={13} weight="semibold" color="primary">
                {title}
              </Text>
            )}
            {subtitle && (
              <Text className="card-subtitle" size={11} color="dim">
                {subtitle}
              </Text>
            )}
          </Row>
        )}
        {children}
      </Column>
    </Surface>
  );
}

export interface RingProps extends Omit<BoxProps, "children"> {
  value: number;
  size?: number;
  stroke?: Color;
  color?: Color;
  trackColor?: Color;
  strokeWidth?: number;
  label?: string;
  labelSize?: number;
}

export function Ring({
  value,
  size = 36,
  stroke,
  color,
  trackColor = "#ffffff22",
  strokeWidth = 3.5,
  label,
  labelSize,
  spring = "snappy",
  ...rest
}: RingProps): VNode {
  const progress = Math.max(0, Math.min(1, value));
  const ringColor = stroke ?? color ?? getThemeVar("--accent", "#34d399");
  if (!label) {
    return (
      <Circle
        size={size}
        stroke={ringColor}
        trackColor={trackColor}
        strokeWidth={strokeWidth}
        progress={progress}
        spring={spring}
        {...rest}
      />
    );
  }
  return (
    <Stack width={size} height={size} {...rest}>
      <Circle
        size={size}
        stroke={ringColor}
        trackColor={trackColor}
        strokeWidth={strokeWidth}
        progress={progress}
        spring={spring}
      />
      <Text size={labelSize ?? Math.max(9, Math.round(size * 0.28))} weight="bold" tabular>
        {label}
      </Text>
    </Stack>
  );
}

export interface BarProps extends Omit<BoxProps, "children"> {
  value: number;
  width?: number;
  height?: number;
  color?: Color;
  trackColor?: Color;
}

export function Bar({
  value,
  width,
  w,
  height,
  h,
  color,
  trackColor,
  bg,
  background,
  radius,
  r,
  spring = "snappy",
  ...rest
}: BarProps): VNode {
  const resolvedW = width ?? w ?? 140;
  const resolvedH = height ?? h ?? 6;
  const clamped = Math.max(0, Math.min(1, value));
  const fillWidth = clamped > 0 ? Math.max(resolvedH, Math.round(resolvedW * clamped)) : 0;
  const resolvedColor = color ?? getThemeVar("--accent", "#34d399");
  const resolvedTrack = trackColor ?? background ?? bg ?? "#ffffff22";
  const resolvedRadius = radius ?? r ?? resolvedH / 2;
  return (
    <Box width={resolvedW} height={resolvedH} background={resolvedTrack} radius={resolvedRadius} clip {...rest}>
      <Box width={fillWidth} height={resolvedH} background={resolvedColor} radius={resolvedRadius} spring={spring} />
    </Box>
  );
}

export interface BadgeProps extends Omit<BoxProps, "children"> {
  icon?: string;
  color?: Color;
  children?: Child;
}

export function Badge({
  icon,
  color,
  bg,
  background,
  radius,
  r,
  gap,
  align,
  padding,
  p,
  paddingX,
  px,
  paddingY,
  py,
  className,
  class: cls,
  children,
  ...rest
}: BadgeProps): VNode {
  const mergedClass = ["badge", cls, className].filter(Boolean).join(" ");
  const css = resolveCssForNode(["row", "badge"], rest.id, mergedClass, getCurrentAncestors());
  const resolvedColor = pickDefined(color, css.color, getThemeVar("--accent", "#34d399"));
  const explicitAll = padding ?? p;
  const padProps =
    explicitAll !== undefined
      ? { padding: explicitAll, paddingX: paddingX ?? px, paddingY: paddingY ?? py }
      : {
          paddingX: pickDefined(paddingX, px, css.paddingX, css.padding, 8),
          paddingY: pickDefined(paddingY, py, css.paddingY, css.padding, 3),
        };
  return (
    <Row
      className={mergedClass}
      align={pickDefined(align, css.align, "center")}
      gap={pickDefined(gap, css.gap, 4)}
      {...padProps}
      background={pickDefined(background, bg, css.background, "#ffffff14")}
      radius={pickDefined(radius, r, css.radius, 999)}
      color={resolvedColor}
      {...rest}
    >
      {icon && <Icon name={icon} size={11} color={resolvedColor} />}
      {children}
    </Row>
  );
}
