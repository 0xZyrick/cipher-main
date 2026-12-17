// Home: one centred hub. A fan of cards, then the Campaign hero (the main hook, with your progress),
// then three quick tiles (Single Player Normal, Ranked, Leaderboard) and a slim Multiplayer teaser.
// Top left: your profile. Top right: settings.
import { Brass, CardFan, TableScene } from "../components.tsx";
import type { careerFor } from "../../campaign/career.ts";
import { GameIcon, IconBtn, ProfileCard } from "../hud.tsx";

export function Home({ name, portrait, address, rating, career, campaign, onSignIn, onNormal, onRanked, onChallenge, onLeaderboard, onProfile, onSettings }: {
  name: string;
  portrait: string;
  address: string | null;
  rating: number | null;
  career: ReturnType<typeof careerFor>;
  campaign: { started: boolean; cleared: number; stars: number; next: string };
  onSignIn: () => void;
  onNormal: () => void;
  onRanked: () => void;
  onChallenge: () => void;
  onLeaderboard: () => void;
  onProfile: () => void;
  onSettings: () => void;
}) {
  const { started, cleared, stars, next } = campaign;
  const pct = Math.min(100, Math.round((stars / 15) * 100));
  return (
    <TableScene className="home">
      <header className="home-top">
        <ProfileCard name={name} portrait={portrait} rating={address ? rating : null} career={career} onClick={address ? onProfile : onSignIn} />
        <IconBtn label="Settings" icon="gear" onClick={onSettings} />
      </header>
      <div className="hub">
        <CardFan />
        <section className="hero" aria-label="Campaign">
          <div className="hero-copy">
            <span className="hero-kicker">Campaign</span>
            <h2>{started ? "Back to the front" : "Take the coastline"}</h2>
            <p>
              {started
                ? `${cleared} cleared  \u00b7  \u2605 ${stars}/15${next ? `  \u00b7  Next: ${next}` : ""}`
                : "Five battles, two detours. Earn stars, grow your roster."}
            </p>
            {started && <div className="hero-bar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>}
          </div>
          <Brass kind="big" onClick={onChallenge}>{started ? "Continue" : "Start"}</Brass>
        </section>
        <div className="play-row">
          <Brass kind="alt" onClick={onNormal}><GameIcon name="helmet" size={30} />Single Player</Brass>
          <Brass kind="alt" onClick={() => (address ? onRanked() : onSignIn())}><GameIcon name="laurels" size={30} />Ranked</Brass>
          <Brass kind="alt" onClick={onLeaderboard}><GameIcon name="podium" size={30} />Leaderboard</Brass>
        </div>
        <div className="soon-strip" aria-disabled="true"><GameIcon name="friends" size={20} />Multiplayer<span>Soon</span></div>
      </div>
    </TableScene>
  );
}
