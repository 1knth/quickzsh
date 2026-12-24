/** @jsxImportSource quickzsh */
import { Box, getThemeVar, Row, Spacer, Stack, useScreen, Widgets, type Profile } from "quickzsh";
import { MusicTab, NotchIsland, OffTab, TimerTab, WeatherTab } from "../components/NotchIsland";
import { FloatBar } from "./FloatBar";
import { HomeBar } from "./HomeBar";

function Island() {
  const { hasNotch } = useScreen();
  if (!hasNotch) return null;
  const accent = getThemeVar("--accent", "#7fb8a0");
  return (
    <NotchIsland
      id="island"
      defaultMode="music"
      weather={{ location: "San Francisco", latitude: 37.7749, longitude: -122.4194 }}
      timerPresets={[5, 15, 25]}
      theme={{ accentColor: accent, rimColor: `${accent}38` }}
    >
      <MusicTab />
      <WeatherTab />
      <TimerTab />
      <OffTab />
    </NotchIsland>
  );
}

export const HOME_PREVIEW = (
  <Stack
    width={216}
    height={122}
    gradient={["#1b2d2f", "#263f42"]}
    gradientDirection="diagonal"
  >
    <Box
      position="absolute"
      top={0}
      left={70}
      width={76}
      height={14}
      radius={6}
      background="#000000"
      borderColor="#7fb8a055"
      borderWidth={1}
    />
    <Row
      position="absolute"
      left={0}
      bottom={0}
      width={216}
      height={18}
      align="center"
      paddingX={8}
      background="#22383a"
      borderColor="#ffffff24"
      borderWidth={1}
    >
      <Box width={34} height={6} radius={3} background="#d5e8df88" />
      <Spacer />
      <Box width={64} height={6} radius={3} background="#d5e8dfb0" />
    </Row>
  </Stack>
);

export const FLOAT_PREVIEW = (
  <Stack
    width={216}
    height={122}
    gradient={["#11131c", "#1b1f30"]}
    gradientDirection="diagonal"
  >
    <Row position="absolute" top={8} left={8} width={200} height={16} align="center">
      <Box
        width={48}
        height={16}
        radius={5}
        background="#181a26"
        borderColor="#89b4fa44"
        borderWidth={1}
      />
      <Spacer />
      <Box
        width={68}
        height={16}
        radius={5}
        background="#181a26"
        borderColor="#89b4fa44"
        borderWidth={1}
      />
    </Row>
  </Stack>
);

export const PROFILES: Profile[] = [
  {
    id: "home",
    name: "Home",
    summary: "Notch island & bottom bar",
    components: [Island, HomeBar, Widgets],
    preview: HOME_PREVIEW,
    topSpace: 0,
    bottomSpace: 30,
    css: `
      :root {
        --accent: #7fb8a0;
        --glass: hud;
        --border: #ffffff1f;
        --radius: 14px;
      }
      #profiles {
        background: #131b1cf2;
        border-color: #ffffff26;
      }
      #profiles .ring {
        border-color: #7fb8a0;
      }
    `,
  },
  {
    id: "float",
    name: "Float",
    summary: "Flush top bar & CPU graph",
    components: [FloatBar, Widgets],
    preview: FLOAT_PREVIEW,
    topSpace: 44,
    bottomSpace: 0,
    css: `
      :root {
        --accent: #89b4fa;
        --glass: popover;
        --border: #ffffff18;
        --radius: 16px;
      }
      #profiles {
        background: #161822f2;
        border-color: #89b4fa38;
      }
      #profiles .card {
        background: #1e2230;
      }
      #profiles .ring {
        border-color: #89b4fa;
      }
    `,
  },
];
