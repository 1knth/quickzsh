import {
  Box,
  Button,
  Column,
  Icon,
  Row,
  Spacer,
  Surface,
  Text,
  render,
  Shell,
  useAudio,
  useBattery,
  useClock,
  useControl,
  useDisk,
  useNetwork,
  useScreen,
  useState,
} from "quickzsh";

function CustomNotchBar() {
  const screen = useScreen();
  const clock = useClock();
  const battery = useBattery();
  const audio = useAudio();
  const network = useNetwork();
  const disk = useDisk();
  const [expanded, setExpanded] = useState(false);

  useControl("notch", ([cmd]) => {
    if (cmd === "open") setExpanded(true);
    else if (cmd === "close") setExpanded(false);
    else if (cmd === "toggle") setExpanded((v) => !v);
    else return `expanded=${expanded}`;
  });

  const notchW = Math.round(screen.notchWidth || 179);
  const notchH = Math.round(screen.notchHeight || 32);
  const surfaceW = 460;
  const surfaceH = 140;
  const pillW = expanded ? 420 : notchW + 140;
  const pillH = expanded ? 112 : notchH;

  return (
    <Surface
      id="notch"
      anchor="notch"
      screen="builtin"
      width={surfaceW}
      height={surfaceH}
      level="above-menu"
      background="clear"
      radius={0}
      clickThrough="auto"
      suppressMenuBar
    >
      <Column width={surfaceW} height={surfaceH} align="center">
        <Box
          key="pill"
          width={pillW}
          height={pillH}
          background="notch"
          borderColor={expanded ? "rim" : "clear"}
          borderWidth={expanded ? 0.75 : 0}
          radius={expanded ? 22 : 10}
          earRadius={expanded ? 12 : 6}
          clip
          spring={expanded ? "open" : "close"}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? (
            <Column width={pillW} height={pillH} paddingX={18} paddingY={14} gap={10} justify="center">
              <Row align="center" justify="between">
                <Text size={16} weight="bold" tabular>
                  {clock.timeWithSeconds}
                </Text>
                <Text size={12} color="dim">
                  {clock.date}
                </Text>
              </Row>
              <Row align="center" justify="between" gap={12}>
                <Row align="center" gap={6}>
                  <Icon name={battery.charging ? "battery.100.bolt" : "battery.75"} size={13} color="accent" />
                  <Text size={12} tabular>
                    {battery.percent}%
                  </Text>
                </Row>
                <Row align="center" gap={6}>
                  <Icon name={audio.muted ? "speaker.slash.fill" : "speaker.wave.2.fill"} size={12} color="primary" />
                  <Text size={12} tabular>
                    {audio.muted ? "Muted" : `${audio.volume}%`}
                  </Text>
                </Row>
                <Row align="center" gap={6}>
                  <Icon name={network.connected ? "wifi" : "wifi.slash"} size={12} color="primary" />
                  <Text size={12}>{network.ip || network.interfaceType}</Text>
                </Row>
                <Row align="center" gap={6}>
                  <Icon name="internaldrive.fill" size={12} color="dim" />
                  <Text size={12} tabular>
                    {disk.freeGB} GB
                  </Text>
                </Row>
              </Row>
            </Column>
          ) : (
            <Row width={pillW} height={notchH} align="center" paddingX={10}>
              <Row width={60} height={notchH} align="center" justify="center" gap={4}>
                <Icon name="clock.fill" size={11} color="accent" />
                <Text size={11.5} weight="semibold" tabular>
                  {clock.time}
                </Text>
              </Row>
              <Spacer width={notchW} />
              <Row width={60} height={notchH} align="center" justify="center" gap={4}>
                <Icon name={battery.charging ? "bolt.fill" : "battery.75"} size={11} color="accent" />
                <Text size={11.5} weight="semibold" tabular>
                  {battery.percent}%
                </Text>
              </Row>
            </Row>
          )}
        </Box>
      </Column>
    </Surface>
  );
}

function CounterPill() {
  const [count, setCount] = useState(0);
  const increment = () => setCount((previous) => previous + 1);

  useControl("counter", ([command]) => {
    if (command === "add") increment();
    else if (command === "reset") setCount(0);
    else return "usage: quickzsh ctl counter add|reset";
  });

  return (
    <Surface id="counter" anchor="bottom-right" width={140} height={36} marginX={16} marginY={16} background="notch" radius={18}>
      <Button icon="plus.circle.fill" onClick={increment}>
        Count {count}
      </Button>
    </Surface>
  );
}

render(
  <Shell>
    <CustomNotchBar />
    <CounterPill />
  </Shell>,
);
