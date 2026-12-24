import { ProfileSwitcher, render, Shell, useEffect, useProfile, useWindowManager } from "quickzsh";
import { PROFILES } from "./profiles";

function DefaultShell() {
  const [profile, switchTo] = useProfile(PROFILES);
  const wm = useWindowManager();
  const pickerMode = wm.mode === "profiles";

  useEffect(() => {
    wm.setSpace(profile.topSpace ?? 0, profile.bottomSpace ?? 0);
  }, [profile, wm.id]);

  return (
    <Shell>
      {profile.components.map((Component) => (
        <Component key={Component.name} />
      ))}
      <ProfileSwitcher
        profiles={PROFILES}
        current={profile}
        onSwitch={switchTo}
        open={pickerMode}
        onClose={pickerMode ? wm.leaveMode : undefined}
      />
    </Shell>
  );
}

render(<DefaultShell />);
