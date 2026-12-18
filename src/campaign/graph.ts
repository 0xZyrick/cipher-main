// The war theatre: the verified 7-node graph from the source of truth.
// a Coastline -> b Rail yard + c Supply drop -> d Night storm / e Recon post / f Extraction -> g Enemy command (final)
import type { MissionId } from "../game/types.ts";

export type NodeType = "fight" | "supply" | "intel";

export interface CampaignNode {
  id: string;
  name: string;
  type: NodeType;
  mission?: MissionId;
  tier: number; // column on the map, 0-3
  final?: boolean;
}

export const NODES: CampaignNode[] = [
  { id: "a", name: "Coastline", type: "fight", mission: "coastline", tier: 0 },
  { id: "b", name: "Rail yard", type: "fight", mission: "railyard", tier: 1 },
  { id: "c", name: "Supply drop", type: "supply", tier: 1 },
  { id: "d", name: "Night storm", type: "fight", mission: "nightstorm", tier: 2 },
  { id: "e", name: "Recon post", type: "intel", tier: 2 },
  { id: "f", name: "Extraction", type: "fight", mission: "extraction", tier: 2 },
  { id: "g", name: "Enemy command", type: "fight", mission: "enemycommand", tier: 3, final: true },
];

export const EDGES: Record<string, string[]> = {
  a: ["b", "c"],
  b: ["d", "e"],
  c: ["e", "f"],
  d: ["g"],
  e: ["g"],
  f: ["g"],
};
/** Which nodes lead straight to `id`: the "unlocks after" line on the map. */
export const leadsTo = (id: string): string[] => Object.entries(EDGES).filter(([, to]) => to.includes(id)).map(([from]) => from);

export const ENTRY_NODE = "a";

export function nodeById(id: string): CampaignNode {
  return NODES.find((n) => n.id === id)!;
}

/** Nodes the player may travel to next from their current position. */
export function availableNodes(pos: string | null, done: string[]): string[] {
  if (pos === null) return [ENTRY_NODE];
  return (EDGES[pos] ?? []).filter((id) => !done.includes(id));
}
