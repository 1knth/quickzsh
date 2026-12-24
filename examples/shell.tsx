import { render, Shell, useState } from "quickzsh";
import { loadProfile, saveProfile, type Profile } from "./profiles";
import { ProfileSwitcher } from "./profiles/Switcher";

function DefaultShell() {
  const [profile, setProfile] = useState(loadProfile);

  const switchTo = (next: Profile) => {
    saveProfile(next);
    setProfile(next);
  };

  return (
    <Shell>
      {profile.components.map((Component) => (
        <Component key={Component.name} />
      ))}
      <ProfileSwitcher current={profile} onSwitch={switchTo} />
    </Shell>
  );
}

render(<DefaultShell />);
