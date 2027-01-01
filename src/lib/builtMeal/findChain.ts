/**
 * BOWL-PHONE: the chain a client is typing, found on the phone: before the server answers, and without a signal.
 */
import type { KeptMenus } from './keptMenus';
import { newMeal, setAll, stepsOf, tapPart } from './rules';
import type { BuiltMeal, ChainEntry, Menu, MenuPart, PartKind, Usual } from './types';

const KINDS: PartKind[] = ['meat', 'sauce', 'bean', 'grain', 'cheese', 'vegetable', 'bread'];
/** Letters and digits only, so "Chick-fil-A", "chick fil a" and "chickfila" are one word. */
const plain = (words: string): string => words.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');

/**
 * From about the middle of a name on, so "chick" and "chip" go on to chicken and chips with nothing jumping in; when the letters
 * fit two chains, neither shows until one more is typed.
 */
export function findChain(chains: ChainEntry[], typed: string): { chain: ChainEntry; rest: string } | null {
  const letters = plain(typed);
  if (letters.length < 3) return null;
  const names = (c: ChainEntry) => [c.name, ...c.also].map(plain).filter(Boolean);
  // The whole name is there: what is typed after it ("chipotle guacamole") is a part of its menu.
  const whole = chains.flatMap((chain) => names(chain).filter((n) => letters.startsWith(n)).map((n) => ({ chain, rest: letters.slice(n.length) })))
    .sort((a, b) => a.rest.length - b.rest.length)[0];
  if (whole) return whole;
  const begun = chains.filter((c) => names(c).some((n) => n.startsWith(letters) && letters.length >= n.length * 0.6));
  return begun.length === 1 ? { chain: begun[0], rest: '' } : null;
}

/**
 * "Or one part by itself": parts of the menu that are a food on their own (not a swap, whose numbers are a difference), each
 * once by its name; with more typed after the chain's name, the ones that hold those letters, else one of each kind (the first
 * with at least half the calories of the fullest). A chain that sells finished meals then shows none: its parts are lettuce and
 * a slice of cheese.
 */
export function singleParts(menu: Menu, rest: string, most = 5): { key: string; part: MenuPart }[] {
  const swaps = new Set(Object.values(menu.forms).flatMap((f) => f.steps).filter((s) => s.comes_with)
    .flatMap((s) => s.groups).flatMap((g) => g.parts).map((p) => p.part));
  if (!rest && swaps.size > 0) return [];
  const seen = new Set<string>();
  const all = Object.entries(menu.parts)
    .filter(([key, p]) => !swaps.has(key) && !p.off && p.kind !== 'none' && p.kcal !== undefined && p.kcal >= 0 && plain(p.name).includes(rest))
    .filter(([, p]) => !seen.has(p.name) && !!seen.add(p.name))
    .map(([key, part]) => ({ key, part }));
  const one = (kind: PartKind) => {
    const mine = all.filter(({ part }) => part.kind === kind);
    const fullest = Math.max(...mine.map(({ part }) => part.kcal ?? 0));
    return mine.find(({ part }) => (part.kcal ?? 0) >= fullest / 2) ?? [];
  };
  return (rest ? all : KINDS.flatMap(one)).slice(0, most);
}

/**
 * A meal to look at on a chain's card before the first one is built, as drawn: its first start with something of every step that
 * is not already in it.
 */
export function sampleMeal(menu: Menu): BuiltMeal {
  const empty = newMeal(menu, menu.start.choices[0].key);
  return stepsOf(menu, empty).filter((step) => !step.comes_with).reduce((meal, { groups: [group] }) => (group.all ? setAll(menu, meal, group, true)
    : group.parts.slice(0, group.most === 1 ? 1 : 2).reduce((m, { part }) => tapPart(menu, m, part), meal)), empty);
}

/** What the food search shows of the builder, under its box: nothing, on a server that has no chains. */
export type Door =
  | { kind: 'usual'; usual: Usual; menu: Menu }
  | { kind: 'build'; menu: Menu; rest: string }
  /** The chain is known, its menu is not on this phone yet. */
  | { kind: 'coming'; chain: ChainEntry }
  /** The chain has not published its numbers. */
  | { kind: 'numberless'; chain: ChainEntry };

/**
 * With a chain's name typed, that chain: the client's usual there, or its builder. With nothing typed, the usual last eaten at
 * this meal of the day, while the meal is still empty (`open`), so a second look cannot log it twice by accident.
 */
export function doorFor({ chains, menus, usuals }: KeptMenus, typed: string, mealType: string, open: boolean): Door | null {
  if (!typed.trim()) {
    const usual = open ? usuals.filter((u) => u.last?.meal_type === mealType && menus[u.chain])
      .sort((a, b) => (b.last?.date ?? '').localeCompare(a.last?.date ?? ''))[0] : undefined;
    return usual ? { kind: 'usual', usual, menu: menus[usual.chain] } : null;
  }
  const found = findChain(chains, typed);
  if (!found) return null;
  const { chain, rest } = found;
  const menu = menus[chain.key];
  if (!chain.numbers) return { kind: 'numberless', chain };
  if (!menu) return { kind: 'coming', chain };
  const usual = rest && singleParts(menu, rest, 1).length > 0 ? undefined : usuals.find((u) => u.chain === chain.key);
  return usual ? { kind: 'usual', usual, menu } : { kind: 'build', menu, rest };
}
