import { ec, hash, num, shortString } from "starknet";

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
const CLAIM_DOMAIN = shortString.encodeShortString("ZAP_USERNAME_CLAIM");

/** Counterfactual address of an account owned by `publicKey` (salt = public key, as in the deploy scripts). */
export function computeAccountAddress(classHash: string, publicKey: string): string {
  return num.toHex(hash.calculateContractAddressFromHash(publicKey, classHash, [publicKey], 0));
}

/** What the owner signs to prove control of an address when claiming a username. */
export function claimMessageHash(address: string, username: string): string {
  return num.toHex(hash.computeHashOnElements([CLAIM_DOMAIN, address, shortString.encodeShortString(username)]));
}

export function signClaim(ownerPrivateKey: string, address: string, username: string): [string, string] {
  const sig = ec.starkCurve.sign(claimMessageHash(address, username), ownerPrivateKey);
  return [num.toHex(sig.r), num.toHex(sig.s)];
}

/** Stark public keys are x-coordinates only, so try both y parities. */
export function verifyStarkSignature(publicKey: string, msgHash: string, r: string, s: string): boolean {
  const x = BigInt(publicKey).toString(16).padStart(64, "0");
  const sig = new ec.starkCurve.Signature(BigInt(r), BigInt(s));
  for (const prefix of ["02", "03"]) {
    try {
      if (ec.starkCurve.verify(sig, msgHash, prefix + x)) return true;
    } catch {
      /* invalid point for this parity */
    }
  }
  return false;
}
