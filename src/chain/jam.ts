// Jam build stub: OpenGame entries may not carry crypto wallets, tokens or blockchains.
// When Vite runs in jam mode (npm run build:jam), every chain module the app imports resolves
// to this file, so Privy, Starknet and the wallet SDK drop out of the bundle. The game keeps
// its guest flow, local battles and the friend-duel UI screens; only on-chain recording is
// switched off (chainReady() is false), and those screens stay behind the sign-in gate.
// Plain JavaScript on purpose: the jam plugin loads this file verbatim as a virtual module.

const OFF = {
  status: "off",
  step: "",
  error: null,
  address: null,
  email: null,
  login: () => undefined,
  logout: async () => undefined,
  accessToken: async () => null,
  identity: () => null,
};

export function SessionProvider({ children }) {
  return children;
}

export function useSession() {
  return OFF;
}

export function chainReady() {
  return false;
}

export function txLink(_hash) {
  return null;
}

export function warmUpServices() {
  // nothing to warm up without the chain
}

export function shortAddress(a) {
  return a ? a.slice(0, 6) + "\u2026" + a.slice(-4) : "";
}

export function inviteFromHash(_h) {
  return null;
}

export function linkGuest(_account) {
  return Promise.resolve();
}

/** Stands in for the on-chain ranked match: never constructed, because chainReady() is false. */
export class RankedMatch {
  limit = null;
  constructor(_session, _options) {}
  start() {
    return Promise.resolve(null);
  }
  play() {
    return Promise.resolve(null);
  }
  settle() {
    return Promise.resolve(null);
  }
  abandon() {
    return Promise.resolve(null);
  }
}

/* ---- the rest of the chain layer, name-compatible stubs (unreachable: sign-in is off) ---- */

export const GAME_ADDRESS = "0x0";
export const chainConfig = () => ({});
/** Boot awaits this while preloading; with the chain out there is nothing to ping. */
export function pingServices(_limitMs) {
  return Promise.resolve([]);
}

export async function openWallet(_id) {
  return null;
}
export async function ensureSession(_wallet) {}
export async function confirmed(_txHash) {
  return null;
}
export function startedMatchId(_r) {
  return 0;
}

export class OnchainGame {
  constructor(..._args) {}
}

export const randomRanks = () => [];

export const DUEL_MISSIONS = [0];
export const RANKED_LAYOUT = 1;
export const DUEL_STATUS = {};
export const inviteOf = () => null;
export const newInviteSecret = () => "";
export const other = (s) => (s === 1 ? 2 : 1);
export class DuelGame {
  constructor(..._args) {}
}

export const chainId = () => "";
export const chainNow = () => Date.now();
export const createdDuelId = () => null;
export const currentDuelId = () => null;
export const forgetDuel = () => undefined;
export const httpRelay = (path) => "https://relay.invalid" + (path || "");
export const inviteLink = () => "";
export const loadDuel = () => null;
export const openDuels = () => [];
export const readDuel = () => null;
export const saveDuel = () => undefined;

/* ---- analytics: no Firebase, no Vercel pixel in the jam entry; events become no-ops ---- */

export function trackEvent(_name, _data) {}
export function trackScreenView(_name) {}
export function setAnalyticsEnabled(_on) {}
export function isAnalyticsEnabled() {
  return false;
}
export function initializeFirebaseAnalytics() {}
export function initializeVercelAnalytics() {}
