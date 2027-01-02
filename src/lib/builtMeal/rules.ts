/**
 * BOWL-PHONE: the rules of a meal built part by part, the same as the server's. Pure: a menu and a meal in, a new
 * meal or a number out. A tap the chain does not allow gives back the very same meal, so a page can compare with ===,
 * and whyNot says which rule it was.
 *
 * The factor of a pick = amount (half, normal, double) x `times` of its step x its share of a shared portion x tacos.
 * Sums are made with the exact numbers and rounded once, at the end.
 */
import type {
  Amount, BuiltMeal, GroupPart, MealTotal, Menu, MenuForm, MenuGroup, MenuPart, MenuStart, MenuStep, PartNumbers, Pick, Portion,
} from './types';

const TIMES: Record<Amount, number> = { half: 0.5, normal: 1, double: 2 };
const SHOWN = ['kcal', 'protein_g', 'carbs_g', 'fat_g'] as const;
type Shown = (typeof SHOWN)[number];

/** Half up, as the server rounds; the small step is for thirds, which no number here holds exactly. */
export const wholeNumber = (x: number): number => Math.floor(x + 0.5 + 1e-6);

// ─── Where things stand ───────────────────────────────────────────────────

type Started = { start: string };

export const startOf = (menu: Menu, meal: Started): MenuStart | undefined => menu.start.choices.find((s) => s.key === meal.start);

const formOf = (menu: Menu, meal: Started): MenuForm | undefined => {
  const start = startOf(menu, meal);
  return start && menu.forms[start.form];
};

/** The steps after the first one, for the start picked. */
export const stepsOf = (menu: Menu, meal: Started): MenuStep[] => formOf(menu, meal)?.steps ?? [];

interface Place { step: MenuStep; group: MenuGroup; row: GroupPart }

/** A part stands in one group of a form at most. */
function placeOf(menu: Menu, meal: Started, part: string): Place | undefined {
  for (const step of stepsOf(menu, meal)) {
    for (const group of step.groups) {
      const row = group.parts.find((p) => p.part === part);
      if (row) return { step, group, row };
    }
  }
  return undefined;
}

export const pickOf = (meal: BuiltMeal, part: string): Pick | undefined => meal.picks.find((p) => p.part === part);

/** The same start, count and picks, in whatever order they were tapped. */
export function sameMeal(menu: Menu, a: BuiltMeal, b: BuiltMeal): boolean {
  const said = (m: BuiltMeal) => [m.start, m.count ?? startOf(menu, m)?.count?.normal, ...m.picks.map((p) => `${p.part}:${p.amount}`).sort()].join(' ');
  return said(a) === said(b);
}

/** The picks of a group, in the order they were tapped. */
export const picksOf = (meal: BuiltMeal, group: MenuGroup): Pick[] =>
  meal.picks.filter((p) => group.parts.some((row) => row.part === p.part));

/** The parts a group shows: not one that is no longer sold, unless it is in this meal already. */
export const offeredParts = (menu: Menu, meal: BuiltMeal, group: MenuGroup): GroupPart[] =>
  group.parts.filter((row) => !menu.parts[row.part].off || !!pickOf(meal, row.part));

// ─── Amounts ──────────────────────────────────────────────────────────────

const offered = (group: MenuGroup, row: GroupPart, picked: number): Amount[] =>
  (group.shared && picked > 1 ? group.amounts_shared ?? group.amounts : row.amounts ?? group.amounts);

/** What a part offers now. One amount only: the page shows no choice. In a shared group it is the group's one choice. */
export function amountsFor(menu: Menu, meal: BuiltMeal, part: string): Amount[] {
  const place = placeOf(menu, meal, part);
  return place ? offered(place.group, place.row, picksOf(meal, place.group).length) : [];
}

/** After any change: the picks of a shared group carry one amount, and an amount that is no longer offered is normal again. */
function settled(menu: Menu, meal: BuiltMeal): BuiltMeal {
  return {
    ...meal,
    picks: meal.picks.map((p) => {
      const place = placeOf(menu, meal, p.part);
      if (!place) return p;
      const together = picksOf(meal, place.group);
      const amount = place.group.shared ? together[0].amount : p.amount;
      const right = offered(place.group, place.row, together.length).includes(amount) ? amount : 'normal';
      return right === p.amount ? p : { ...p, amount: right };
    }),
  };
}

