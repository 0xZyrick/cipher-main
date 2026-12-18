// App: the screen spine — Boot → Login → Home → Normal / Challenge (D1).
import { setXmasOff, xmasInSeason, xmasOn } from "./ui/xmas.ts";
import { useCallback, useEffect, useRef, useState } from "react";
import { sound } from "./audio/sound.ts";
import { isAnalyticsEnabled, setAnalyticsEnabled, trackEvent, trackScreenView } from "./analytics/index.ts";
import { loadSave, persistSave, freshSave, wipeSave, type SaveData, type SaveToast } from "./campaign/save.ts";
import { availableNodes, EDGES, nodeById } from "./campaign/graph.ts";
import { newUnlocks, perksFor } from "./campaign/rewards.ts";
import { careerFor, xpForBattle } from "./campaign/career.ts";
import { MISSIONS, TURN_LIMITS } from "./game/missions.ts";
import { type BattleOutcome } from "./game/engine.ts";
import type { BattleConfig, BattleState, MissionId, RosterUnit, UpgradeId } from "./game/types.ts";
import { Boot } from "./ui/screens/Boot.tsx";
import { Login } from "./ui/screens/Login.tsx";
import { Ambient } from "./ui/Ambient.tsx";
import { Home } from "./ui/screens/Home.tsx";
import { NormalSetup } from "./ui/screens/NormalSetup.tsx";
import { MapScreen } from "./ui/screens/MapScreen.tsx";
import { Briefing } from "./ui/screens/Briefing.tsx";
import { Battle, type BattleHud } from "./ui/screens/Battle.tsx";
import { Leaderboard } from "./ui/screens/Leaderboard.tsx";
import { Duel } from "./ui/screens/Duel.tsx";
import { inviteFromHash } from "./chain/duelChain.ts";
import { ProfilePanel } from "./ui/ProfilePanel.tsx";
import { IconBtn, SettingsModal, portraitFor } from "./ui/hud.tsx";
import { useRating } from "./rating/useRating.ts";
import { linkGuest } from "./chain/guest.ts";
import { matchBot, rankFor, type BotId } from "./rating/elo.ts";
import { RankedMatch } from "./chain/rankedMatch.ts";
import { Debrief, computeStars, type ChainState, type DebriefData } from "./ui/screens/Debrief.tsx";
import { achievementsOf, applyBattle, freshAchievements, lastEarned, seededAchievements, ACH_XP, type Achievement, type AchievementRecord } from "./campaign/achievements.ts";
import { getSkin, saveSkin } from "./ui/skin.ts";
import { applyTheme, loadTheme, type Theme } from "./ui/theme.ts";
import { useSession } from "./chain/session.tsx";
import { chainReady, txLink, warmUpServices } from "./chain/config.ts";
import { shortAddress } from "./chain/identity.ts";
import { humanError, safeError } from "./errors.ts";

