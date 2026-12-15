// App: the screen spine — Boot → Login → Home → Normal / Challenge (D1).
import { useCallback, useEffect, useRef, useState } from "react";
import { sound } from "./audio/sound.ts";
import { isAnalyticsEnabled, setAnalyticsEnabled, trackEvent, trackScreenView } from "./analytics/index.ts";
import { loadSave, persistSave, freshSave, wipeSave, type SaveData } from "./campaign/save.ts";
import { availableNodes, nodeById } from "./campaign/graph.ts";
import { MISSIONS } from "./game/missions.ts";
import { type BattleOutcome } from "./game/engine.ts";
import type { BattleConfig, BattleState, MissionId, RosterUnit, UpgradeId } from "./game/types.ts";
import { Boot } from "./ui/screens/Boot.tsx";
import { Login } from "./ui/screens/Login.tsx";
import { Home } from "./ui/screens/Home.tsx";
import { NormalSetup } from "./ui/screens/NormalSetup.tsx";
import { MapScreen } from "./ui/screens/MapScreen.tsx";
import { Briefing } from "./ui/screens/Briefing.tsx";
import { Battle } from "./ui/screens/Battle.tsx";
import { OnchainBattle } from "./ui/screens/OnchainBattle.tsx";
import { Debrief, computeStars, type DebriefData } from "./ui/screens/Debrief.tsx";
import { applyTheme, loadTheme, type Theme } from "./ui/theme.ts";
import { useSession } from "./chain/session.tsx";
import { warmUpServices } from "./chain/config.ts";

type Screen = "boot" | "login" | "home" | "normal-setup" | "map" | "briefing" | "battle" | "debrief" | "onchain";

interface BattleCtx {
  mode: "normal" | "challenge";
  config: BattleConfig;
  node?: string;
  snapshot: RosterUnit[];
  tutorial?: boolean;
}