// ─── Least, most and the limit ────────────────────────────────────────────

const used = (menu: Menu, meal: BuiltMeal): number => {
  const limit = formOf(menu, meal)?.limit;
  return limit ? meal.picks.reduce((n, p) => {
    const place = placeOf(menu, meal, p.part);
    if (!place || place.row.free || !limit.groups.includes(place.group.key)) return n;
    return n + (p.amount === 'double' ? 2 : 1);
  }, 0) : 0;
};

/** How many more parts the form's own limit lets in ("up to five"); null when it has none. */
export function leftInLimit(menu: Menu, meal: BuiltMeal): number | null {
  const limit = formOf(menu, meal)?.limit;
  return limit ? limit.most - used(menu, meal) : null;
}

/** 'most': the group takes no more kinds. 'limit': the groups of the form's limit are full together. */
export type Refusal = 'most' | 'limit';

const broken = (menu: Menu, meal: BuiltMeal): Refusal | null => {
  const left = leftInLimit(menu, meal);
  if (left !== null && left < 0) return 'limit';
  const over = stepsOf(menu, meal).some((s) => s.groups.some((g) => g.most !== null && picksOf(meal, g).length > g.most));
  return over ? 'most' : null;
};

// ─── Taps ─────────────────────────────────────────────────────────────────

export function newMeal(menu: Menu, start: string): BuiltMeal {
  const count = startOf(menu, { start })?.count;
  return { start, ...(count ? { count: count.normal } : {}), picks: [] };
}

function withPart(menu: Menu, meal: BuiltMeal, part: string): BuiltMeal {
  const place = placeOf(menu, meal, part);
  if (!place) return meal;
  // Only one kind: the new one takes the place of the old one.
  const others = place.group.most === 1 ? picksOf(meal, place.group) : [];
  return settled(menu, { ...meal, picks: [...meal.picks.filter((p) => !others.includes(p)), { part, amount: 'normal' }] });
}

/** One tap on a part: in, or out again. */
export function tapPart(menu: Menu, meal: BuiltMeal, part: string): BuiltMeal {
  if (pickOf(meal, part)) return settled(menu, { ...meal, picks: meal.picks.filter((p) => p.part !== part) });
  const next = withPart(menu, meal, part);
  return broken(menu, next) ? meal : next;
}

/** Why a tap on this part would do nothing; null when it would. */
export function whyNot(menu: Menu, meal: BuiltMeal, part: string, amount?: Amount): Refusal | null {
  if (amount) return broken(menu, withAmount(menu, meal, part, amount));
  return pickOf(meal, part) ? null : broken(menu, withPart(menu, meal, part));
}

function withAmount(menu: Menu, meal: BuiltMeal, part: string, amount: Amount): BuiltMeal {
  const place = placeOf(menu, meal, part);
  if (!place || !pickOf(meal, part) || !amountsFor(menu, meal, part).includes(amount)) return meal;
  const all = place.group.shared ? picksOf(meal, place.group).map((p) => p.part) : [part];
  return { ...meal, picks: meal.picks.map((p) => (all.includes(p.part) ? { ...p, amount } : p)) };
}

/** Half, Normal or Double for a part that is in; in a shared group for all of it. */
export function setAmount(menu: Menu, meal: BuiltMeal, part: string, amount: Amount): BuiltMeal {
  const next = withAmount(menu, meal, part, amount);
  return broken(menu, next) ? meal : next;
}

/** "How many did you have?" */
export const setCount = (menu: Menu, meal: BuiltMeal, count: number): BuiltMeal =>
  (startOf(menu, meal)?.count?.choices.includes(count) ? { ...meal, count } : meal);

/** Whether the switch "All ..." of a group is on: every part it offers is in. */
export const allIn = (menu: Menu, meal: BuiltMeal, group: MenuGroup): boolean =>
  offeredParts(menu, meal, group).every((row) => !!pickOf(meal, row.part));

/** The switch "All ...": puts every part that is not in yet in with normal, or takes the whole group out. */
export function setAll(menu: Menu, meal: BuiltMeal, group: MenuGroup, on: boolean): BuiltMeal {
  const mine = picksOf(meal, group);
  if (!on) return { ...meal, picks: meal.picks.filter((p) => !mine.includes(p)) };
  const next = offeredParts(menu, meal, group).reduce((m, row) => (pickOf(m, row.part) ? m : withPart(menu, m, row.part)), meal);
  return broken(menu, next) ? meal : next;
}

