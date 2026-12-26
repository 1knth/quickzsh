import { Column, Icon, Image, Row, Stack, Text, type Workspace, type WorkspaceWindow } from "quickzsh";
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
  const { label, name, focused, urgent, windows } = workspace;
  const detail = name.split(":")[1] ?? (windows === undefined ? undefined : windows[0]?.app ?? "Empty");
  const caption = detail ? `${label} ${detail}` : label;

  return (
    <Column
      width={CARD_WIDTH}
      height={CARD_HEIGHT}
      align="center"
      justify="center"
      gap={5}
      radius={10}
      background={focused ? colors.accent : "clear"}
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
      </Row>
      <Text
        size={11.5}
        weight="medium"
        color={urgent ? colors.warning : focused ? colors.text : colors.mutedText}
        maxWidth={CARD_WIDTH - 10}
      >
        {caption}
      </Text>
    </Column>
  );
}
