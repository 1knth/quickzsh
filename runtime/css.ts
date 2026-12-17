export interface SimpleSelector {
  tag?: string;
  id?: string;
  classes: string[];
}

export interface ParsedStyleRule {
  parts: SimpleSelector[];
  pseudo?: "hover" | "active";
  specificity: number;
  order: number;
  declarations: Record<string, string>;
}

export interface Stylesheet {
  vars: Record<string, string>;
  rules: ParsedStyleRule[];
}

export interface CssElementInfo {
  tags: Set<string>;
  id?: string;
  classes: Set<string>;
}

const EMPTY_SHEET: Stylesheet = { vars: {}, rules: [] };

const WEIGHT_MAP: Record<string, string> = {
  "100": "ultralight",
  "200": "thin",
  "300": "light",
  "400": "regular",
  "500": "medium",
  "600": "semibold",
  "700": "bold",
  "800": "heavy",
  "900": "heavy",
  normal: "regular",
  bold: "bold",
  semibold: "semibold",
  medium: "medium",
  light: "light",
  thin: "thin",
  ultralight: "ultralight",
  heavy: "heavy",
};

const ALIGN_MAP: Record<string, string> = {
  "flex-start": "start",
  start: "start",
  "flex-end": "end",
  end: "end",
  center: "center",
  stretch: "stretch",
  "space-between": "between",
  between: "between",
  "space-around": "around",
  around: "around",
};

const SURFACE_CSS_KEYS = new Set([
  "anchor",
  "screen",
  "x",
  "y",
  "width",
  "height",
  "marginX",
  "marginY",
  "level",
  "fullscreen",
  "clickThrough",
  "draggable",
  "rememberPosition",
  "background",
  "borderColor",
  "borderWidth",
  "blur",
  "appearance",
  "shadow",
  "radius",
  "spring",
  "enter",
  "exit",
]);

const PATCH_KEYS = new Set(["opacity", "scale", "rotation", "offsetX", "offsetY", "background", "borderColor", "radius"]);

export function parseStylesheet(css: string): Stylesheet {
  const cleaned = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const vars: Record<string, string> = {};
  const rules: ParsedStyleRule[] = [];
  let order = 0;

  const blockPattern = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = blockPattern.exec(cleaned)) !== null) {
    const rawSelectors = match[1]!.trim();
    const rawBody = match[2]!.trim();
    if (!rawSelectors || !rawBody) continue;

    const declarations: Record<string, string> = {};
    for (const part of rawBody.split(";")) {
      const colon = part.indexOf(":");
      if (colon <= 0) continue;
      const prop = part.slice(0, colon).trim();
      const val = part.slice(colon + 1).trim();
      if (!prop || !val) continue;
      if (prop.startsWith("--")) {
        vars[prop] = val;
      } else {
        declarations[prop.toLowerCase()] = val;
      }
    }

    if (Object.keys(declarations).length === 0) continue;

    for (const sel of rawSelectors.split(",")) {
      const trimmed = sel.trim();
      if (!trimmed || trimmed === ":root") continue;
      const parsed = parseSelectorChain(trimmed, order++, declarations);
      if (parsed) rules.push(parsed);
    }
  }

  return { vars, rules };
}

