import { humanError } from "./errors.ts";

const GENERAL_ERROR = "We couldn't complete that action. Please try again.";
let pass = 0;
let fail = 0;
function check(name: string, cond: boolean) {
  if (cond) {
    pass++;
    console.log(`  ok  ${name}`);
  } else {
    fail++;
    console.error(`FAIL  ${name}`);
  }
}

check(
  "session policy errors become player guidance",
  humanError(new Error("SessionPolicyError: contract 0x6687b6dd5bdce0534ca8c2355906e3f0ce979babdceb4149f670472e2a843f3 is outside the session")) ===
    "Your game session needs refreshing. Reload the game and start a new match.",
);
check(
  "network errors become connection guidance",
  humanError(new TypeError("Failed to fetch")) ===
    "We couldn't connect to the game service. Check your internet connection and try again.",
);
check(
  "security warnings remain specific",
  humanError(new Error("The server's army commitment does not add up. Do not play this match.")) ===
    "The server's army commitment does not add up. Do not play this match.",
);
check(
  "implementation errors don't leak technical details",
  humanError(new Error("TypeError: Cannot read properties of undefined")) === GENERAL_ERROR,
);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
