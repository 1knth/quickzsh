export type Child = VNode | string | number | boolean | null | undefined | Child[];

export type ComponentFn<P = any> = (props: P) => VNode | null;

export interface VNode<P = Record<string, any>> {
  type: string | symbol | ComponentFn<any>;
  props: P & { children?: Child };
  key?: string | number;
}

export const Fragment = Symbol.for("quickzsh.fragment");

export function jsx(
  type: VNode["type"],
  props: Record<string, any> | null,
  key?: string | number
): VNode {
  return {
    type,
    props: props ?? {},
    key: key ?? props?.key ?? undefined,
  };
}

export const jsxs = jsx;
export const jsxDEV = jsx;

export namespace JSX {
  export type Element = VNode;
  export interface ElementChildrenAttribute {
    children: {};
  }
  export interface IntrinsicAttributes {
    key?: string | number;
  }
  export interface IntrinsicElements {
    [elemName: string]: Record<string, any>;
  }
}
