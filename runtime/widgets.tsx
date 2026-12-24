/** @jsxImportSource quickzsh */
import { Card, Pill } from "./components/Kit";
import { jsx, type ComponentFn, type VNode } from "./jsx-runtime";
import { Text } from "./primitives";

export interface LoadedWidget {
  name: string;
  Component?: ComponentFn<Record<string, never>>;
  problem?: string;
}

let loadedWidgets: LoadedWidget[] = [];

export function setWidgets(widgets: LoadedWidget[]) {
  loadedWidgets = widgets;
}

export function WidgetProblem({ name, message }: { name: string; message: string }): VNode {
  return (
    <Card
      id={`${name}-problem`}
      at="bottom-right"
      marginY={48}
      level="overlay"
      gap={4}
      icon="exclamationmark.triangle.fill"
      title={name}
      accent="#f87171"
    >
      <Text size={12} maxWidth={320} maxLines={4}>
        {message}
      </Text>
    </Card>
  );
}

export function Widgets(): VNode {
  return (
    <>
      {loadedWidgets.map(({ name, Component }) =>
        Component && jsx("widget-scope", { name, frame: Pill, problem: WidgetProblem, children: jsx(Component, {}) }, name),
      )}
      {loadedWidgets.map(({ name, problem }) => problem && <WidgetProblem key={name} name={name} message={problem} />)}
    </>
  );
}
