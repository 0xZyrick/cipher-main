const GENERAL_ERROR = "We couldn't complete that action. Please try again.";
/** Anything about sessions, wallets, the network or the game service reads as a normal loading moment, not a fault. */
const LOADING = "Loading gameplay… this is taking a little longer than usual. Please try again in a moment.";

export function humanError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const text = message.trim();
  const lower = text.toLowerCase();

  if (!text) return GENERAL_ERROR;
  if (/outside the session|no active session|session expired|session call limit/.test(lower)) {
    return LOADING;
  }
  if (/no account|call createaccount/.test(lower)) {
    return "Please sign in again to continue.";
  }
  if (/matchstarted|start_match went through/.test(lower)) {
    return "Loading gameplay… your match is almost ready. Give it a moment.";
  }
  if (/failed to fetch|networkerror|load failed|network request failed|timed? out|timeout/.test(lower)) {
    return LOADING;
  }
  if (/\b401\b|\b403\b|unauthorized|forbidden|invalid token|token expired/.test(lower)) {
    return "Your sign-in has expired. Please sign in again to continue.";
  }
  if (/contract not found|class hash not found/.test(lower)) {
    return LOADING;
  }
  if (/revert|transaction rejected|execution failed/.test(lower)) {
    return LOADING;
  }
  if (/match server answered [45]\d\d|internal server error|service unavailable/.test(lower)) {
    return LOADING;
  }
  if (/could not create the wallet|privy returned|embedded wallets|stable signature/.test(lower)) {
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