function parseSimplePart(part: string): { selector: SimpleSelector; specificity: number } | null {
  if (part === "*") {
    return { selector: { classes: [] }, specificity: 0 };
  }
  if (/[:>~+]/.test(part.replace(/#[^.#\s]+/g, ""))) {
    return null;
  }

  let tag: string | undefined;
  let id: string | undefined;
  const classes: string[] = [];
  let specificity = 0;

  const tokenPattern = /(#[\w:-]+|\.[a-zA-Z0-9_-]+|[a-zA-Z][a-zA-Z0-9_-]*)/g;
  let consumed = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenPattern.exec(part)) !== null) {
    if (match.index !== consumed) return null;
    consumed += match[0].length;
    const token = match[0];
    if (token.startsWith("#")) {
      id = token.slice(1);
      specificity += 100;
    } else if (token.startsWith(".")) {
      classes.push(token.slice(1));
      specificity += 10;
    } else {
      tag = token.toLowerCase();
      specificity += 1;
    }
  }
  if (consumed !== part.length || (!tag && !id && classes.length === 0)) return null;
  return { selector: { tag, id, classes }, specificity };
}

function parseSelectorChain(
  selector: string,
  order: number,
  declarations: Record<string, string>,
): ParsedStyleRule | null {
  const segments = selector.split(/\s+/).filter(Boolean);
  if (segments.length === 0) return null;

  let pseudo: "hover" | "active" | undefined;
  const last = segments[segments.length - 1]!;
  if (last.endsWith(":hover")) {
    pseudo = "hover";
    segments[segments.length - 1] = last.slice(0, -6);
  } else if (last.endsWith(":active")) {
    pseudo = "active";
    segments[segments.length - 1] = last.slice(0, -7);
  }

  const parts: SimpleSelector[] = [];
  let specificity = pseudo ? 10 : 0;
  for (const seg of segments) {
    const parsed = parseSimplePart(seg);
    if (!parsed) return null;
    parts.push(parsed.selector);
    specificity += parsed.specificity;
  }
  return { parts, pseudo, specificity, order, declarations };
}

function resolveVars(value: string, vars: Record<string, string>, depth = 0): string {
  if (depth > 8 || !value.includes("var(")) return value;
  let out = "";
  let i = 0;
  while (i < value.length) {
    const start = value.indexOf("var(", i);
    if (start === -1) {
      out += value.slice(i);
      break;
    }
    out += value.slice(i, start);
    let cursor = start + 4;
    let parenDepth = 1;
    while (cursor < value.length && parenDepth > 0) {
      if (value[cursor] === "(") parenDepth++;
      else if (value[cursor] === ")") parenDepth--;
      cursor++;
    }
    if (parenDepth !== 0) {
      out += value.slice(start);
      break;
    }
    const inner = value.slice(start + 4, cursor - 1);
    const comma = findTopLevelComma(inner);
    const varName = (comma === -1 ? inner : inner.slice(0, comma)).trim();
    const fallback = comma === -1 ? "" : inner.slice(comma + 1).trim();
    const found = vars[varName];
    out += found !== undefined ? resolveVars(found, vars, depth + 1) : resolveVars(fallback, vars, depth + 1);
    i = cursor;
  }
  return out;
}

function findTopLevelComma(input: string): number {
  let depth = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === "," && depth === 0) return i;
  }
  return -1;
}

function splitTopLevelWhitespace(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let buf = "";
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    if (/\s/.test(ch) && depth === 0) {
      if (buf) {
        parts.push(buf);
        buf = "";
      }
    } else {
      buf += ch;
    }
  }
  if (buf) parts.push(buf);
  return parts;
}

