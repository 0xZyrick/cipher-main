// Home: one centred hub. A fan of cards on top, the two play modes (Single Player live, Multiplayer muted), then the extras.
// Top left: your profile with the portrait from the match table. Top right: settings.
import { Brass, CardFan, TableScene } from "../components.tsx";
import { GameIcon, IconBtn, ProfileCard } from "../hud.tsx";
import type { GiName } from "../gi.ts";

function Mode({ icon, title, muted, normal, ranked }: { icon: GiName; title: string; muted?: boolean; normal: () => void; ranked: () => void }) {
  return (
    <section className={`mode${muted ? " muted" : ""}`} aria-label={title} aria-disabled={muted}>
      <GameIcon name={icon} size={64} className="mode-ico" />
      <h2>{title}</h2>
      <div className="mode-btns">
        <Brass kind="alt" onClick={normal} disabled={muted}><GameIcon name="swords" size={22} />Normal</Brass>
        <Brass kind="alt" onClick={ranked} disabled={muted}><GameIcon name="laurels" size={22} />Ranked</Brass>
      </div>
      {muted && <span className="mode-soon">Soon</span>}
    </section>
  );
}

export function Home({ name, portrait, address, rating, onSignIn, onNormal, onRanked, onChallenge, onLeaderboard, onProfile, onSettings, onInstall, installMessage, installed }: {
  name: string;
  portrait: string;
  address: string | null;
  rating: number | null;
  onSignIn: () => void;
  onNormal: () => void;
  onRanked: () => void;
  onChallenge: () => void;
  onLeaderboard: () => void;
  onProfile: () => void;
  onSettings: () => void;
  onInstall: () => void;
  installMessage: string | null;
  installed: boolean;
}) {
  const none = () => {};
  return (
    <TableScene className="home">
      <header className="home-top">
        <ProfileCard name={name} portrait={portrait} rating={address ? rating : null} onClick={address ? onProfile : onSignIn} />
        <IconBtn label="Settings" icon="gear" onClick={onSettings} />
      </header>
      <div className="hub">
        <CardFan />
        <div className="modes">
          <Mode icon="helmet" title="Single Player" normal={onNormal} ranked={() => (address ? onRanked() : onSignIn())} />
          <Mode icon="friends" title="Multiplayer" muted normal={none} ranked={none} />
        </div>
        <div className="hub-row">
          <Brass kind="alt" onClick={onChallenge}><GameIcon name="map" size={26} />Campaign</Brass>
          <Brass kind="alt" onClick={onLeaderboard}><GameIcon name="podium" size={26} />Leaderboard</Brass>
        </div>
        <Brass kind="alt" onClick={onInstall} disabled={installed}>{installed ? "Already installed" : "Add to Home Screen"}</Brass>
        {installMessage && <p className="menu-note" role="status">{installMessage}</p>}
      </div>
    </TableScene>
  );
}
