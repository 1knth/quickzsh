import { Row, setSwitch, Text, useNetworkAddresses, useControls, useEffect, useNetwork, useState } from "quickzsh";
import { CardTitle, MenuCard, MenuPage, MenuSwitch, rowRadius, type MenuProps, type MenuStyle } from "./Menu";

const COPIED_MS = 1200;

function CopyRow({ label, value, style }: { label: string; value: string; style: MenuStyle }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = () => {
    Bun.spawn(["pbcopy"], { stdin: new Blob([value]) });
    setCopied(true);
  };
  return (
    <Row
      height={30}
      align="center"
      justify="between"
      paddingX={8}
      radius={rowRadius(style)}
      hover={value ? { background: style.hover } : undefined}
      onClick={value ? copy : undefined}
    >
      <Text size={12.5} weight="semibold" color={style.text}>
        {label}
      </Text>
      <Text size={12.5} weight="medium" color={copied ? style.text : style.mutedText} tabular>
        {copied ? "Copied" : value || "—"}
      </Text>
    </Row>
  );
}

export function WifiMenu(props: MenuProps) {
  const { style } = props;
  const { ip } = useNetwork();
  const controls = useControls();
  const on = controls?.wifiOn ?? false;
  const { router, dns } = useNetworkAddresses();
  const status = controls?.wifiSignal ? `${controls.wifiSignal}%` : on ? "Not connected" : "Off";
  return (
    <MenuPage
      {...props}
      title="Wi-Fi"
      trailing={<MenuSwitch on={on} style={style} onClick={() => setSwitch("wifi", !on)} />}
      link={{ label: "Choose a network…", open: ["x-apple.systempreferences:com.apple.wifi-settings-extension"] }}
    >
      <MenuCard style={style}>
        <CardTitle title="Signal" value={status} style={style} />
        <CopyRow label="IP address" value={ip} style={style} />
        <CopyRow label="Router" value={router} style={style} />
        <CopyRow label="DNS" value={dns} style={style} />
      </MenuCard>
    </MenuPage>
  );
}
