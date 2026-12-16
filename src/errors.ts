const GENERAL_ERROR = "We couldn't complete that action. Please try again.";

export function humanError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const text = message.trim();
  const lower = text.toLowerCase();

  if (!text) return GENERAL_ERROR;
  if (/outside the session|no active session|session expired|session call limit/.test(lower)) {
    return "Your game session needs refreshing. Reload the game and start a new match.";
  }
  if (/no account|call createaccount/.test(lower)) {
    return "We couldn't find your secure account. Sign in again to continue.";
  }
  if (/matchstarted|start_match went through/.test(lower)) {
    return "Your match is still being confirmed. Wait a moment before trying again.";
  }
  if (/failed to fetch|networkerror|load failed|network request failed|timed? out|timeout/.test(lower)) {
    return "We couldn't connect to the game service. Check your internet connection and try again.";
  }
  if (/\b401\b|\b403\b|unauthorized|forbidden|invalid token|token expired/.test(lower)) {
    return "Your sign-in may have expired. Sign in again and try once more.";
  }
  if (/contract not found|class hash not found/.test(lower)) {
    return "The game isn't available on this network right now. Please try again later.";
  }
  if (/revert|transaction rejected|execution failed/.test(lower)) {
    return "The game network couldn't complete that action. Wait a moment and try again.";
  }
  if (/match server answered [45]\d\d|internal server error|service unavailable/.test(lower)) {
    return "The game service is temporarily unavailable. Please wait a moment and try again.";
  }
  if (/could not create the wallet|privy returned|embedded wallets|stable signature/.test(lower)) {
    return "We couldn't securely prepare your account. Sign out and sign in again; contact support if it keeps happening.";
  }
  if (/user rejected|user cancelled|user canceled|request was rejected|action_rejected/.test(lower)) {
    return "The request was cancelled. You can try again whenever you're ready.";
  }
  if (/missing.*vite_|\.env\.local|ports 8790|cors lists/.test(lower)) {
    return "The game service isn't configured correctly. Please try again later or contact support.";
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
