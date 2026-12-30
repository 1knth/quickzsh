import {
  Box,
  Column,
  Icon,
  Row,
  Text,
  useEffect,
  useFrontApp,
  useHotkeys,
  useInstalledApps,
  useRef,
  useState,
  useTextInput,
} from "quickzsh";
import { CardTitle, DEFAULT_RADIUS, MenuRow, ROW_HEIGHT, type MenuProps } from "./Menu";

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

export function searchApps<App extends { name: string }>(apps: App[], query: string): App[] {
  const wanted = query.trim().toLowerCase();
  const rank = ({ name }: App) => {
    const title = name.toLowerCase();
    if (title.startsWith(wanted)) return 0;
    return title.includes(` ${wanted}`) ? 1 : 2;
  };
  return apps.filter(({ name }) => name.toLowerCase().includes(wanted)).sort((a, b) => rank(a) - rank(b));
}

export function AppsMenu({ style, width, rows = 9, onClose }: MenuProps & { rows?: number }) {
  const installed = useInstalledApps();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const [firstRow, setFirstRow] = useState(0);
  const scrolled = useRef(0);
  const frontApp = useFrontApp().bundleId;
  const openedOver = useRef(frontApp);
  const apps = searchApps(installed, query);

  useEffect(() => {
    if (!openedOver.current) openedOver.current = frontApp;
    else if (frontApp !== openedOver.current) onClose();
  }, [frontApp]);

  const launch = (path: string) => {
    Bun.spawn(["open", path]);
    onClose();
  };
  const search = (next: string) => {
    setQuery(next);
    setSelected(0);
    setFirstRow(0);
  };
  const move = (step: number) => {
    const next = clamp(selected + step, 0, Math.max(0, apps.length - 1));
    setSelected(next);
    setFirstRow(clamp(firstRow, next - rows + 1, next));
  };
  const scroll = (deltaY: number) => {
    scrolled.current -= deltaY;
    const steps = Math.trunc(scrolled.current / ROW_HEIGHT);
    scrolled.current -= steps * ROW_HEIGHT;
    const first = clamp(firstRow + steps, 0, Math.max(0, apps.length - rows));
    setFirstRow(first);
    setSelected(clamp(selected, first, first + rows - 1));
  };

  useTextInput(query, search);
  useHotkeys({
    up: () => move(-1),
    down: () => move(1),
    return: () => apps[selected] && launch(apps[selected].path),
    escape: () => (query ? search("") : onClose()),
  });

  return (
    <Column width={width} gap={8} align="stretch">
      <Row height={ROW_HEIGHT} align="center" gap={9} paddingX={12} radius={style.radius ?? DEFAULT_RADIUS} background={style.card}>
        <Icon name="magnifyingglass" size={13} weight="semibold" color={style.mutedText} />
        <Row align="center" gap={1}>
          <Text size={13.5} weight="medium" color={query ? style.text : style.mutedText} maxWidth={width - 70}>
            {query || "Type to find an app"}
          </Text>
          {query && <Box width={1.5} height={16} background={style.accent} />}
        </Row>
      </Row>
      <Column height={rows * ROW_HEIGHT} align="stretch" onScroll={scroll}>
        {apps.slice(firstRow, firstRow + rows).map(({ name, path }, index) => (
          <MenuRow
            key={path}
            image={path}
            label={name}
            selected={firstRow + index === selected}
            style={style}
            onClick={() => launch(path)}
          />
        ))}
        {apps.length === 0 && <CardTitle title={`No app called “${query}”`} style={style} />}
      </Column>
    </Column>
  );
}
