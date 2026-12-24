import { render, setProfileCss, Shell, useEffect, useState } from "quickzsh";
import { loadProfile, saveProfile, type Profile } from "./profiles";
import { ring } from "./profiles/ring";
import { ProfileSwitcher } from "./profiles/Switcher";

const initialProfile = loadProfile();
setProfileCss(initialProfile.css ?? "");

function DefaultShell() {
  const [profile, setProfile] = useState(initialProfile);

  useEffect(() => {
    ring.setSpace(profile.topSpace ?? 0, profile.bottomSpace ?? 0);
  }, [profile]);

  const switchTo = (next: Profile) => {
    saveProfile(next);
    setProfileCss(next.css ?? "");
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
