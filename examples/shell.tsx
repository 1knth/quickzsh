import { render, Shell, useEffect, useState } from "quickzsh";
import { loadProfile, saveProfile, type Profile } from "./profiles";
import { ProfileSwitcher } from "./profiles/Switcher";
import { ring } from "./profiles/ring";

function DefaultShell() {
  const [profile, setProfile] = useState(loadProfile);

  useEffect(() => {
    ring.setSpace(profile.topSpace, profile.bottomSpace);
  }, [profile]);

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