/**
 * The same picks on another start, or a kept meal on a newer menu: what still goes stays, in its order; `lost` names what
 * does not (a part by its key where the menu no longer knows it). Null when the menu no longer has the start.
 */
export function refit(menu: Menu, meal: BuiltMeal): { meal: BuiltMeal; lost: string[] } | null {
  if (!startOf(menu, meal)) return null;
  const empty = setCount(menu, newMeal(menu, meal.start), meal.count ?? 0);
  const stands = meal.picks.filter((p, i) => placeOf(menu, meal, p.part) && meal.picks.findIndex((q) => q.part === p.part) === i);
  const whole = settled(menu, { ...empty, picks: stands });
  // All of it, or as many as the rules let in, in the order they were tapped.
  const next = !broken(menu, whole) ? whole : stands.reduce((m, p) => {
    const more = settled(menu, { ...m, picks: [...m.picks, p] });
    return broken(menu, more) ? m : more;
  }, empty);
  const lost = meal.picks.filter((p) => !pickOf(next, p.part)).map((p) => menu.parts[p.part]?.name ?? p.part);
  return { meal: next, lost };
}

/** Another start ("Change" on the base): the picks that go with it stay. */
export const changeStart = (menu: Menu, meal: BuiltMeal, start: string): BuiltMeal =>
  (meal.start === start ? meal : refit(menu, { start, picks: meal.picks })?.meal ?? meal);

// ─── Going on ─────────────────────────────────────────────────────────────

/** What a step still needs before the next one: the first group with too few picks. Null: the client can go on. */
export function missingIn(meal: BuiltMeal, step: MenuStep): { group: MenuGroup; more: number } | null {
  for (const group of step.groups) {
    const more = group.least - picksOf(meal, group).length;
    if (more > 0) return { group, more };
  }
  return null;
}

/** True when nothing of the step is picked. */
export const isBare = (meal: BuiltMeal, step: MenuStep): boolean => step.groups.every((g) => picksOf(meal, g).length === 0);

/** A step with exactly one pick goes on by itself after the tap. */
export const movesOn = (step: MenuStep): boolean => step.groups.length === 1 && step.groups[0].least === 1 && step.groups[0].most === 1;

/** The first step that still needs a pick. */
export const firstMissing = (menu: Menu, meal: BuiltMeal): MenuStep | undefined => stepsOf(menu, meal).find((s) => missingIn(meal, s));

/** Whether the meal can be logged: a start, every step has what it needs, and something is in it. */
export function canLog(menu: Menu, meal: BuiltMeal): boolean {
  const start = startOf(menu, meal);
  if (!start || firstMissing(menu, meal) || broken(menu, meal)) return false;
  return meal.picks.length > 0 || (start.kcal ?? 0) !== 0;
}

// ─── Numbers ──────────────────────────────────────────────────────────────

const tacos = (start: MenuStart | undefined, meal: BuiltMeal): number =>
  (start?.count ? (meal.count ?? start.count.normal) / start.count.of : 1);

/** How many portions of a part are in the meal; for one that is not in yet, how many a tap would put in by itself. */
export function factorOf(menu: Menu, meal: BuiltMeal, part: string): number {
  const place = placeOf(menu, meal, part);
  if (!place) return 0;
  const pick = pickOf(meal, part);
  const share = pick && place.group.shared ? picksOf(meal, place.group).length : 1;
  return (TIMES[pick?.amount ?? 'normal'] * (place.step.times ?? 1) * tacos(startOf(menu, meal), meal)) / share;
}

interface Line { name: string; numbers: PartNumbers; factor: number }

function addUp(lines: Line[]): MealTotal {
  const sum: Record<Shown, number> = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
  const without: string[] = [];
  for (const { name, numbers, factor } of lines) {
    for (const key of SHOWN) sum[key] += (numbers[key] ?? 0) * factor;
    if (SHOWN.some((key) => numbers[key] === undefined)) without.push(name);
  }
  const [kcal, protein_g, carbs_g, fat_g] = SHOWN.map((key) => wholeNumber(sum[key]));
  return { kcal, protein_g, carbs_g, fat_g, without };
}

