declare const __JAM__: boolean;
const JAM = typeof __JAM__ !== "undefined" && __JAM__;
const GENERAL_ERROR = "We couldn't complete that action. Please try again.";
/** Anything about sessions, the network or the game service reads as a normal loading moment, not a fault. */
const LOADING = "Loading gameplay… this is taking a little longer than usual. Please try again in a moment.";
const SIGN_IN = "Your sign-in has expired. Please sign in again to continue.";

/** The match server stopped a ranked match at its move limit. Nothing more can be played in it. */
export class MoveLimitError extends Error {
  constructor() {
    super("The referee stopped this match at the move limit.");
    this.name = "MoveLimitError";
  }
}

export function humanError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const text = message.trim();
  const lower = text.toLowerCase();

  if (!text) return GENERAL_ERROR;
  if (/outside the session|no active session|session expired|session call limit/.test(lower)) {
    return LOADING;
  }
  if (!JAM && /no account|call createaccount/.test(lower)) {
    return "Please sign in again to continue.";
  }
  if (/matchstarted|start_match went through/.test(lower)) {
    return "Loading gameplay… your match is almost ready. Give it a moment.";
  }
  if (/failed to fetch|networkerror|load failed|network request failed|timed? out|timeout/.test(lower)) {
    return LOADING;
  }
  if (/\b401\b|\b403\b|unauthorized|forbidden|invalid token|token expired/.test(lower)) {
    return SIGN_IN;
  }
  if (!JAM && /contract not found|class hash not found/.test(lower)) {
    return LOADING;
  }
  if (!JAM && /revert|transaction rejected|execution failed/.test(lower)) {
    return LOADING;
  }
  if (/match server answered [45]\d\d|internal server error|service unavailable/.test(lower)) {
    return LOADING;
  }
  if (!JAM && /could not create the wallet|privy returned|embedded wallets|stable signature/.test(lower)) {
    return LOADING;
  }
  if (/user rejected|user cancelled|user canceled|request was rejected|action_rejected/.test(lower)) {
    return "The request was cancelled. You can try again whenever you're ready.";
  }
  if (/missing.*vite_|\.env\.local|ports 8790|cors lists/.test(lower)) {
    return LOADING;
  }

  if (/commitment does not add up|does not match its commitment|do not play this match|do not trust this match/.test(lower)) {
    return text;
  }
  if (
    text.length > 200 ||
    /^(?:error|typeerror|referenceerror|syntaxerror|rpcerror):/i.test(text) ||
    /\b(?:typeerror|referenceerror|syntaxerror|rpc|calldata|entrypoint|nonce|node_modules)\b|0x[0-9a-f]{24,}|https?:\/\/|\/src\/.+:\d+/i.test(text)
  ) {
    return GENERAL_ERROR;
  }
  return text;
}

/** Every multiplayer message the player can ever see. */
export const DUEL_ERRORS = {
  notYours: "This duel belongs to another commander. Start your own, or join an open one.",
  started: "This duel is already under way. You can resume it from the lobby.",
  full: "That duel already has two commanders. Pick another open duel.",
  gone: "That duel is no longer open. It may have been cancelled or has finished.",
  invite: "That invite link is not valid. Ask your friend for a new one.",
  turn: "It isn't your turn yet. Your opponent moves first.",
  limit: "The move limit was reached, so this duel can't be rated. Start a new one.",
  answered: "Your answer is already in. Waiting for your opponent.",
  dispute: "The two boards disagreed, so the duel was voided. Nothing is deducted. Start a new duel.",
  busy: "Someone is already in that seat. Pick another open duel.",
  generic: GENERAL_ERROR,
} as const;

/**
 * The strict version, for anything a relay or a match server said. `humanError` lets short unknown text through,
 * which is how raw backend replies ("relay answered 502", a server's own error line) reached the screen. Here
 * every line is one of our own: a known case gets its sentence, everything else the general one. The original
 * text still goes to the console for the developer.
 */
export function safeError(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const lower = raw.trim().toLowerCase();

  // the match server's own safety verdicts are for the player, and stay exact
  if (/commitment does not add up|does not match its commitment|do not play this match|do not trust this match/.test(lower)) {
    return humanError(error);
  }
  if (!JAM && /signed out|no session|wallet|privy|createaccount|no account/.test(lower)) return "Please sign in again to continue.";
  if (/signature|unauthori[s]ed|forbidden|\b401\b|\b403\b|token/.test(lower)) return SIGN_IN;
  if (/failed to fetch|networkerror|load failed|timed? out|timeout|answered [45]\d\d|relay answered/.test(lower)) {
    return "The game service is not answering right now. Check your connection and try again in a moment.";
  }
  // duel protocol: each has a fixed sentence of our own
  if (/not a participant|not a player|wrong player|only a player|not part/.test(lower)) return DUEL_ERRORS.notYours;
  if (/not your turn|other player'?s turn|wait for/.test(lower)) return DUEL_ERRORS.turn;
  if (/already (started|begun|underway|in progress|live)|has started|is full|no room|both seats|taken/.test(lower)) return DUEL_ERRORS.busy;
  if (/not found|no such duel|unknown duel|expired|closed|finished|settled|cancelled|canceled|abandoned|ended/.test(lower)) return DUEL_ERRORS.gone;
  if (/invite|link|invite_id/.test(lower)) return DUEL_ERRORS.invite;
  if (/move limit|too many moves|stalled/.test(lower)) return DUEL_ERRORS.limit;
  if (/already answered|answer (was|has been) submitted|already claimed/.test(lower)) return DUEL_ERRORS.answered;
  if (/reveal|challenge|dispute|commitment|mismatch|cheat|timed out challenge/.test(lower)) return DUEL_ERRORS.dispute;

  const generic = humanError(error);
  return generic === LOADING || generic === GENERAL_ERROR || generic === SIGN_IN || generic.startsWith("Loading gameplay") || generic.startsWith("The request was cancelled")
    ? generic
    : GENERAL_ERROR;
}
