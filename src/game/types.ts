// Cipher Field Command — core types (engine truth: ported from the verified prototype)
export type Side = 0 | 1; // 0 = enemy (top rows), 1 = you (bottom rows)
export type Rank = "flag" | "spy" | "scout" | "miner" | "general" | "marshal" | "bomb";
export type MissionId = "coastline" | "railyard" | "enemycommand" | "extraction" | "nightstorm";
export type ProfileId = "garrison" | "fortress" | "blitz" | "shadow";
export type UpgradeId = "night" | "vets" | "signals";
export type OrderId = "intel" | "smoke" | "drop";

export interface Piece {
  id: string;
  t: Rank;
  side: Side;
  k: number; // chevrons (veterancy)
  seen: boolean; // revealed to both sides by a clash
  moved: boolean;
  unknown?: boolean; // on-chain match: an enemy card whose rank has not been revealed to us
  vip?: boolean; // extraction VIP (your General)
  depot?: boolean; // sabotage target: an enemy Scout guarding a depot, which never moves
}

export type Board = (Piece | null)[]; // 48 tiles, index = row*8 + col

export type EventType =
  | "deploy" // formation locked
  | "move" // a piece moved
  | "clash" // combat resolved
  | "hold" // tower held at end of a turn
  | "order" // tactical order used
  | "spot" // a card was revealed to you (intercept / traits)
  | "gift" // a Christmas gift opened
  | "rain" // rain state changed
  | "reveal" // board reveal at battle end
  | "win" | "lose";

export interface BattleEvent {
  type: EventType;
  side?: Side;
  from?: number;
  to?: number;
  attacker?: Piece;
  defender?: Piece;
  result?: "a" | "d" | "both";
  msg?: string;
  reason?: string;
  raining?: boolean;
}

export interface LogLine {
  a: Rank;
  d: Rank;
  msg: string;
  mine: boolean;
  r?: "a" | "d" | "both";
}

export interface BattleState {
  board: Board;
  phase: "deploy" | "battle";
  turn: Side;
  cp: number;
  control: [number, number]; // KoH points [enemy, you]
  depotsWrecked: number;
  turns: number; // completed full rounds
  hazards: number[];
  smoke: { i: number; n: number } | null;
  last: [number, number] | null;
  lastBy: Side | null;
  lost: Piece[];
  log: LogLine[];
  over: null | "victory" | "defeat";
  overReason: string;
  mission: MissionId;
  profile: ProfileId;
  upgrades: UpgradeId[];
  rain: boolean;
  rngState: number;
  seq: number; // piece id counter
  reconPeek: number[]; // tiles to transiently reveal at battle start (Recon Post)
  intelNote: string; // generated defeat intel for the dossier
  limit?: number;
  short?: boolean;
  gifts?: number[];
  officersLost: boolean; // marshal or general lost (star 2)
}

export interface BattleConfig {
  mission: MissionId;
  profile: ProfileId;
  upgrades: UpgradeId[];
  roster: RosterUnit[]; // surviving units carried into this battle
  seed: number;
  limit?: number; // campaign: lose if the objective is not met in this many turns
  short?: boolean; // campaign opener: front rows start in contact
  cp?: number; // unlocked starting CP
  peek?: number; // unlocked opening peek
  gifts?: boolean; // Christmas: two gifts in no man's land
  recon?: boolean; // Recon Post perk: peek 4 enemy cards at battle start
  clearHazards?: boolean; // Recon Post perk: remove one hazard tile
}

export interface RosterUnit {
  t: Rank;
  k: number;
}
