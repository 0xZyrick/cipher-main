declare const __JAM__: boolean;
const JAM = typeof __JAM__ !== "undefined" && __JAM__;
import type { CSSProperties } from "react";
import { CURRENT_SEASON } from "../../rating/elo.ts";
import type { Achievement } from "../../campaign/achievements.ts";
import { ACHIEVEMENTS } from "../../campaign/achievements.ts";
import { RankStrip } from "../RankStrip.tsx";
import { CollectibleChip } from "../Collectible.tsx";
import { ToastStack } from "../Toasts.tsx";
import type { SaveToast } from "../../campaign/save.ts";
// Home: one centred hub. A fan of cards, then the Campaign hero (the main hook, with your progress),
// then three quick tiles (Single Player Normal, Ranked, Leaderboard) and a slim Multiplayer teaser.
// Top left: your profile. Top right: settings.
import { TableScene } from "../components.tsx";
import type { careerFor } from "../../campaign/career.ts";
import { GameIcon, Icon } from "../hud.tsx";

export function Home({ name, portrait, address, rating, career, campaign, achievement, achievements, toasts, onDismissToast, onSignIn, onNormal, onRanked, onChallenge, onLeaderboard, onMultiplayer, onProfile, onSettings }: {
  name: string;
  portrait: string;
  address: string | null;
  rating: number | null;
  career: ReturnType<typeof careerFor>;
  campaign: { started: boolean; cleared: number; stars: number; next: string };
  /** The newest medal, on the side of the hub. */
  achievement: Achievement | null;
  /** How many medals are earned. */
  achievements: number;
  /** Battle news waiting at the top of the hub, closed one by one. */
  toasts: SaveToast[];
  onDismissToast: (id: string) => void;
  onSignIn: () => void;
  onNormal: () => void;
  onRanked: () => void;
  onChallenge: () => void;
  onLeaderboard: () => void;
  onMultiplayer: () => void;
  onProfile: () => void;
  onSettings: () => void;
}) {
  const { started, cleared, stars, next } = campaign;

  return (
    <TableScene className="home hm">
      <header className="hm-head">
        <button className="hm-me" onClick={onProfile} title="Profile">
          <span className="hm-av" style={{ backgroundImage: `url(${portrait})` }} />
          <span className="hm-id">
            <b>{name}</b>
            <span className="hm-lv"><em>LV {career.level}</em> {career.title}</span>
            <span className="hm-bar"><i style={{ width: `${Math.round(career.pct * 100)}%` }} /></span>
            <small><img className="coin" src="/assets/ui/xp.webp" alt="" />{career.into} / {career.need} XP</small>
          </span>
        </button>
        <div className="hm-tools">
          {!JAM && <button className="hm-ic" title="Leaderboard" aria-label="Leaderboard" onClick={onLeaderboard}><GameIcon name="podium" size={26} /></button>}
          <a className="hm-ic" title="Discord" aria-label="Discord" href="https://discord.gg/2KFAhQ9Huk" target="_blank" rel="noreferrer"><svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor" aria-hidden="true"><path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" /></svg></a>
          <button className="hm-ic" title="Settings" aria-label="Settings" onClick={onSettings}><Icon d="gear" size={26} /></button>
          {!JAM && <span className="hm-count" title="Rating points"><img className="coin" src="/assets/ui/rp.webp" alt="RP" />{address && rating !== null ? rating.toLocaleString("en-US") : "—"}</span>}
          <span className="hm-count" title="Campaign stars"><b>★</b>{stars}/15</span>
          <span className="hm-count" title="Missions cleared"><b>✓</b>{cleared}</span>
        </div>
      </header>
      {toasts.length > 0 && <ToastStack toasts={toasts} onDismiss={onDismissToast} />}
      <div className="hm-main">
        <nav className="hm-menu" aria-label="Main menu">
          <button className="hm-play" onClick={onNormal}><GameIcon name="helmet" size={34} />Play<i>&rsaquo;</i></button>
          {!JAM && <button className="hm-wide" onClick={() => (address ? onRanked() : onSignIn())}><GameIcon name="laurels" size={26} />Ranked</button>}
          <button className="hm-wide" onClick={onChallenge}><GameIcon name="helmet" size={26} />Campaign</button>
          <button onClick={onProfile}><GameIcon name="laurels" size={26} />Profile</button>
          <button onClick={onSettings}><Icon d="gear" size={26} />Settings</button>
        </nav>
        <aside className="hm-side">
          <section className="hm-card">
            <span className="hm-k">Campaign</span>
            <h3>{started ? "Back to the front" : "Take the coastline"}</h3>
            <p>{started ? `${cleared} cleared · ${stars}/15 stars${next ? ` · Next: ${next}` : ""}` : "Five battles, two detours."}</p>
            {started && <div className="hm-bar"><i style={{ width: `${Math.round((stars / 15) * 100)}%` }} /></div>}
            <button className="hm-gold" onClick={onChallenge}>{started ? "Continue" : "Start"} &rsaquo;</button>
          </section>
          {!JAM && <button className="hm-card hm-rank" onClick={address ? onProfile : onSignIn} title={address ? "Your rank on the ladder" : "Sign in to play ranked"}>
            <RankStrip rating={address ? rating : null} season={CURRENT_SEASON.slice(1)} mini />
          </button>}
          {achievement && (
            <button className="hm-card hm-medal" onClick={onProfile} title="Your latest collectible">
              <span className="hm-k">Latest collectible · {achievements}/{ACHIEVEMENTS.length}</span>
              <CollectibleChip a={achievement} collected={achievements} />
            </button>
          )}
        </aside>
      </div>
      <div className="hm-boxes">
        <section className="hm-box" style={{ "--art": "url(/assets/army/mode_quick.webp)" } as CSSProperties}><div><h3>Quick match</h3><p>Jump into a match instantly</p></div><button className="hm-gold" onClick={onNormal}>Play now &rsaquo;</button></section>
        <section className="hm-box" style={{ "--art": "url(/assets/army/home.webp)", "--pos": "30% 40%" } as CSSProperties}><div><h3>Join the community</h3><p>Discuss. Share. Compete.</p></div><a className="hm-gold" href="https://discord.gg/2KFAhQ9Huk" target="_blank" rel="noreferrer">Join Discord &rsaquo;</a></section>
        {!JAM && <section className="hm-box" style={{ "--art": "url(/assets/army/mode_friend.webp)" } as CSSProperties}><div><h3>Play a friend</h3><p>Send a link, settle it on the board</p></div><button className="hm-gold" onClick={onMultiplayer}>Challenge &rsaquo;</button></section>}
      </div>
    </TableScene>
  );
}
