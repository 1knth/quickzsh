import {
  Button,
  Column,
  MusicTab,
  NotchIsland,
  NotchTab,
  OffTab,
  render,
  Shell,
  Surface,
  Text,
  TimerTab,
  useControl,
  useInterval,
  useState,
  WeatherTab,
} from "quickzsh";

function ClockTab() {
  const [now, setNow] = useState(() => new Date());
  useInterval(() => setNow(new Date()), 1000);

  const time = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const date = now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });

  return (
    <NotchTab
      id="clock"
      icon="clock.fill"
      idle={
        <Text size={12} weight="semibold" tabular>
          {time}
        </Text>
      }
      peek={
        <Text size={18} weight="semibold" tabular>
          {time}
        </Text>
      }
      panel={
        <Column align="center" gap={4}>
          <Text size={34} weight="bold" tabular>
            {now.toLocaleTimeString()}
          </Text>
          <Text size={13} color="dim">
            {date}
          </Text>
        </Column>
      }
    />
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
    <NotchIsland defaultMode="clock">
      <MusicTab />
      <WeatherTab />
      <TimerTab />
      <ClockTab />
      <OffTab />
    </NotchIsland>
    <CounterPill />
  </Shell>,
);
