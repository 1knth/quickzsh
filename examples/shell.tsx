import { ProfileSwitcher, render, Shell, useEffect, useProfile } from "quickzsh";
import { PROFILES } from "./profiles";
import { ring, useRing } from "./profiles/ring";

function DefaultShell() {
  const [profile, switchTo] = useProfile(PROFILES);
  const ringMode = useRing().mode === "profiles";

  useEffect(() => {
    ring.setSpace(profile.topSpace ?? 0, profile.bottomSpace ?? 0);
  }, [profile]);

  return (
    <Shell>
      {profile.components.map((Component) => (
        <Component key={Component.name} />
      ))}
      <ProfileSwitcher
        profiles={PROFILES}
        current={profile}
        onSwitch={switchTo}
        open={ringMode}
        onClose={ringMode ? () => ring.leaveMode() : undefined}
      />
    </Shell>
  );
}

render(<DefaultShell />);
