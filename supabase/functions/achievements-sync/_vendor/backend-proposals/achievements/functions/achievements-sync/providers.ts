// The trusted server-statistics providers achievements-sync composes. PROPOSAL ONLY.
// Each is read once per sync, as the learner, in parallel with the engine's reads,
// and may decide only the units it declares.
import { DUEL_RULES, duelExtra } from "../../../duel-achievements/duel-units.ts";
import { SOURCE_IDS, sourcesExtra } from "../../../achievement-sources/source-units.ts";
import type { Provider } from "./sync.ts";

export const PROVIDERS: readonly Provider[] = Object.freeze([
  { name: "duels", ids: DUEL_RULES.map((r) => r.id), read: duelExtra }, // my_duel_stats()
  { name: "sources", ids: [...SOURCE_IDS], read: sourcesExtra }, // my_achievement_sources()
]);