export function App() {
  const session = useSession();
  const [save, setSave] = useState<SaveData>(() => loadSave());
  const [screen, setScreen] = useState<Screen>("boot");
  const [ctx, setCtx] = useState<BattleCtx | null>(null);
  const [debrief, setDebrief] = useState<DebriefData | null>(null);
  const [battleKey, setBattleKey] = useState(0);
  const [isFinalNode, setIsFinalNode] = useState(false);
  const [theme, setTheme] = useState<Theme>(() => loadTheme());
  const [analyticsOn, setAnalyticsOn] = useState(isAnalyticsEnabled);
  const lastTrackedScreen = useRef<Screen | null>(null);
  useEffect(() => applyTheme(theme), [theme]);
  useEffect(() => {
    if (lastTrackedScreen.current === screen) return;
    lastTrackedScreen.current = screen;
    trackScreenView(screen);
  }, [screen]);
  // Wake the Render backends now, and again when the tab comes back, so On-chain Match starts fast.
  useEffect(() => {
    warmUpServices();
    const onVisible = () => { if (document.visibilityState === "visible") warmUpServices(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  const update = useCallback((fn: (d: SaveData) => SaveData) => {
    setSave((prev) => {
      const next = fn({ ...prev, profile: { ...prev.profile }, settings: { ...prev.settings }, stats: { ...prev.stats } });
      persistSave(next);
      return next;
    });
  }, []);

  // audio settings follow the save
  useEffect(() => {
    sound.setSfx(save.settings.sfx);
    sound.setMusic(save.settings.music);
  }, [save.settings]);
  useEffect(() => {
    const start = () => sound.startMusic();
    window.addEventListener("pointerdown", start, { once: true });
    return () => window.removeEventListener("pointerdown", start);
  }, []);

  const randSeed = () => (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
  const toggleAnalytics = () => setAnalyticsOn(setAnalyticsEnabled(!analyticsOn));

  // ---------- normal mode ----------
  const startNormal = (m: MissionId) => {
    trackEvent("battle_start", { mode: "normal", mission_id: m });
    setCtx({
      mode: "normal",
      snapshot: [],
      config: {
        mission: m,
        profile: MISSIONS[m].profile,
        upgrades: [],
        roster: [],
        seed: randSeed(),
      },
    });
    setBattleKey((k) => k + 1);
    setScreen("battle");
  };

  // ---------- challenge campaign ----------
  const startCampaign = () => {
    trackEvent("campaign_open");
    if (!save.campaign) {
      update((d) => ({
        ...d,
        campaign: { pos: null, done: [], ups: [], roster: [], stars: {}, nodeStartSnapshot: null, seed: randSeed(), routeHistory: [], reconPending: false, clearPending: false },
      }));
    }
    setScreen("map");
  };

  const openNode = (id: string) => {
    const n = nodeById(id);
    const c = save.campaign!;
    if (n.type === "fight" && n.mission) {
      const roster: RosterUnit[] = c.roster;
      update((d) => ({
        ...d,
        campaign: d.campaign ? { ...d.campaign, nodeStartSnapshot: roster.map((u) => ({ ...u })) } : d.campaign,
      }));
      setCtx({
        mode: "challenge",
        node: id,
        snapshot: roster.map((u) => ({ ...u })),
        config: {
          mission: n.mission,
          profile: MISSIONS[n.mission].profile,
          upgrades: [...c.ups],
          roster,
          seed: (c.seed + c.done.length * 7919) >>> 0,
          recon: c.reconPending,
          clearHazards: c.clearPending,
        },
      });
      // consume the recon perks
      if (c.reconPending || c.clearPending) {
        update((d) => ({
          ...d,
          campaign: d.campaign ? { ...d.campaign, reconPending: false, clearPending: false } : d.campaign,
        }));
      }
      setBattleKey((k) => k + 1);
      setScreen("briefing");
    }
  };

  const deployFromBriefing = () => {
    if (ctx) trackEvent("battle_start", { mode: "challenge", mission_id: ctx.config.mission });
    setScreen("battle");
  };

  const supplyPick = (u: UpgradeId) => {
    const avail = availableNodes(save.campaign?.pos ?? null, save.campaign?.done ?? []);
    const nodeId = avail.find((n) => nodeById(n).type === "supply");
    if (!nodeId) return;
    update((d) => ({
      ...d,
      campaign: d.campaign
        ? { ...d.campaign, ups: [...d.campaign.ups, u], done: [...d.campaign.done, nodeId], pos: nodeId }
        : d.campaign,
    }));
  };

  const reconChoice = (peek: boolean) => {
    const avail = availableNodes(save.campaign?.pos ?? null, save.campaign?.done ?? []);
    const nodeId = avail.find((n) => nodeById(n).type === "intel");
    if (!nodeId) return;
    update((d) => ({
      ...d,
      campaign: d.campaign
        ? {
            ...d.campaign,
            done: [...d.campaign.done, nodeId],
            pos: nodeId,
            reconPending: peek,
            clearPending: !peek,
          }
        : d.campaign,
    }));
  };

  // ---------- battle end ----------
  const finishBattle = (out: BattleOutcome, state: BattleState) => {
    const { stars, officersLost } = computeStars(state);
    trackEvent("battle_end", {
      mode: ctx?.mode ?? "normal",
      mission_id: state.mission,
      victory: out.victory,
      turns: out.turns,
      stars,
    });
    const captured = state.lost.filter((p) => p.side === 0).length;
    const fell = state.lost.filter((p) => p.side === 1).length;
    const victory = out.victory;
    setIsFinalNode(!!ctx?.node && nodeById(ctx.node).final === true && victory);
    setDebrief({
      victory,
      turns: out.turns,
      officersLost,
      stars,
      intelNote: out.intelNote,
      captured,
      fell,
      reason: out.reason,
    });
    update((d) => ({
      ...d,
      stats: { ...d.stats, battlesWon: d.stats.battlesWon + (victory ? 1 : 0), battlesLost: d.stats.battlesLost + (victory ? 0 : 1) },
    }));
    if (ctx?.mode === "challenge" && ctx.node) {
      const node = ctx.node;
      update((d) => {
        if (!d.campaign) return d;
        return {
          ...d,
          campaign: {
            ...d.campaign,
            // victory carries the survivors home; defeat keeps the permanent losses (D6),
            // while "Re-Deploy Forces" plays on from the node-start snapshot
            roster: out.survivors,
            stars: victory
              ? { ...d.campaign.stars, [node]: Math.max(d.campaign.stars[node] ?? 0, stars) }
              : d.campaign.stars,
          },
        };
      });
    }
    setScreen("debrief");
  };

  const afterVictory = () => {
    if (ctx?.mode === "challenge" && ctx.node) {
      const node = ctx.node;
      const n = nodeById(node);
      update((d) => {
        if (!d.campaign) return d;
        if (n.final) {
          // campaign won: everything resets (verified prototype behavior)
          return {
            ...d,
            campaign: { pos: null, done: [], ups: [], roster: [], stars: {}, nodeStartSnapshot: null, seed: randSeed(), routeHistory: [], reconPending: false, clearPending: false },
          };
        }
        return {
          ...d,
          campaign: { ...d.campaign, done: [...d.campaign.done, node], pos: node },
        };
      });
      if (n.final) {
        trackEvent("campaign_complete");
        setScreen("home");
        setCtx(null);
        return;
      }
      setScreen("map");
    } else {
      // normal mode: play the same mission again with a fresh seed
      if (ctx) startNormal(ctx.config.mission);
    }
  };

  const redeploy = () => {
    if (!ctx) return;
    setCtx({ ...ctx, config: { ...ctx.config, roster: ctx.snapshot, seed: randSeed() } });
    setBattleKey((k) => k + 1);
    setScreen("battle");
  };

  const retreat = () => {
    if (ctx?.mode === "challenge") {
      setScreen("map");
    } else {
      setScreen("home");
    }
    setCtx(null);
  };

  // ---------- boot flow ----------
  if (screen === "boot") return <Boot onDone={() => setScreen("login")} />;

  return (
    <>
      <nav className="topnav" aria-label="Game controls">
        {screen !== "debrief" && (
          <>
            <button className="brass" title="Sound" onClick={() => update((d) => ({ ...d, settings: { ...d.settings, sfx: !d.settings.sfx } }))}>
              {save.settings.sfx ? "♪" : "✕♪"}
            </button>
            <button className="brass" title="Music" onClick={() => update((d) => ({ ...d, settings: { ...d.settings, music: !d.settings.music } }))}>
              {save.settings.music ? "♫" : "✕♫"}
            </button>
            <button className="brass" title="Switch theme" onClick={() => setTheme((t) => (t === "table" ? "blueprint" : "table"))}>
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M7 1.5a5.5 5.5 0 0 1 0 11z" fill="currentColor" /></svg>
            </button>
            <button className="brass" title="Main menu" onClick={() => setScreen("home")}>⌂</button>
          </>
        )}
        <button
          className="brass"
          title={analyticsOn ? "Analytics enabled — click to opt out" : "Analytics disabled — click to opt in"}
          aria-label={analyticsOn ? "Turn off analytics" : "Turn on analytics"}
          aria-pressed={analyticsOn}
          onClick={toggleAnalytics}
        >
          {analyticsOn ? "A" : "A×"}
        </button>
      </nav>

      {screen === "login" && (
        <Login
          onEnter={(guest, name, wallet) => {
            trackEvent("login_complete", { method: guest ? "guest" : "account" });
            update((d) => ({
              ...d,
              profile: { ...d.profile, guest, name, signedIn: true, wallet },
            }));
            setScreen("home");
          }}
        />
      )}

      {screen === "home" && (
        <Home
          save={save}
          address={session.address}
          onSignOut={() => {
            void session.logout();
            setScreen("login");
          }}
          onSignIn={() => setScreen("login")}
          onOnchain={() => setScreen("onchain")}
          onNormal={() => setScreen("normal-setup")}
          onChallenge={startCampaign}
          onReset={() => {
            wipeSave();
            update(() => freshSave());
            setScreen("home");
          }}
        />
      )}

      {screen === "onchain" && <OnchainBattle onExit={() => setScreen("home")} />}

      {screen === "normal-setup" && (
        <NormalSetup onPick={startNormal} onBack={() => setScreen("home")} />
      )}

      {screen === "map" && save.campaign && (
        <MapScreen
          campaign={save.campaign}
          onOpenNode={openNode}
          onSupplyPick={supplyPick}
          onReconChoice={reconChoice}
          onAbandon={() => {
            trackEvent("campaign_abandon");
            setScreen("home");
          }}
        />
      )}

      {screen === "briefing" && ctx && ctx.config.mission && (
        <Briefing
          mission={ctx.config.mission}
          profileLabel={MISSIONS[ctx.config.mission].profileLabel}
          roster={ctx.config.roster}
          ups={ctx.config.upgrades}
          tutorial={ctx.tutorial}
          onDeploy={deployFromBriefing}
          onBack={() => setScreen("map")}
        />
      )}

      {screen === "battle" && ctx && (
        <Battle
          key={battleKey}
          config={ctx.config}
          tutorial={ctx.tutorial}
          onEnd={finishBattle}
        />
      )}

      {screen === "debrief" && debrief && (
        <Debrief
          data={debrief}
          mode={ctx?.mode ?? "normal"}
          isFinal={isFinalNode}
          onContinue={afterVictory}
          onRedeploy={redeploy}
          onRetreat={retreat}
        />
      )}
    </>
  );
}
