import { Column, Row, useBusyApps, useDisk, useSystemStats } from "quickzsh";
import { CardTitle, MenuCard, MenuPage, MenuRow, Meter, type MenuProps } from "./Menu";

const MAX_BUSY_APPS = 5;

function memorySize(megabytes: number): string {
  return megabytes < 1000 ? `${Math.round(megabytes)} MB` : `${(megabytes / 1024).toFixed(1)} GB`;
}

export function SystemMenu(props: MenuProps) {
  const { style, width, onClose } = props;
  const { cpu, memoryPercent, memoryUsedGB, memoryTotalGB } = useSystemStats();
  const { freeGB, usedPercent } = useDisk();
  const busyApps = useBusyApps().slice(0, MAX_BUSY_APPS);
  const levels = [
    { name: "Processor", percent: cpu, detail: `${Math.round(cpu)}%` },
    { name: "Memory", percent: memoryPercent, detail: `${memoryUsedGB.toFixed(1)} of ${Math.round(memoryTotalGB)} GB` },
    { name: "Storage", percent: usedPercent, detail: `${Math.round(freeGB)} GB free` },
  ];
  return (
    <MenuPage {...props} title="System" link={{ label: "Open Activity Monitor", open: ["-a", "Activity Monitor"] }}>
      <MenuCard style={style}>
        {levels.map(({ name, percent, detail }) => (
          <Column key={name} align="stretch" paddingBottom={8}>
            <CardTitle title={name} value={detail} style={style} />
            <Row paddingX={8}>
              <Meter percent={percent} color={percent >= 90 ? style.warning : style.accent} width={width - 24} style={style} />
            </Row>
          </Column>
        ))}
      </MenuCard>
      <MenuCard style={style}>
        <CardTitle title="Busiest apps" style={style} />
        {busyApps.map(({ name, path, cpu: share, memoryMB }) => (
          <MenuRow
            key={path}
            image={path}
            label={name}
            detail={`${share.toFixed(1)}%  ${memorySize(memoryMB)}`}
            style={style}
            onClick={() => {
              Bun.spawn(["open", path]);
              onClose();
            }}
          />
        ))}
      </MenuCard>
    </MenuPage>
  );
}
