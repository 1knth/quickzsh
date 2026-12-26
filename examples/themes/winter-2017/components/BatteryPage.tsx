import { useBattery, useCommand } from "quickzsh";
import { duration } from "../system";
import { DetailPage, InfoCard } from "./controls";
import type { PageProps } from "./HomePage";

export function BatteryPage({ colors, onOpen, onSettings }: PageProps) {
  const battery = useBattery();
  const { stdout } = useCommand("ioreg -rn AppleSmartBattery");
  const field = (name: string) => Number(stdout.match(new RegExp(`"${name}" = (\\d+)`))?.[1]);
  const health = Math.round((field("AppleRawMaxCapacity") / field("DesignCapacity")) * 100);
  const cycles = field("CycleCount");
  return (
    <DetailPage
      title="Battery"
      settingsLabel="Battery Settings…"
      colors={colors}
      onBack={() => onOpen("home")}
      onSettings={() => onSettings("com.apple.Battery-Settings.extension")}
    >
      <InfoCard
        colors={colors}
        rows={[
          ["Charge", `${battery.percent}%`],
          [battery.charging ? "Full in" : "Time left", battery.minutesLeft ? duration(battery.minutesLeft) : "—"],
          ["Power source", battery.pluggedIn ? "Power adapter" : "Battery"],
          ["Low Power Mode", battery.lowPowerMode ? "On" : "Off"],
          ["Health", health ? `${health}%` : "—"],
          ["Cycles", cycles ? String(cycles) : "—"],
        ]}
      />
    </DetailPage>
  );
}
