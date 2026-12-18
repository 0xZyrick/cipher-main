// Challenge campaign map: the MGRS war theatre rendered over the verified 7-node graph.
import { useLayoutEffect, useRef, useState } from "react";
import { NODES, availableNodes, leadsTo, nodeById } from "../../campaign/graph.ts";
import { upgradeMeta } from "../../campaign/upgrades.ts";
import { MISSIONS } from "../../game/missions.ts";
import { Brass, Chip, Sheet } from "../components.tsx";
import type { CampaignSave } from "../../campaign/save.ts";
import type { UpgradeId } from "../../game/types.ts";

const GLYPH: Record<string, string> = { fight: "⚔", supply: "▣", intel: "◉" };

export function MapScreen({ campaign, onOpenNode, onSupplyPick, onReconChoice, onAbandon }: {
  campaign: CampaignSave;
  onOpenNode: (id: string) => void;
  onSupplyPick: (u: UpgradeId) => void;
  onReconChoice: (peek: boolean) => void;
  onAbandon: () => void;
}) {
  const [detail, setDetail] = useState<string | null>(null);
  const [supplyOffer, setSupplyOffer] = useState<UpgradeId[] | null>(null);
  const [reconOpen, setReconOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef<Record<string, HTMLElement | null>>({});
  const [routes, setRoutes] = useState<string>("");

  useLayoutEffect(() => {
    const draw = () => {
      const box = boxRef.current;
      if (!box) return;
      const rb = box.getBoundingClientRect();
      const segs: string[] = [];
      for (const [a, bs] of Object.entries({
        a: ["b", "c"], b: ["d", "e"], c: ["e", "f"], d: ["g"], e: ["g"], f: ["g"],
      })) {
        for (const b of bs) {
          const ea = nodeRefs.current[a];
          const eb = nodeRefs.current[b];
          if (!ea || !eb) continue;
          const ra = ea.getBoundingClientRect();
          const rb2 = eb.getBoundingClientRect();
          const x1 = ra.right - rb.left;
          const y1 = ra.top + ra.height / 2 - rb.top;
          const x2 = rb2.left - rb.left;
          const y2 = rb2.top + rb2.height / 2 - rb.top;
          segs.push(`M${x1} ${y1}C${x1 + 30} ${y1} ${x2 - 30} ${y2} ${x2} ${y2}`);
        }
      }
      setRoutes(segs.join(""));
    };
    draw();
    window.addEventListener("resize", draw);
    return () => window.removeEventListener("resize", draw);
  }, [detail, supplyOffer, reconOpen]);

  const avail = availableNodes(campaign.pos, campaign.done);
  /** Why a node is closed, on the node itself: the route to it, or that its turn has passed. */
  const lockNote = (id: string): string | null => {
    const after = leadsTo(id);
    // every predecessor is behind the player and this node is not next: a side stop whose turn has passed
    if (after.length && after.every((p) => campaign.done.includes(p) || campaign.pos === p)) return "Not on this route";
    const next = after.filter((p) => !campaign.done.includes(p) && campaign.pos !== p);
    return next.length ? `Unlocks after ${next.map((p) => nodeById(p).name).join(" or ")}` : "Unlocks later in the campaign";
  };
  const openNode = (id: string) => {
    const n = nodeById(id);
    if (n.type === "supply") {
      const owned = campaign.ups;
      const pool = (["night", "vets", "signals"] as UpgradeId[]).filter((u) => !owned.includes(u));
      // shuffle with Math.random — crate order is not gameplay-critical
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      setSupplyOffer(pool.slice(0, 3));
      return;
    }
    if (n.type === "intel") {
      setReconOpen(true);
      return;
    }
    setDetail(id);
  };

  const dn = detail ? nodeById(detail) : null;
  const dm = dn?.mission ? MISSIONS[dn.mission] : null;

  return (
    <div className="screen wide" id="map-screen" style={{ display: "block" }}>
      <div className="scene-wood" aria-hidden="true" />
      <div className="scene-vignette" aria-hidden="true" />
      <h1>War theatre</h1>
      <div className="sub">
        {campaign.roster.filter((u) => u.k > 0).length
          ? "Veterans: " + campaign.roster.filter((u) => u.k > 0).map((v) => `${v.t} ${"▲".repeat(Math.min(v.k, 3))}`).join(", ")
          : "Pick your route."}
      </div>
      <div className="theatre" ref={boxRef}>
        <svg className="routes" aria-hidden="true"><path d={routes} /></svg>
        {[0, 1, 2, 3].map((tier) => (
          <div className="tier" data-tier={tier} key={tier}>
            {NODES.filter((n) => n.tier === tier).map((n) => {
              const done = campaign.done.includes(n.id);
              const now = avail.includes(n.id);
              const stars = campaign.stars[n.id] ?? 0;
              const lock = !done && !now ? lockNote(n.id) : null;
              return (
                <button
                  key={n.id}
                  className={`node${done ? " done" : ""}${now ? " now" : ""}${lock ? " locked" : ""}`}
                  disabled={!now || !!detail}
                  ref={(el) => { nodeRefs.current[n.id] = el; }}
                  onClick={() => openNode(n.id)}
                  aria-label={lock ? `${n.name}: ${lock}` : n.name}
                >
                  <span className="glyph" aria-hidden="true">{done ? "✓" : GLYPH[n.type]}</span>
                  {n.name}
                  <span className="stars" aria-label={`${stars} of 3 stars`}>
                    {[0, 1, 2].map((i) =>
                      done && i < stars && n.type === "fight"
                        ? <img key={i} src="/assets/star_gold.webp" alt="" />
                        : <span key={i} className="empty" />,
                    )}
                  </span>
                  {lock && <small className="node-lock">{lock}</small>}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <div id="node-detail">
        {dm && dn ? (
          <>
            <div className="objective"><b>{dm.name}</b> — {dm.objective}. Enemy: {dm.profileLabel}.</div>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "center" }}>
              <Brass onClick={() => onOpenNode(detail!)}>Open briefing</Brass>
              <Brass kind="alt" onClick={() => setDetail(null)}>Back</Brass>
            </div>
          </>
        ) : (
          <div className="objective">
            {campaign.done.length >= 5 && campaign.pos === "g"
              ? "Enemy command is the final node — take it and the campaign is won."
              : "Pick a highlighted node. Numbered medallions are combat missions; the Supply Drop and Recon Post are side stops. Closed nodes say what opens them."}
          </div>
        )}
      </div>

      <Sheet style={{ width: "min(94vw, 780px)" }}>
        <h3>Field roster</h3>
        <div className="roster-line">
          {campaign.roster.length === 0 && <span className="roster-chip">Fresh army — 16 cards, no veterans yet</span>}
          {campaign.roster.map((u, i) => <Chip key={i} k={u.k} label={u.t} />)}
        </div>
        {campaign.ups.length > 0 && (
          <p style={{ marginTop: 8, fontSize: 12.5 }}>
            Upgrades: {campaign.ups.map((u) => upgradeMeta(u).name).join(", ")}
          </p>
        )}
      </Sheet>

      <Brass kind="alt" onClick={onAbandon}>Abandon campaign to Home</Brass>

      {supplyOffer && (
        <dialog open style={{ maxWidth: 460 }}>
          <h2>Supply drop</h2>
          <p>Pick one permanent upgrade.</p>
          <div className="btn-row">
            {supplyOffer.length === 0 && <p className="crates-empty">The crates are empty.</p>}
            {supplyOffer.map((u) => (
              <Brass key={u} onClick={() => { setSupplyOffer(null); onSupplyPick(u); }}>
                {upgradeMeta(u).name} — {upgradeMeta(u).desc}
              </Brass>
            ))}
          </div>
        </dialog>
      )}
      {reconOpen && (
        <dialog open style={{ maxWidth: 460 }}>
          <h2>Recon post</h2>
          <div className="btn-row">
            <Brass onClick={() => { setReconOpen(false); onReconChoice(true); }}>Spot 4 enemy cards</Brass>
            <Brass onClick={() => { setReconOpen(false); onReconChoice(false); }}>Clear one hazard</Brass>
          </div>
        </dialog>
      )}
    </div>
  );
}
