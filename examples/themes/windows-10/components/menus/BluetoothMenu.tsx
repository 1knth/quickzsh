import { useBluetooth } from "quickzsh";
import { CardTitle, MenuCard, MenuPage, MenuRow, type MenuProps } from "./Menu";

const MAX_DEVICES = 8;

const DEVICE_ICONS: Record<string, string> = {
  Keyboard: "keyboard.fill",
  Mouse: "computermouse.fill",
  Trackpad: "rectangle.and.hand.point.up.left.fill",
  Headphones: "headphones",
  Headset: "headphones",
  Speaker: "hifispeaker.fill",
  Gamepad: "gamecontroller.fill",
};

export function BluetoothMenu(props: MenuProps) {
  const { style } = props;
  const bluetooth = useBluetooth();
  const devices = bluetooth?.devices ?? [];
  let message = "";
  if (!bluetooth) message = "Looking for devices…";
  else if (!bluetooth.on) message = "Bluetooth is off";
  else if (devices.length === 0) message = "No devices";
  return (
    <MenuPage
      {...props}
      title="Bluetooth"
      link={{ label: "Connect a device…", open: ["x-apple.systempreferences:com.apple.BluetoothSettings"] }}
    >
      <MenuCard style={style}>
        {message && <CardTitle title={message} style={style} />}
        {!message &&
          devices
            .slice(0, MAX_DEVICES)
            .map(({ name, kind, connected, battery }) => (
              <MenuRow
                key={name}
                icon={DEVICE_ICONS[kind] ?? "wave.3.right"}
                label={name}
                detail={connected ? (battery ?? "Connected") : undefined}
                dimmed={!connected}
                style={style}
              />
            ))}
      </MenuCard>
    </MenuPage>
  );
}
