/**
 * BOWL-PHONE: a meal built at a restaurant counter, step by step. The server sends one menu for each chain
 * (GET /foods/chains/:key); everything a page shows and every rule it keeps comes from that menu. The app knows
 * the rules (rules.ts) and no chain: a new chain or a new number needs no new app.
 */

export const AMOUNTS = ['half', 'normal', 'double'] as const;
export type Amount = (typeof AMOUNTS)[number];

/** What a part without its own drawing is drawn as; a kind this app does not know gets the plain one. 'none' is something taken away ("No bun"). */
export type PartKind = 'meat' | 'cheese' | 'vegetable' | 'sauce' | 'bread' | 'grain' | 'bean' | 'bowl' | 'none';

/** The chain's own numbers for one portion. A number left out is one the chain does not give, never 0. May be below 0. */
export interface PartNumbers {
  kcal?: number;
  protein_g?: number;
  carbs_g?: number;
  fat_g?: number;
  fiber_g?: number;
  sugar_g?: number;
  saturated_fat_g?: number;
  sodium_mg?: number;
  grams?: number;
}

export interface Portion { n: number; unit: string }

export interface MenuPart extends PartNumbers {
  name: string;
  /** The name keeps its capital in the middle of a sentence ("half American"). */
  proper?: true;
  kind: PartKind;
  /** The key of its drawing; left out = the part's own key. */
  art?: string;
  portion?: Portion;
  /** No longer sold: not offered, and still counted in a kept meal. */
  off?: true;
}

/** "How many did you have?" Only these numbers; `of` of them share one portion of each part. */
export interface StartCount { one: string; many: string; choices: number[]; normal: number; of: number }

export interface MenuStart extends PartNumbers {
  key: string;
  name: string;
  /** Words, as they stand under the name. */
  portion: string;
  kind: PartKind;
  /** "See your {noun}", "Your {noun}", "This {noun}". */
  noun: string;
  /** The name of the line in the day. */
  line: string;
  form: string;
  count?: StartCount;
}

export interface GroupPart {
  part: string;
  amounts?: Amount[];
  /** Counts nothing against the form's limit. */
  free?: true;
}

export interface MenuGroup {
  key: string;
  title?: string;
  least: number;
  /** null = as many as wanted. */
  most: number | null;
  /** All picks of the group share one portion, and carry one amount. */
  shared?: true;
  amounts: Amount[];
  /** What a shared group offers with two picks or more. */
  amounts_shared?: Amount[];
  /** The words of the switch that puts the whole group in. */
  all?: string;
  parts: GroupPart[];
}

export interface MenuStep {
  key: string;
  title: string;
  short: string;
  /** The words for "nothing picked here". Without them the step cannot be skipped. */
  none?: string;
  layout: 'rows' | 'trays';
  times?: number;
  /** The finished meal comes with this; the parts of the step are swaps and their numbers are the difference. */
  comes_with?: string;
  groups: MenuGroup[];
}

export interface MenuForm { steps: MenuStep[]; limit?: { most: number; groups: string[] } }

export interface Menu {
  key: string;
  name: string;
  also: string[];
  version: string;
  source: { words: string; url: string; read_on: string; dated?: string };
  start: { key: string; title: string; short: string; choices: MenuStart[] };
  forms: Record<string, MenuForm>;
  parts: Record<string, MenuPart>;
}

/** One chain of the index (GET /foods/chains). `numbers` false: the chain publishes none, so it has no menu. */
export interface ChainEntry { key: string; name: string; also: string[]; numbers: boolean; version?: string }

export interface Pick { part: string; amount: Amount }

/** The meal being built: what the client tapped, never a sum. `count` only with a start that has one. */
export interface BuiltMeal { start: string; count?: number; picks: Pick[] }

/** The four numbers a page shows, whole. `without`: the names of parts the chain gives no number for. */
export interface MealTotal { kcal: number; protein_g: number; carbs_g: number; fat_g: number; without: string[] }

/** What goes to the server of a built meal: the picks, never a sum. `version` is the menu's the client saw. */
export interface SentMeal { chain: string; version?: string; start: string; count?: number; picks: Pick[]; /** Left out: nothing was asked. false: it is not and does not become the usual. */ usual?: boolean }

/** "Your usual at ...": one meal for each chain at most, already a food of the client's own. */
export interface Usual {
  food_item_id: string;
  chain: string;
  chain_name: string;
  /** The name of its line in the day. */
  name: string;
  words: string;
  meal: BuiltMeal;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  last: { date: string; meal_type: string } | null;
}