type Screen = "boot" | "login" | "home" | "normal-setup" | "map" | "briefing" | "battle" | "debrief" | "ranked-setup" | "leaderboard" | "duel";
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
  /** Starknet recording the result that is already on screen. */
  const [chain, setChain] = useState<{ state: ChainState; note: string | null }>({ state: "none", note: null });
  const settleJob = useRef<object | null>(null);
  const settleFn = useRef<(() => Promise<string | undefined>) | null>(null);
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
  /** The leaderboard shows a chosen name, or else a short address. */
  const publicName = myName === "Commander" || myName === "Guest" ? undefined : myName;
  const rating = useRating(session.address, myName);
  const refreshRating = rating.refresh;
  // a guest who signs in keeps their matches: link them onchain
  useEffect(() => {
    if (session.address && chainReady()) void linkGuest(session.address).catch((e) => console.error("Could not link the guest matches", e));
  }, [session.address]);
  // a forfeit is recorded while the player is already leaving, so reread on the way back
  useEffect(() => { if (screen === "home" || screen === "leaderboard") void refreshRating(); }, [screen, refreshRating]);
  // an invite link (#duel=12:0x...) takes a signed-in player straight to that duel
  useEffect(() => { if (screen === "home" && session.address && inviteFromHash()) setScreen("duel"); }, [screen, session.address]);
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

  // Menu music outside a match, the quiet bed during one; the ambient scene motion follows the Animations setting.
  useEffect(() => { if (screen === "briefing") sound.voice("briefing", 400); }, [screen]);
  useEffect(() => { sound.setScene(screen === "battle" || screen === "duel" ? "play" : "menu"); }, [screen]);
  useEffect(() => { document.documentElement.dataset.anim = save.settings.anim === false ? "off" : "on"; }, [save.settings.anim]);

  const perks = perksFor(save.career?.xp ?? 0);
  useEffect(() => { document.body.dataset.table = perks.table; }, [perks.table]);

  const [festiveOff, setFestiveOff] = useState(() => !xmasOn());
  const [skin, setSkin] = useState(getSkin);
  const festive = !festiveOff;
  useEffect(() => { document.body.toggleAttribute("data-xmas", festive); }, [festive]);

  const randSeed = () => (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
  const toggleAnalytics = () => setAnalyticsOn(setAnalyticsEnabled(!analyticsOn));

  // ---------- normal mode ----------
  const startNormal = (m: MissionId) => {
    trackEvent("battle_start", { mode: "normal", mission_id: m });
    // All five missions are on the contract now: they are played onchain, without perks, gifts or orders
    const onchain = chainReady();
    setCtx({
      mode: "normal",
      tutorial: !save.career?.xp,
      snapshot: [],
      remote: onchain ? new RankedMatch(session, { ranked: false, guest: !session.address, name: publicName, mission: m }) : undefined,
      config: onchain ? { mission: m, profile: MISSIONS[m].profile, upgrades: [], roster: [], seed: randSeed() } : {
        mission: m,
        profile: MISSIONS[m].profile,
        upgrades: perks.vets ? ["vets"] : [],
        gifts: festive,
        cp: perks.cp,
        peek: perks.peek,
        roster: [],
        seed: randSeed(),
      },
    });
    setBattleKey((k) => k + 1);
    setScreen("battle");
  };

  // ---------- ranked: matched to the bot nearest your rating; only this mode moves the rating ----------
  /** Every battleground is open to ranked: the chosen one is sent with the match. */
  const startRanked = (m: MissionId = "coastline") => {
    if (!session.address) { setScreen("login"); return; }
    const bot = matchBot(rating.player?.rating ?? 1000);
    trackEvent("battle_start", { mode: "ranked", mission_id: m });
    setCtx({
      mode: "ranked",
      bot,
      remote: new RankedMatch(session, { ranked: true, name: publicName, mission: m }),
      snapshot: [],
      config: { mission: m, profile: MISSIONS[m].profile, upgrades: [], roster: [], seed: randSeed() },
    });
    setBattleKey((k) => k + 1);
    setScreen("battle");
  };
  /** Read the rating the contract wrote, once the result is recorded. */
  const settleRanked = (bot: { name: string }) => {
    const before = rating.player?.rating ?? 1000;
    // the contract has already rated the match: read what it wrote
    void rating.refresh().then((p) => {
      if (!p) return;
      setDebrief((d) => d && ({
        ...d,
        rating: { before, after: p.rating, delta: p.rating - before, opponent: bot.name, promoted: rankFor(p.rating).min > rankFor(before).min ? rankFor(p.rating).name : null },
      }));
    });
  };

  /**
   * Record the result on Starknet while the player already looks at it. The report waits for the confirm;
   * the replay does not. `settle` can be retried, so a failed attempt is simply run again.
   */
  const recordResult = (settle: () => Promise<string | undefined>, ranked: boolean, bot?: { name: string }) => {
    const job = {};
    settleJob.current = job;
    settleFn.current = settle;
    setChain({ state: "saving", note: null });
    void settle()
      .then((tx) => {
        if (settleJob.current !== job) return;
        setChain({ state: "done", note: null });
        if (tx) setDebrief((d) => (d ? { ...d, txUrl: txLink(tx) } : d));
        if (ranked && bot) settleRanked(bot);
      })
      .catch((e) => {
        console.error("Could not record the result", e);
        if (settleJob.current !== job) return;
        setChain({ state: "failed", note: safeError(e) });
      });
  };
  const retryResult = () => { if (settleFn.current) recordResult(settleFn.current, (ctx?.mode ?? "normal") === "ranked", ctx?.bot); };

  // ---------- achievements ----------
  /** Medals so far. A player from before medals existed starts with their battles counted. */
  const achRecord: AchievementRecord = save.achievements ?? achievementsOf(save.stats.battlesWon + save.stats.battlesLost > 0 ? seededAchievements(save.stats.battlesWon, save.stats.battlesLost) : freshAchievements());
  /** Fold one finished match in. Returns the medal to celebrate, and how many wait behind it. */
  const medalFor = (mark: { victory: boolean; ranked: boolean; clean: boolean; turns: number }): { medal: Achievement | null; queued: number; earned: string[] } => {
    const { record, celebrated } = applyBattle(achRecord, mark);
    update((d) => ({ ...d, achievements: record }));
    return { medal: celebrated, queued: record.pending.length, earned: record.earned };
  };
  /** A finished duel counts as a match too; its medal is shown on the result sheet. */
  const duelMedal = (won: boolean): Achievement | null => {
    const { medal } = medalFor({ victory: won, ranked: false, clean: false, turns: 99 });
    // the duel's collectible folds its XP into the career here, where the duel's own result is recorded
    update((d) => ({
      ...d,
      stats: { ...d.stats, battlesWon: d.stats.battlesWon + (won ? 1 : 0), battlesLost: d.stats.battlesLost + (won ? 0 : 1) },
      ...(medal
        ? {
            career: { xp: (d.career?.xp ?? 0) + ACH_XP },
            toasts: [...(d.toasts ?? []), { id: `xp-${Date.now()}`, title: `+${ACH_XP} XP`, text: `Collectible: ${medal.name}` }].slice(-3),
          }
        : {}),
    }));
    return medal;
  };

  /** A closed toast never comes back. */
  const dismissToast = (id: string) => update((d) => ({ ...d, toasts: (d.toasts ?? []).filter((t) => t.id !== id) }));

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
        tutorial: !save.career?.xp,
        node: id,
        snapshot: roster.map((u) => ({ ...u })),
        config: {
          mission: n.mission,
          profile: MISSIONS[n.mission].profile,
          upgrades: perks.vets ? [...c.ups, "vets"] : [...c.ups],
          gifts: festive,
          cp: perks.cp,
          peek: perks.peek,
          roster,
          seed: (c.seed + c.done.length * 7919) >>> 0,
          limit: TURN_LIMITS[n.mission],
          short: n.mission === "coastline" && c.done.length === 0,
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
  /** Called the moment the battle is over. `settle` records it on Starknet underneath, while the result is already up. */
  const finishBattle = (out: BattleOutcome, state: BattleState, _txHash?: string, settle?: () => Promise<string | undefined>) => {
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
    const mode = ctx?.mode ?? "normal";
    setIsFinalNode(!!ctx?.node && nodeById(ctx.node).final === true && victory);
    const PLACES: Record<string, string> = { coastline: "Coastline", railyard: "Rail Yard", nightstorm: "Night Storm", extraction: "Extraction", enemycommand: "Enemy Command" };
    const nextIds = ctx?.mode === "challenge" && ctx.node ? EDGES[ctx.node] ?? [] : [];
    const xp = xpForBattle({ victory, stars, mode, final: !!ctx?.node && nodeById(ctx.node).final === true });
    const xpBefore = save.career?.xp ?? 0;
    // the first match earns its medal win or lose; the next ones follow, one celebration per battle
    const { medal, queued, earned } = medalFor({ victory, ranked: mode === "ranked", clean: !officersLost, turns: out.turns });
    // the collectible's XP lands with the battle's own, as its own line on the report
    const xpLines: [string, number][] = medal ? [...xp.lines, [`Collectible: ${medal.name}`, ACH_XP]] : xp.lines;
    const xpTotal = xp.total + (medal ? ACH_XP : 0);
    // the battle's news slides down on the home screen: what the XP was and what the rank unlocked
    const toasts: SaveToast[] = [
      { id: `xp-${Date.now()}`, title: `+${xpTotal} XP`, text: xpLines.map(([k, v]) => `${k} +${v}`).join(" · ") },
      ...newUnlocks(xpBefore, xpBefore + xpTotal).map((r) => ({ id: `un-${r.name}-${Date.now()}`, title: `Unlocked: ${r.name}`, text: r.text })),
    ];
    update((d) => ({
      ...d,
      career: { xp: (d.career?.xp ?? 0) + xpTotal },
      stats: { ...d.stats, battlesWon: d.stats.battlesWon + (victory ? 1 : 0), battlesLost: d.stats.battlesLost + (victory ? 0 : 1) },
      toasts: [...(d.toasts ?? []), ...toasts].slice(-3),
    }));
    setDebrief({
      career: { before: xpBefore, after: xpBefore + xpTotal, lines: xpLines },
      place: PLACES[state.mission],
      log: out.log,
      unlocked: newUnlocks(xpBefore, xpBefore + xpTotal),
      next: victory && nextIds.length ? nextIds.map((id) => nodeById(id).name).join(" or ") : undefined,
      victory,
      turns: out.turns,
      officersLost,
      stars,
      intelNote: out.intelNote,
      captured,
      fell,
      reason: out.reason,
      achievement: medal ?? undefined,
      queued,
      collection: earned,
      skin,
    });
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
    // the result is on screen; Starknet records it underneath, and the report waits for that
    if (settle) recordResult(settle, mode === "ranked", ctx?.bot);
    else setChain({ state: "none", note: null });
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
      // normal and ranked: another battle with a fresh seed, on the same battleground
      if (ctx?.mode === "ranked") startRanked(ctx.config.mission);
      else if (ctx) startNormal(ctx.config.mission);
    }
  };

  const redeploy = () => {
    if (!ctx) return;
    if (ctx.mode === "ranked") { startRanked(ctx.config.mission); return; }
    if (ctx.mode === "normal") { startNormal(ctx.config.mission); return; }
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
  /** Exit mid-battle. The contract counts a ranked game left after Deploy as a loss. */
  const exitBattle = (_started: boolean) => {
    retreat();
  };
  const settingsProps = {
    sfx: save.settings.sfx, music: save.settings.music, anim: save.settings.anim !== false, theme, analyticsOn,
    onInstall: () => void addToHomeScreen(), installMessage, installed,
    onSfx: () => update((d) => ({ ...d, settings: { ...d.settings, sfx: !d.settings.sfx } })),
    onMusic: () => update((d) => ({ ...d, settings: { ...d.settings, music: !d.settings.music } })),
    onAnim: () => update((d) => ({ ...d, settings: { ...d.settings, anim: d.settings.anim === false } })),
    onTheme: () => setTheme((x) => (x === "table" ? "blueprint" : "table")),
    onAnalytics: toggleAnalytics,
    skin, festive,
    onSkin: () => { const next = skin === "army" ? "animals" : "army"; saveSkin(next); setSkin(next); },
    onFestive: () => { setXmasOff(!festiveOff); setFestiveOff(!festiveOff); },
  };
  const battleHud: BattleHud = {
    name: myName, ranked: ctx?.mode === "ranked", settings: settingsProps, onRestart: restartBattle, onExit: exitBattle,
    onStopped: () => { setCtx(null); setScreen("ranked-setup"); },
  };

  // ---------- boot flow ----------
  if (screen === "boot") return <Boot onDone={() => setScreen("login")} />;

  return (
    <>
      {screen !== "battle" && screen !== "duel" && screen !== "login" && <Ambient />}
      {(screen === "normal-setup" || screen === "map" || screen === "briefing" || screen === "ranked-setup") && (
        <nav className="topnav" aria-label="Game controls">
          <IconBtn label="Settings" icon="gear" onClick={() => setSettingsOpen(true)} />
        </nav>
      )}

      {screen === "login" && (
        <Login
          onEnter={(guest, name, account) => {
            trackEvent("login_complete", { method: guest ? "guest" : "account" });
            update((d) => ({
              ...d,
              profile: { ...d.profile, guest, name, signedIn: true, account },
            }));
            // guests go straight to deploy; accounts land on the home screen
            if (guest) startNormal("coastline");
            else setScreen("home");
          }}
        />
      )}

      {screen === "home" && xmasInSeason() && (
        <button className="xmas-toggle" onClick={() => { setXmasOff(!festiveOff); setFestiveOff(!festiveOff); }}>Holiday theme: {festiveOff ? "off" : "on"}</button>
      )}
      {screen === "home" && (
        <Home
          name={myName}
          portrait={portraitFor(myName, "")}
          address={session.address}
          rating={rating.player?.rating ?? null}
          career={careerFor(save.career?.xp ?? 0)}
          campaign={{ started: !!save.campaign, cleared: save.campaign?.done.length ?? 0, stars: Object.values(save.campaign?.stars ?? {}).reduce((a, b) => a + b, 0), next: save.campaign ? availableNodes(save.campaign.pos, save.campaign.done).map((id) => nodeById(id).name).join(" or ") : "" }}
          achievement={lastEarned(achRecord)}
          achievements={achRecord.earned.length}
          toasts={save.toasts ?? []}
          onDismissToast={dismissToast}
          onRanked={() => setScreen("ranked-setup")}
          onProfile={() => setProfileOpen(true)}
          onSettings={() => setSettingsOpen(true)}
          onSignIn={() => setScreen("login")}
          onNormal={() => setScreen("normal-setup")}
          onChallenge={startCampaign}
          onLeaderboard={() => setScreen("leaderboard")}
          onMultiplayer={() => (session.address ? setScreen("duel") : setScreen("login"))}
        />
      )}

      {screen === "duel" && <Duel collection={achRecord.earned} onResult={duelMedal} onExit={() => { if (window.location.hash.startsWith("#duel=")) history.replaceState(null, "", window.location.pathname); setScreen("home"); }} />}
      {screen === "leaderboard" && <Leaderboard me={rating.player} onBack={() => setScreen("home")} />}
      {profileOpen && (
        <ProfilePanel
          player={rating.player}
          portrait={portraitFor(myName, "")}
          name={myName}
          record={{ won: save.stats.battlesWon, lost: save.stats.battlesLost }}
          career={careerFor(save.career?.xp ?? 0)}
          achievements={achRecord}
          skin={skin}
          guest={!session.address}
          onSignIn={() => { setProfileOpen(false); setScreen("login"); }}
          onClose={() => setProfileOpen(false)}
        />
      )}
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
        <NormalSetup mode="ranked" onPick={startRanked} onBack={() => setScreen("home")} />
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
          chain={chain}
          onRetry={retryResult}
          onContinue={afterVictory}
          onRedeploy={redeploy}
          onRetreat={retreat}
          guest={!session.address}
          onSignIn={() => { setCtx(null); setScreen("login"); }}
        />
      )}
    </>
  );
}
