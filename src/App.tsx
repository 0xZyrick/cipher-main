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
import { Battle, type BattleHud } from "./ui/screens/Battle.tsx";
import { Leaderboard } from "./ui/screens/Leaderboard.tsx";
import { ProfilePanel } from "./ui/ProfilePanel.tsx";
import { IconBtn, SettingsModal, portraitFor } from "./ui/hud.tsx";
import { useRating } from "./rating/useRating.ts";
import { matchBot, rankFor, type BotId } from "./rating/elo.ts";
import { RankedMatch } from "./chain/rankedMatch.ts";
import { Debrief, computeStars, type DebriefData } from "./ui/screens/Debrief.tsx";
import { applyTheme, loadTheme, type Theme } from "./ui/theme.ts";
import { useSession } from "./chain/session.tsx";
import { txLink, warmUpServices } from "./chain/config.ts";
import { shortAddress } from "./chain/identity.ts";
import { humanError } from "./errors.ts";

type Screen = "boot" | "login" | "home" | "normal-setup" | "map" | "briefing" | "battle" | "debrief" | "ranked-setup" | "leaderboard";
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

interface BattleCtx {
  mode: "normal" | "challenge" | "ranked";
  bot?: { id: BotId; name: string; rating: number };
  config: BattleConfig;
  node?: string;
  remote?: RankedMatch;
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
  const [profileOpen, setProfileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installMessage, setInstallMessage] = useState<string | null>(null);
  const [installed, setInstalled] = useState(() => window.matchMedia("(display-mode: standalone)").matches);
  const myName = (save.profile.name && save.profile.name !== "Guest" ? save.profile.name : session.email?.split("@")[0] ?? "Player").split(/\s+/)[0]!.slice(0, 10);
  const rating = useRating(session.address, myName);
  const lastTrackedScreen = useRef<Screen | null>(null);
  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
      setInstallMessage("Cipher was added to your home screen.");
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  const addToHomeScreen = async () => {
    if (installed) return;
    if (!installPrompt) {
      setInstallMessage("Use your browser’s Share or menu button, then choose Add to Home Screen or Install app.");
      return;
    }
    const prompt = installPrompt;
    setInstallPrompt(null);
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      setInstallMessage(choice.outcome === "accepted" ? "Cipher is installing." : "Installation was canceled.");
    } catch (error) {
      console.error("Could not open the install prompt", error);
      setInstallMessage(humanError(error));
    }
  };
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

  // ---------- ranked: matched to the bot nearest your rating; only this mode moves the rating ----------
  const startRanked = () => {
    if (!session.address) { setScreen("login"); return; }
    const bot = matchBot(rating.player?.rating ?? 1000);
    trackEvent("battle_start", { mode: "ranked", mission_id: "coastline" });
    setCtx({
      mode: "ranked",
      bot,
      remote: new RankedMatch(session),
      snapshot: [],
      config: { mission: "coastline", profile: bot.id, upgrades: [], roster: [], seed: randSeed() },
    });
    setBattleKey((k) => k + 1);
    setScreen("battle");
  };
  /** Record a finished ranked match and show the result on the debrief. */
  const settleRanked = (victory: boolean, bot: { id: string; name: string; rating: number }, ref: string) => {
    const before = rating.player?.rating ?? 1000;
    void rating.settle(bot, victory ? "win" : "loss", ref).then((out) => {
      if (!out) return;
      setDebrief((d) => d && ({
        ...d,
        rating: { before, after: out.match.after, delta: out.match.delta, opponent: bot.name, promoted: rankFor(out.match.after).min > rankFor(before).min ? rankFor(out.match.after).name : null },
      }));
    });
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
  const finishBattle = (out: BattleOutcome, state: BattleState, txHash?: string) => {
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
    if (ctx?.mode === "ranked" && ctx.bot) settleRanked(victory, ctx.bot, txHash ?? `${ctx.config.seed.toString(36)}-${Date.now().toString(36)}`);
    setDebrief({
      victory,
      turns: out.turns,
      officersLost,
      stars,
      intelNote: out.intelNote,
      captured,
      fell,
      reason: out.reason,
      txUrl: txHash ? txLink(txHash) : undefined,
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
      // normal and ranked: another battle with a fresh seed
      if (ctx?.mode === "ranked") startRanked();
      else if (ctx) startNormal(ctx.config.mission);
    }
  };

  const redeploy = () => {
    if (!ctx) return;
    if (ctx.mode === "ranked") { startRanked(); return; }
    setCtx({ ...ctx, config: { ...ctx.config, roster: ctx.snapshot, seed: randSeed() } });
    setBattleKey((k) => k + 1);
    setScreen("battle");
  };

  const retreat = () => {
    if (ctx?.mode === "challenge") {
      setScreen("map");
    } else {
      // a guest has no home screen: leaving a match goes back to the start
      setScreen(session.address ? "home" : "login");
    }
    setCtx(null);
  };

  /** Restart the current battle from the settings menu (never in ranked). */
  const restartBattle = () => {
    if (!ctx) return;
    if (ctx.mode === "challenge") redeploy();
    else startNormal(ctx.config.mission);
  };
  /** Exit mid-battle. A ranked game left after Deploy counts as a loss. */
  const exitBattle = (started: boolean) => {
    if (ctx?.mode === "ranked" && ctx.bot && started) {
      void rating.settle(ctx.bot, "loss", `${ctx.config.seed.toString(36)}-${Date.now().toString(36)}`);
    }
    retreat();
  };
  const settingsProps = {
    sfx: save.settings.sfx, music: save.settings.music, theme, analyticsOn,
    onSfx: () => update((d) => ({ ...d, settings: { ...d.settings, sfx: !d.settings.sfx } })),
    onMusic: () => update((d) => ({ ...d, settings: { ...d.settings, music: !d.settings.music } })),
    onTheme: () => setTheme((x) => (x === "table" ? "blueprint" : "table")),
    onAnalytics: toggleAnalytics,
  };
  const battleHud: BattleHud = { name: myName, ranked: ctx?.mode === "ranked", settings: settingsProps, onRestart: restartBattle, onExit: exitBattle };

  // ---------- boot flow ----------
  if (screen === "boot") return <Boot onDone={() => setScreen("login")} />;

  return (
    <>
      {(screen === "normal-setup" || screen === "map" || screen === "briefing" || screen === "ranked-setup") && (
        <nav className="topnav" aria-label="Game controls">
          <IconBtn label="Settings" icon="gear" onClick={() => setSettingsOpen(true)} />
        </nav>
      )}

      {screen === "login" && (
        <Login
          onInstall={() => void addToHomeScreen()}
          installMessage={installMessage}
          installed={installed}
          onEnter={(guest, name, wallet) => {
            trackEvent("login_complete", { method: guest ? "guest" : "account" });
            update((d) => ({
              ...d,
              profile: { ...d.profile, guest, name, signedIn: true, wallet },
            }));
            // guests go straight to deploy; accounts land on the home screen
            if (guest) startNormal("coastline");
            else setScreen("home");
          }}
        />
      )}

      {screen === "home" && (
        <Home
          name={myName}
          portrait={portraitFor(myName, "")}
          address={session.address}
          rating={rating.player?.rating ?? null}
          onRanked={() => setScreen("ranked-setup")}
          onProfile={() => setProfileOpen(true)}
          onSettings={() => setSettingsOpen(true)}
          onInstall={() => void addToHomeScreen()}
          installMessage={installMessage}
          installed={installed}
          onSignIn={() => setScreen("login")}
          onNormal={() => setScreen("normal-setup")}
          onChallenge={startCampaign}
          onLeaderboard={() => setScreen("leaderboard")}
        />
      )}

      {screen === "leaderboard" && <Leaderboard me={rating.player} onBack={() => setScreen("home")} />}
      {profileOpen && rating.player && <ProfilePanel player={rating.player} portrait={portraitFor(myName, "")} onClose={() => setProfileOpen(false)} />}
      {settingsOpen && (
        <SettingsModal
          {...settingsProps}
          extra={{
            account: session.address ? shortAddress(session.address) : "Guest",
            record: `${save.stats.battlesWon}W-${save.stats.battlesLost}L`,
            signedIn: !!session.address,
            onSignOut: () => { void session.logout(); setScreen("login"); },
            onSignIn: () => setScreen("login"),
            onReset: () => { wipeSave(); update(() => freshSave()); setScreen("home"); },
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {screen === "normal-setup" && (
        <NormalSetup onPick={startNormal} onBack={() => setScreen("home")} />
      )}

      {screen === "ranked-setup" && (
        <NormalSetup only="coastline" onPick={startRanked} onBack={() => setScreen("home")} />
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
          hud={battleHud}
          remote={ctx.remote}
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
          guest={!session.address}
        />
      )}
    </>
  );
}
