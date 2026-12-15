// Signs as a session key. Signature layout: [session_pubkey, r, s, valid_until].
//  - signTransaction: direct invoke transactions (account pays its own gas)
//  - signMessage:     SNIP-12 typed data, which is what a SNIP-29 paymaster flow asks the account
//                     to sign for a sponsored OutsideExecution (SNIP-9 v2)
// Moves into packages/wallet-sdk as the session half of the pluggable Signer.
import {
  Signer,
  stark,
  type ArraySignatureType,
  type Call,
  type InvocationsSignerDetails,
  type Signature,
  type TypedData,
} from "starknet";

export class SessionSigner extends Signer {
  constructor(
    privateKey: string,
    private readonly validUntil: number,
  ) {
    super(privateKey);
  }

  private async wrap(sig: Signature): Promise<ArraySignatureType> {
    return [await this.getPubKey(), ...stark.formatSignature(sig), String(this.validUntil)];
  }

  override async signTransaction(
    calls: Call[],
    details: InvocationsSignerDetails,
  ): Promise<Signature> {
    return this.wrap(await super.signTransaction(calls, details));
  }

  override async signMessage(typedData: TypedData, accountAddress: string): Promise<Signature> {
    return this.wrap(await super.signMessage(typedData, accountAddress));
  }
}
