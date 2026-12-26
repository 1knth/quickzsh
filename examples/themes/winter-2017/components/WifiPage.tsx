import { useCommand, useNetwork } from "quickzsh";
import { DetailPage, InfoCard } from "./controls";
import type { PageProps } from "./HomePage";

export function WifiPage({ controls, colors, onOpen, onSettings }: PageProps) {
  const network = useNetwork();
  const { stdout } = useCommand(
    `for option in router domain_name_server; do ipconfig getoption ${network.interfaceName || "en0"} $option || echo; done`,
    5000,
  );
  const [router, dns] = stdout.split("\n");
  return (
    <DetailPage
      title="Wi-Fi"
      settingsLabel="Wi-Fi Settings…"
      colors={colors}
      onBack={() => onOpen("home")}
      onSettings={() => onSettings("com.apple.wifi-settings-extension")}
    >
      <InfoCard
        colors={colors}
        rows={[
          ["Signal", controls.wifiSignal ? `${controls.wifiSignal}%` : "Not connected"],
          ["IP address", network.ip || "—"],
          ["Router", router || "—"],
          ["DNS", dns || "—"],
        ]}
      />
    </DetailPage>
  );
}
