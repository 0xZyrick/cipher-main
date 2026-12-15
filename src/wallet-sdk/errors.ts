export class NoAccountError extends Error {
  constructor() {
    super("No account yet: call createAccount() first");
  }
}
export class NoActiveSessionError extends Error {
  constructor(why = "No active session: call createSession() first") {
    super(why);
  }
}
/** Thrown before any network call when a transaction would fall outside the session's policy. */
export class SessionPolicyError extends Error {}
export class IdentityError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
  }
}
