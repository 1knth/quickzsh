import { Column, setAudioOutput, setLevel, setSwitch, useAudio } from "quickzsh";
import { outputIcon, speakerIcon } from "../system";
import { Card, CardTitle, DetailPage, LevelSlider, ListRow } from "./controls";
import type { PageProps } from "./HomePage";

export function SoundPage({ controls, colors, onOpen, onSettings }: PageProps) {
  const audio = useAudio();
  const { inputVolume, outputs, outputId } = controls;
  return (
    <DetailPage
      title="Sound"
      settingsLabel="Sound Settings…"
      colors={colors}
      onBack={() => onOpen("home")}
      onSettings={() => onSettings("com.apple.Sound-Settings.extension")}
    >
      <Card colors={colors}>
        <CardTitle title="Volume" value={audio.muted ? "Muted" : `${audio.volume}%`} colors={colors} />
        <Column align="stretch" paddingBottom={6}>
          <LevelSlider
            icon={speakerIcon(audio.volume, audio.muted)}
            percent={audio.volume}
            dimmed={audio.muted}
            colors={colors}
            onChange={(percent) => setLevel("volume", percent)}
            onIconClick={() => setSwitch("muted", !audio.muted)}
          />
        </Column>
        {outputs.map(({ id, name }) => (
          <ListRow
            key={id}
            icon={outputIcon(name)}
            label={name}
            trailing={id === outputId ? "checkmark" : "none"}
            colors={colors}
            onClick={() => setAudioOutput(id)}
          />
        ))}
      </Card>
      {inputVolume !== undefined && (
        <Card colors={colors}>
          <CardTitle title="Microphone" value={`${inputVolume}%`} colors={colors} />
          <Column align="stretch" paddingBottom={6}>
            <LevelSlider
              icon="mic.fill"
              percent={inputVolume}
              colors={colors}
              onChange={(percent) => setLevel("inputVolume", percent)}
            />
          </Column>
        </Card>
      )}
    </DetailPage>
  );
}
