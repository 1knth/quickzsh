import { Row, setSwitch, Spacer, Text, useBattery, useBatteryHealth, useControls } from "quickzsh";
import { CardTitle, MenuCard, MenuPage, MenuSwitch, Meter, ROW_HEIGHT, type MenuProps } from "./Menu";

function duration(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours === 0 ? `${minutes} min` : `${hours} h ${minutes} min`;
}

export function BatteryMenu(props: MenuProps) {
  const { style } = props;
  const battery = useBattery();
  const keepAwake = useControls()?.keepAwake ?? false;
  const health = useBatteryHealth();
  const low = battery.percent <= 15 && !battery.charging;
  let status = battery.pluggedIn ? "Plugged in" : "On battery";
  if (battery.minutesLeft) {
    status = battery.charging ? `Full in ${duration(battery.minutesLeft)}` : `${duration(battery.minutesLeft)} left`;
  }
  return (
    <MenuPage
      {...props}
      title="Battery"
      link={{ label: "Battery Settings…", open: ["x-apple.systempreferences:com.apple.Battery-Settings.extension"] }}
    >
      <MenuCard style={style}>
        <Row height={48} align="center" paddingX={8}>
          <Text size={28} weight="semibold" color={low ? style.warning : style.text} tabular>
            {`${battery.percent}%`}
          </Text>
          <Spacer />
          <Text size={12.5} weight="medium" color={style.mutedText} tabular>
            {status}
          </Text>
        </Row>
        <Row height={14} paddingX={8}>
          <Meter percent={battery.percent} color={low ? style.warning : style.accent} width={props.width - 24} style={style} />
        </Row>
        <CardTitle title="Low Power Mode" value={battery.lowPowerMode ? "On" : "Off"} style={style} />
        <CardTitle title="Health" value={health ? `${health.percent}%` : "—"} style={style} />
        <CardTitle title="Cycles" value={health ? String(health.cycles) : "—"} style={style} />
      </MenuCard>
      <MenuCard style={style}>
        <Row height={ROW_HEIGHT} align="center" paddingX={8}>
          <Text flex={1} size={12.5} weight="semibold" color={style.text}>
            Keep awake
          </Text>
          <MenuSwitch on={keepAwake} style={style} onClick={() => setSwitch("keepAwake", !keepAwake)} />
        </Row>
      </MenuCard>
    </MenuPage>
  );
}
