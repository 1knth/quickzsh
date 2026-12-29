import { setAudioOutput, setLevel, setSwitch, useAudio, useControls } from "quickzsh";
import { CardTitle, MenuCard, MenuPage, MenuRow, MenuSlider, type MenuProps } from "./Menu";

function speakerIcon(volume: number, muted: boolean): string {
  if (muted || volume <= 0) return "speaker.slash.fill";
  if (volume < 34) return "speaker.wave.1.fill";
  if (volume < 67) return "speaker.wave.2.fill";
  return "speaker.wave.3.fill";
}

function outputIcon(name: string): string {
  if (/macbook/i.test(name)) return "laptopcomputer";
  if (/display|hdmi/i.test(name)) return "display";
  if (/airpods|headphone|^w[hf]-/i.test(name)) return "headphones";
  return "hifispeaker.fill";
}

export function SoundMenu(props: MenuProps) {
  const { style } = props;
  const { volume, muted } = useAudio();
  const controls = useControls();
  const inputVolume = controls?.inputVolume;
  return (
    <MenuPage
      {...props}
      title="Sound"
      link={{ label: "Sound Settings…", open: ["x-apple.systempreferences:com.apple.Sound-Settings.extension"] }}
    >
      <MenuCard style={style}>
        <CardTitle title="Volume" value={muted ? "Muted" : `${volume}%`} style={style} />
        <MenuSlider
          icon={speakerIcon(volume, muted)}
          percent={volume}
          dimmed={muted}
          style={style}
          onChange={(percent) => setLevel("volume", percent)}
          onIconClick={() => setSwitch("muted", !muted)}
        />
        {controls?.outputs.map(({ id, name }) => (
          <MenuRow
            key={id}
            icon={outputIcon(name)}
            label={name}
            checked={id === controls.outputId}
            style={style}
            onClick={() => setAudioOutput(id)}
          />
        ))}
      </MenuCard>
      {inputVolume !== undefined && (
        <MenuCard style={style}>
          <CardTitle title="Microphone" value={`${inputVolume}%`} style={style} />
          <MenuSlider
            icon="mic.fill"
            percent={inputVolume}
            style={style}
            onChange={(percent) => setLevel("inputVolume", percent)}
          />
        </MenuCard>
      )}
    </MenuPage>
  );
}