function splitTopLevelComma(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === "," && depth === 0) {
      parts.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = input.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function parseNum(value: string): number | undefined {
  const cleaned = value.trim().replace(/(px|pt|deg)$/i, "");
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : undefined;
}

function parseCoord(value: string): number | `${number}%` | undefined {
  const trimmed = value.trim();
  if (/^-?\d+(\.\d+)?%$/.test(trimmed)) return trimmed as `${number}%`;
  return parseNum(trimmed);
}

function clearPaddingKeys(out: Record<string, any>, keys: string[]) {
  for (const key of keys) delete out[key];
}

function applyDeclaration(prop: string, rawVal: string, out: Record<string, any>) {
  const val = rawVal.trim();
  switch (prop) {
    case "padding": {
      const nums = val.split(/\s+/).map(parseNum).filter((n): n is number => n !== undefined);
      if (nums.length === 1) {
        clearPaddingKeys(out, ["paddingX", "paddingY", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft"]);
        out.padding = nums[0];
      } else if (nums.length === 2) {
        clearPaddingKeys(out, ["padding", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft"]);
        out.paddingY = nums[0];
        out.paddingX = nums[1];
      } else if (nums.length === 4) {
        clearPaddingKeys(out, ["padding", "paddingX", "paddingY"]);
        out.paddingTop = nums[0];
        out.paddingRight = nums[1];
        out.paddingBottom = nums[2];
        out.paddingLeft = nums[3];
      }
      break;
    }
    case "padding-x": {
      const n = parseNum(val);
      if (n !== undefined) {
        clearPaddingKeys(out, ["paddingLeft", "paddingRight"]);
        out.paddingX = n;
      }
      break;
    }
    case "padding-y": {
      const n = parseNum(val);
      if (n !== undefined) {
        clearPaddingKeys(out, ["paddingTop", "paddingBottom"]);
        out.paddingY = n;
      }
      break;
    }
    case "padding-top": {
      const n = parseNum(val);
      if (n !== undefined) out.paddingTop = n;
      break;
    }
    case "padding-right": {
      const n = parseNum(val);
      if (n !== undefined) out.paddingRight = n;
      break;
    }
    case "padding-bottom": {
      const n = parseNum(val);
      if (n !== undefined) out.paddingBottom = n;
      break;
    }
    case "padding-left": {
      const n = parseNum(val);
      if (n !== undefined) out.paddingLeft = n;
      break;
    }
    case "gap": {
      const n = parseNum(val);
      if (n !== undefined) out.gap = n;
      break;
    }
    case "width": {
      const n = parseNum(val);
      if (n !== undefined) out.width = n;
      break;
    }
    case "height": {
      const n = parseNum(val);
      if (n !== undefined) out.height = n;
      break;
    }
    case "min-width": {
      const n = parseNum(val);
      if (n !== undefined) out.minWidth = n;
      break;
    }
    case "max-width": {
      const n = parseNum(val);
      if (n !== undefined) out.maxWidth = n;
      break;
    }
    case "min-height": {
      const n = parseNum(val);
      if (n !== undefined) out.minHeight = n;
      break;
    }
    case "max-height": {
      const n = parseNum(val);
      if (n !== undefined) out.maxHeight = n;
      break;
    }
    case "flex": {
      const n = parseNum(val);
      if (n !== undefined) out.flex = n;
      break;
    }
    case "align-items":
    case "align":
      if (ALIGN_MAP[val]) out.align = ALIGN_MAP[val];
      break;
    case "justify-content":
    case "justify":
      if (ALIGN_MAP[val]) out.justify = ALIGN_MAP[val];
      break;
    case "position":
      out.position = val;
      break;
    case "top": {
      const n = parseNum(val);
      if (n !== undefined) out.top = n;
      break;
    }
    case "left": {
      const n = parseNum(val);
      if (n !== undefined) out.left = n;
      break;
    }
    case "right": {
      const n = parseNum(val);
      if (n !== undefined) out.right = n;
      break;
    }
    case "bottom": {
      const n = parseNum(val);
      if (n !== undefined) out.bottom = n;
      break;
    }
    case "x": {
      const c = parseCoord(val);
      if (c !== undefined) out.x = c;
      break;
    }
    case "y": {
      const c = parseCoord(val);
      if (c !== undefined) out.y = c;
      break;
    }
    case "anchor":
      out.anchor = val;
      break;
    case "screen":
      out.screen = val;
      break;
    case "margin-x": {
      const n = parseNum(val);
      if (n !== undefined) out.marginX = n;
      break;
    }
    case "margin-y": {
      const n = parseNum(val);
      if (n !== undefined) out.marginY = n;
      break;
    }
    case "level":
      out.level = val;
      break;
    case "fullscreen":
      out.fullscreen = val !== "false";
      break;
    case "click-through":
      out.clickThrough = val !== "false";
      break;
    case "remember-position":
      out.rememberPosition = val !== "false";
      break;
    case "background":
    case "background-color": {
      const gradMatch = val.match(/^linear-gradient\((.+)\)$/i);
      if (gradMatch) {
        const parts = splitTopLevelComma(gradMatch[1]!);
        let dir: string | undefined;
        let stops = parts;
        if (parts[0] && /^(to\s+|\d+deg)/i.test(parts[0])) {
          const head = parts[0].toLowerCase();
          if (head.includes("right") || head.includes("left") || head === "90deg") {
            dir = "horizontal";
          } else if (head.includes("45deg") || head.includes("135deg") || (head.includes("bottom") && head.includes("right"))) {
            dir = "diagonal";
          } else {
            dir = "vertical";
          }
          stops = parts.slice(1);
        }
        if (stops.length >= 2) {
          delete out.background;
          out.gradient = stops;
          if (dir) out.gradientDirection = dir;
        }
      } else {
        delete out.gradient;
        delete out.gradientDirection;
        out.background = val;
      }
      break;
    }
    case "color":
      out.color = val;
      break;
    case "border": {
      if (val === "none") {
        out.borderWidth = 0;
        break;
      }
      const tokens = splitTopLevelWhitespace(val);
      const w = parseNum(tokens[0] ?? "");
      if (w !== undefined) out.borderWidth = w;
      const colorToken = tokens.find((t, idx) => idx > 0 && t !== "solid" && t !== "dashed");
      if (colorToken) out.borderColor = colorToken;
      break;
    }
    case "border-color":
      out.borderColor = val;
      break;
    case "border-width": {
      const n = parseNum(val);
      if (n !== undefined) out.borderWidth = n;
      break;
    }
    case "border-radius":
    case "radius": {
      const n = parseNum(val);
      if (n !== undefined) out.radius = n;
      break;
    }
    case "opacity": {
      const n = parseNum(val);
      if (n !== undefined) out.opacity = n;
      break;
    }
    case "overflow":
      out.clip = val === "hidden" || val === "clip";
      break;
    case "font-size": {
      const n = parseNum(val);
      if (n !== undefined) out.size = n;
      break;
    }
    case "font-weight":
      if (WEIGHT_MAP[val.toLowerCase()]) out.weight = WEIGHT_MAP[val.toLowerCase()];
      break;
    case "font-family":
      out.font = val.replace(/^["']|["']$/g, "");
      break;
    case "letter-spacing": {
      const n = parseNum(val);
      if (n !== undefined) out.letterSpacing = n;
      break;
    }
    case "text-align":
      out.textAlign = val;
      break;
    case "blur":
    case "backdrop-filter": {
      if (val === "none") {
        out.blur = "";
      } else if (val.startsWith("blur(")) {
        out.blur = "hud";
      } else {
        out.blur = val;
      }
      break;
    }
    case "appearance":
      if (val === "dark" || val === "light") out.appearance = val;
      break;
    case "box-shadow":
    case "shadow":
      if (val === "none" || val === "false") {
        out.shadow = false;
      } else {
        out.shadow = true;
      }
      break;
    case "transform": {
      const scaleMatch = val.match(/scale\(\s*(-?\d+(?:\.\d+)?)\s*\)/i);
      if (scaleMatch) out.scale = Number(scaleMatch[1]);
      const rotMatch = val.match(/rotate\(\s*(-?\d+(?:\.\d+)?)(?:deg)?\s*\)/i);
      if (rotMatch) out.rotation = Number(rotMatch[1]);
      const txMatch = val.match(/translateX\(\s*(-?\d+(?:\.\d+)?)(?:px)?\s*\)/i);
      if (txMatch) out.offsetX = Number(txMatch[1]);
      const tyMatch = val.match(/translateY\(\s*(-?\d+(?:\.\d+)?)(?:px)?\s*\)/i);
      if (tyMatch) out.offsetY = Number(tyMatch[1]);
      const trMatch = val.match(/translate\(\s*(-?\d+(?:\.\d+)?)(?:px)?\s*,\s*(-?\d+(?:\.\d+)?)(?:px)?\s*\)/i);
      if (trMatch) {
        out.offsetX = Number(trMatch[1]);
        out.offsetY = Number(trMatch[2]);
      }
      break;
    }
    case "spring":
      out.spring = val;
      break;
    case "enter":
      out.enter = val;
      break;
    case "exit":
      out.exit = val;
      break;
    case "delay": {
      const n = parseTimeSeconds(val);
      if (n !== undefined) out.delay = n;
      break;
    }
    case "animate":
      out.animate = val;
      break;
    case "animate-duration": {
      const n = parseTimeSeconds(val);
      if (n !== undefined) out.animateDuration = n;
      break;
    }
    case "fill":
      out.fill = val;
      break;
    case "stroke":
      out.stroke = val;
      break;
    case "stroke-width": {
      const n = parseNum(val);
      if (n !== undefined) out.strokeWidth = n;
      break;
    }
    case "draggable":
      out.draggable = val !== "false";
      break;
  }
}

function parseTimeSeconds(value: string): number | undefined {
  const trimmed = value.trim().toLowerCase();
  if (trimmed.endsWith("ms")) {
    const n = Number(trimmed.slice(0, -2));
    return Number.isFinite(n) ? n / 1000 : undefined;
  }
  const n = Number(trimmed.replace(/s$/, ""));
  return Number.isFinite(n) ? n : undefined;
}

function matchesSimple(selector: SimpleSelector, el: CssElementInfo): boolean {
  if (selector.tag && !el.tags.has(selector.tag)) return false;
  if (selector.id && selector.id !== el.id) return false;
  for (const cls of selector.classes) {
    if (!el.classes.has(cls)) return false;
  }
  return true;
}

function matchesChain(parts: SimpleSelector[], target: CssElementInfo, ancestors: CssElementInfo[]): boolean {
  if (!matchesSimple(parts[parts.length - 1]!, target)) return false;
  if (parts.length === 1) return true;

  let partIndex = parts.length - 2;
  for (let i = ancestors.length - 1; i >= 0 && partIndex >= 0; i--) {
    if (matchesSimple(parts[partIndex]!, ancestors[i]!)) {
      partIndex--;
    }
  }
  return partIndex < 0;
}

let activeSheet: Stylesheet = EMPTY_SHEET;

export function setStylesheet(css: string) {
  activeSheet = css.trim() ? parseStylesheet(css) : EMPTY_SHEET;
}

export function getThemeVar(name: string, fallback: string): string {
  const key = name.startsWith("--") ? name : `--${name}`;
  const raw = activeSheet.vars[key];
  return raw !== undefined ? resolveVars(raw, activeSheet.vars) : fallback;
}

export function getThemeNumber(name: string, fallback: number): number {
  const raw = getThemeVar(name, "");
  if (!raw) return fallback;
  const parsed = parseNum(raw);
  return parsed !== undefined ? parsed : fallback;
}

export function resolveCssForNode(
  tag: string | string[],
  id?: string,
  classList?: string,
  ancestors: CssElementInfo[] = [],
): Record<string, any> {
  if (activeSheet.rules.length === 0) return {};
  const tagList = Array.isArray(tag) ? tag : [tag];
  const target: CssElementInfo = {
    tags: new Set(tagList.map((t) => t.toLowerCase())),
    id,
    classes: new Set((classList ?? "").split(/\s+/).filter(Boolean)),
  };

  const matched = activeSheet.rules.filter((rule) => matchesChain(rule.parts, target, ancestors));
  if (matched.length === 0) return {};
  matched.sort((a, b) => a.specificity - b.specificity || a.order - b.order);

  const out: Record<string, any> = {};
  for (const rule of matched) {
    if (!rule.pseudo) {
      for (const [prop, rawVal] of Object.entries(rule.declarations)) {
        const resolved = resolveVars(rawVal, activeSheet.vars);
        applyDeclaration(prop, resolved, out);
      }
    } else {
      const patchKey = rule.pseudo === "hover" ? "hover" : "press";
      const parsedPatch: Record<string, any> = {};
      for (const [prop, rawVal] of Object.entries(rule.declarations)) {
        const resolved = resolveVars(rawVal, activeSheet.vars);
        applyDeclaration(prop, resolved, parsedPatch);
      }
      const patch = (out[patchKey] ??= {});
      for (const [k, v] of Object.entries(parsedPatch)) {
        if (PATCH_KEYS.has(k) && v !== undefined) patch[k] = v;
      }
    }
  }
  return out;
}

export function isSurfaceCssKey(key: string): boolean {
  return SURFACE_CSS_KEYS.has(key);
}
