// Jam shim for the starknet package: only chain/engine.ts's poseidon helper needs it, and
// on-chain play is disabled in jam mode, so a deterministic stand-in is enough.
const flat = (v) => (typeof v === "bigint" ? v.toString() : String(v));

export const hash = {
  computePoseidonHashOnElements(xs) {
    let h = 5381;
    const s = (xs || []).map(flat).join(",");
    for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return "0x" + h.toString(16).padStart(8, "0").repeat(8);
  },
};

export default { hash };
