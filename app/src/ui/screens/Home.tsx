// Home: split screen on desktop (a fanned hand of cards that follows the pointer, menu on the right).
// Sound toggles live in the small top bar only.
import { Brass, CardFan } from "../components.tsx";
import type { SaveData } from "../../campaign/save.ts";

export function Home({ save, onNormal, onChallenge, onReset }: {
  save: SaveData;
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
          <Brass kind="big" onClick={onChallenge}>
            {c && c.done.length > 0 ? "Challenge: Continue" : "Challenge Campaign"}
          </Brass>
          {c && c.done.length > 0 && (
            <div className="menu-note">
              Sectors {cleared}/5 · Upgrades {c.ups.length}/3 · Record {save.stats.battlesWon}W-{save.stats.battlesLost}L
            </div>
          )}
          <button className="text-btn" onClick={onReset}>Reset progress</button>
        </div>
      </section>
    </div>
  );
}
