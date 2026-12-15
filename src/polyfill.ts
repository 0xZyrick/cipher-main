// Privy and starknet expect Node's Buffer. The trailing slash picks the real package, not Vite's empty stand-in.
import { Buffer } from "buffer/";

const g = globalThis as unknown as { Buffer?: typeof Buffer };
g.Buffer ??= Buffer;
