import { Box, Column, Icon, Image, Row, Stack, Text, type Workspace, type WorkspaceWindow } from "quickzsh";
import type { DockColors } from "..";

export const CARD_WIDTH = 92;
export const CARD_HEIGHT = 54;
const MAX_ICONS = 3;

function CardIcons({
  windows,
  focused,
  appPaths,
  colors,
  onFocusWindow,
}: {
  windows?: WorkspaceWindow[];
  focused: boolean;
  appPaths: Map<number, string>;
  colors: DockColors;
  onFocusWindow: (id: number) => void;
}) {
  if (windows === undefined) {
    return <Icon name="rectangle.on.rectangle" size={16} color={focused ? colors.text : colors.mutedText} />;
  }
  if (windows.length === 0) {
    return <Icon name="rectangle.dashed" size={16} color={colors.mutedText} />;
  }
  return (
    <>
      {windows.slice(0, MAX_ICONS).map(({ id, pid, focused: windowFocused }) => {
        const path = appPaths.get(pid);
        return (
          <Stack
            key={id}
            width={24}
            height={24}
            opacity={focused && !windowFocused ? 0.6 : 1}
            hover={{ opacity: 1 }}
            onClick={() => onFocusWindow(id)}
          >
            {path ? <Image src={path} width={24} height={24} /> : <Icon name="macwindow" size={16} color={colors.text} />}
          </Stack>
        );
      })}
      {windows.length > MAX_ICONS && (
        <Text size={10.5} weight="semibold" color={colors.text}>
          {`+${windows.length - MAX_ICONS}`}
        </Text>
      )}
    </>
  );
}

export function WorkspaceCard({
  workspace,
  appPaths,
  colors,
  onFocus,
  onFocusWindow,
}: {
  workspace: Workspace;
  appPaths: Map<number, string>;
  colors: DockColors;
  onFocus: () => void;
  onFocusWindow: (id: number) => void;
}) {
  const { label, name, focused, urgent, agent, windows } = workspace;
  const prefix = agent ? "@" : label;
  const customName = name.startsWith(`${label}:`) ? name.slice(label.length + 1) : undefined;
  const detail = agent ? label.slice(1) : customName ?? (windows === undefined ? undefined : windows[0]?.app ?? "Empty");
  const captionColor = urgent ? colors.warning : focused || agent ? colors.text : colors.mutedText;

  return (
    <Column
      width={CARD_WIDTH}
      height={CARD_HEIGHT}
      align="center"
      justify="center"
      gap={5}
      radius={10}
      background={focused ? colors.accent : agent ? colors.card : "clear"}
      hover={{ background: focused ? colors.accent : colors.hover }}
      spring="snappy"
      onClick={onFocus}
    >
      <Row height={24} align="center" gap={2}>
        <CardIcons
          windows={windows}
          focused={focused}
          appPaths={appPaths}
          colors={colors}
          onFocusWindow={onFocusWindow}
        />
        {agent && windows && windows.length > 0 && (
          <Box
            position="absolute"
            x={17}
            y={-2}
            width={9}
            height={9}
            radius={4.5}
            background={colors.agent}
            borderColor={colors.bar}
            borderWidth={1}
          />
        )}
      </Row>
      <Row align="center" gap={agent ? -3 : 4}>
        <Text size={11.5} weight="medium" color={captionColor} opacity={detail ? 0.5 : 1} tabular>
          {prefix}
        </Text>
        {detail && (
          <Text size={11.5} weight="medium" color={captionColor} maxWidth={CARD_WIDTH - 14 - prefix.length * 7}>
            {detail}
          </Text>
        )}
      </Row>
    </Column>
  );
}