/** A whole meal is never below 0; a part that takes something away is (shown with its sign). */
const notBelow0 = (t: MealTotal): MealTotal => ({
  ...t, kcal: Math.max(0, t.kcal), protein_g: Math.max(0, t.protein_g), carbs_g: Math.max(0, t.carbs_g), fat_g: Math.max(0, t.fat_g),
});

const lineOf = (menu: Menu, meal: BuiltMeal, part: string): Line =>
  ({ name: menu.parts[part].name, numbers: menu.parts[part], factor: factorOf(menu, meal, part) });

const startLine = (menu: Menu, meal: BuiltMeal): Line[] => {
  const start = startOf(menu, meal);
  return start ? [{ name: start.name, numbers: start, factor: tacos(start, meal) }] : [];
};

const inPlace = (menu: Menu, meal: BuiltMeal): Pick[] => meal.picks.filter((p) => placeOf(menu, meal, p.part));

/** The running total. */
export const totalOf = (menu: Menu, meal: BuiltMeal): MealTotal =>
  notBelow0(addUp([...startLine(menu, meal), ...inPlace(menu, meal).map((p) => lineOf(menu, meal, p.part))]));

/** The start's own numbers, a step's, and one part's (as it is in, or as a tap would put it in). */
export const startTotal = (menu: Menu, meal: BuiltMeal): MealTotal => addUp(startLine(menu, meal));
export const stepTotal = (menu: Menu, meal: BuiltMeal, step: MenuStep): MealTotal =>
  addUp(step.groups.flatMap((g) => picksOf(meal, g)).map((p) => lineOf(menu, meal, p.part)));
export const partTotal = (menu: Menu, meal: BuiltMeal, part: string): MealTotal =>
  addUp(placeOf(menu, meal, part) ? [lineOf(menu, meal, part)] : []);

// ─── Words ────────────────────────────────────────────────────────────────

/** "2 oz", "1 strip", "1.3 oz": the part's own portion times its factor; '' when the chain gives none. */
export function portionWords(portion: Portion | undefined, factor: number): string {
  if (!portion) return '';
  const n = Math.round(portion.n * factor * 10) / 10;
  return `${n} ${n === 1 ? portion.unit.replace(/s$/, '') : portion.unit}`;
}

/** What one person calls the amount: of two that share a portion each is a half, also when nobody tapped Half. */
export function amountOf(menu: Menu, meal: BuiltMeal, part: string): Amount {
  const place = placeOf(menu, meal, part);
  const pick = pickOf(meal, part);
  if (!place || !pick) return 'normal';
  const eaten = TIMES[pick.amount] / (place.group.shared ? picksOf(meal, place.group).length : 1);
  return eaten < 1 ? 'half' : eaten > 1 ? 'double' : 'normal';
}

/** A part's name in the middle of a sentence: "chicken", "American", "BBQ". */
export const inSentence = ({ name, proper }: MenuPart): string => (proper || /^.[A-Z]/.test(name) ? name : small(name));
const small = (words: string): string => words.charAt(0).toLowerCase() + words.slice(1);

/** "Supergreens", or with a count "3 soft tacos", "1 crispy taco". */
export function startWords(menu: Menu, meal: BuiltMeal): string {
  const start = startOf(menu, meal);
  if (!start?.count) return start?.name ?? '';
  const n = meal.count ?? start.count.normal;
  const name = start.name.toLowerCase();
  return `${n} ${n === 1 ? name.replace(start.count.many, start.count.one) : name}`;
}

/** The meal in one line, in the order of the counter: "Supergreens, half chicken, half steak, all nine toppings". */
export function mealWords(menu: Menu, meal: BuiltMeal): string {
  const words = [startWords(menu, meal)];
  for (const group of stepsOf(menu, meal).flatMap((s) => s.groups)) {
    const mine = group.parts.filter((row) => pickOf(meal, row.part));
    if (group.all && allIn(menu, meal, group) && mine.every((row) => amountOf(menu, meal, row.part) === 'normal')) {
      words.push(small(group.all));
      continue;
    }
    for (const { part } of mine) {
      const amount = amountOf(menu, meal, part);
      const name = inSentence(menu.parts[part]);
      words.push(amount === 'normal' ? name : `${amount} ${name}`);
    }
  }
  return words.filter(Boolean).join(', ');
}
