// Home: split screen on desktop (a fanned hand of cards that follows the pointer, menu on the right).
// Sound toggles live in the small top bar only.
import { Brass, CardFan } from "../components.tsx";
import type { SaveData } from "../../campaign/save.ts";
import { shortAddress } from "../../chain/identity.ts";

export function Home({ save, address, onSignOut, onSignIn, onOnchain, onNormal, onChallenge, onReset }: {
  save: SaveData;
  address: string | null;
  onSignOut: () => void;
  onSignIn: () => void;
  onOnchain: () => void;
  onNormal: () => void;
  onChallenge: () => void;
  onReset: () => void;
}) {
  const c = save.campaign;
  const cleared = c ? c.done.filter((id) => id !== "c" && id !== "e").length : 0;
  return (
    <div className="screen split home">
      <section className="split-art">
        <CardFan />
      </section>
      <section className="split-form">
        <div className="menu-col">
          <h2 className="form-title">Cipher</h2>
          <Brass kind="big" onClick={onNormal}>Normal Game</Brass>
          {address && <Brass kind="big" onClick={onOnchain}>On-chain Match</Brass>}
          <Brass kind="big" onClick={onChallenge}>
            {c && c.done.length > 0 ? "Challenge: Continue" : "Challenge Campaign"}
          </Brass>
          {c && c.done.length > 0 && (
            <div className="menu-note">
              Sectors {cleared}/5 · Upgrades {c.ups.length}/3 · Record {save.stats.battlesWon}W-{save.stats.battlesLost}L
            </div>
          )}
          <div className="menu-note">{address ? `Account ${shortAddress(address)}` : "Guest: offline practice"}</div>
          {address
            ? <button className="text-btn" onClick={onSignOut}>Sign out</button>
            : <button className="text-btn" onClick={onSignIn}>Sign in with Google</button>}
          <button className="text-btn" onClick={onReset}>Reset progress</button>
        </div>
      </section>
    </div>
  );
}
