/** BOWL-PAGES: the sentences of the restaurant builder. Pure; names, numbers and the "nothing here" words come from the menu. */
import type { Amount, BuiltMeal, Menu, MenuGroup, MenuStart, MenuStep } from '../../../lib/builtMeal/types';
import {
  allIn, amountOf, factorOf, firstMissing, inSentence, isBare, leftInLimit, mealWords, missingIn, movesOn, offeredParts, partTotal, pickOf, picksOf, portionWords, stepsOf, stepTotal,
} from '../../../lib/builtMeal/rules';

export const AMOUNT: Record<Amount, string> = { half: 'Half', normal: 'Normal', double: 'Double' };
const COUNTS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const countWord = (n: number): string => COUNTS[n] ?? String(n);
export const upper = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);
export const lower = (words: string): string => words.charAt(0).toLowerCase() + words.slice(1);

/** "1,440"; what a swap takes away with a real minus sign. */
export const num = (n: number): string => `${n < 0 ? '\u2212' : ''}${Math.abs(n).toLocaleString('en-US')}`;

/** What the day has left with this meal in it, or how far above its target it is; '' without a target. */
export const leftWords = (left: number | null, today: boolean): string =>
  (left === null ? '' : left < 0 ? `${num(-left)} kcal above target` : `${num(left)} kcal left${today ? ' today' : ''}`);

/** A swap of something the finished meal comes with: its number is a difference. */
const swaps = (menu: Menu, meal: BuiltMeal, key: string): boolean =>
  menu.parts[key].kind === 'none' || stepsOf(menu, meal).some((s) => !!s.comes_with && s.groups.some((g) => g.parts.some((p) => p.part === key)));
const signed = (n: number): string => `${n > 0 ? '+' : ''}${num(n)}`;

/** "180 kcal", "+30 kcal" for a swap; a part the chain gives no number for is said, never 0. */
export function kcalOf(menu: Menu, meal: BuiltMeal, key: string): string {
  if (menu.parts[key].kcal === undefined) return 'no number';
  const { kcal } = partTotal(menu, meal, key);
  return `${swaps(menu, meal, key) ? signed(kcal) : num(kcal)} kcal`;
}
/** The calories of a step; null where the chain gives none for what is in it. */
export function stepKcal(menu: Menu, meal: BuiltMeal, step: MenuStep): string | null {
  const mine = step.groups.flatMap((g) => picksOf(meal, g));
  if (mine.length > 0 && mine.every((p) => menu.parts[p.part].kcal === undefined)) return null;
  const { kcal } = stepTotal(menu, meal, step);
  return step.comes_with ? signed(kcal) : num(kcal);
}

/** "4 oz": what is in the meal, or what a tap would put in. */
export const portionOf = (menu: Menu, meal: BuiltMeal, key: string): string => portionWords(menu.parts[key].portion, factorOf(menu, meal, key));

/** What a screen reader says for a part: "Chicken, half, 2 oz, 90 kcal". */
export function partSpoken(menu: Menu, meal: BuiltMeal, key: string): string {
  const amount = amountOf(menu, meal, key);
  const kcal = kcalOf(menu, meal, key).replace(/^\+(.*)$/, '$1 more').replace(/^\u2212(.*)$/, '$1 less');
  return [menu.parts[key].name, amount === 'normal' ? '' : amount, portionOf(menu, meal, key), kcal].filter(Boolean).join(', ');
}

/** The button that leads on: what comes next, or the menu's own words when nothing is picked. */
export function onward(meal: BuiltMeal, step: MenuStep | undefined, next: string): string {
  const missing = step && missingIn(meal, step);
  if (missing) return missing.more === 1 ? 'Pick one' : `Pick ${countWord(missing.more)} more`;
  return step?.none && isBare(meal, step) ? step.none : next;
}

/** Where the client is and what to do, under the title. What is in the meal is said as far as it fits one line; the halves of one portion stand or go together, and right after the start they stay. */
export function leadWords(menu: Menu, meal: BuiltMeal, step: MenuStep, next: string): [string, string] {
  const steps = stepsOf(menu, meal);
  const wordsOf = (picks: BuiltMeal['picks']): string[] => mealWords(menu, { ...meal, picks }).split(', ');
  const so = [wordsOf([]), ...steps.slice(0, steps.findIndex((s) => s.key === step.key)).flatMap((s) => s.groups).flatMap((g) => {
    const mine = wordsOf(picksOf(meal, g)).slice(1);
    return g.shared && mine.length > 1 ? [mine] : mine.map((word) => [word]);
  })];
  while (so.length > 1 && so.flat().join(', ').length > 30 && !(so.length === 2 && so[1].length > 1)) so.pop();
  if (isBare(meal, step) && step.none && !step.comes_with && whatToDo(menu, meal, step, next) === EACH) return ['Tap each one you had,', 'or go on without.'];
  return [`${so.flat().join(', ')}.`, whatToDo(menu, meal, step, next)];
}
const EACH = 'Tap each one you had.';
function whatToDo(menu: Menu, meal: BuiltMeal, step: MenuStep, next: string): string {
  const [group] = step.groups;
  if (movesOn(step)) return `One tap, then on to ${lower(next)}.`;
  if (step.comes_with) return `Comes with: ${step.comes_with}.`;
  if (group.parts.every((p) => menu.parts[p.part].kind === 'none')) return 'Tap what was left out.';
  if (group.shared && group.most === 2 && step.groups.length === 1) return 'Tap two for half and half.';
  if (step.groups.length === 1 && group.most === 1) return 'Tap the one you had.';
  const room = leftInLimit(menu, meal);
  if (room !== null) return (room > 0 ? `Tap each one. Room for ${countWord(room)}${isBare(meal, step) ? '' : ' more'}.` : 'No room for more.');
  return EACH;
}

/** Nothing was swapped or left out: the meal as it comes ("Keep the bun"). The rule of the look at the whole meal. */
export const asItComes = (menu: Menu, meal: BuiltMeal, step: MenuStep): boolean =>
  isBare(meal, step) && (!!step.comes_with || step.groups.every((g) => g.parts.every((p) => menu.parts[p.part].kind === 'none')));

/** A step on the look at the whole meal: what was picked, in few words (after `before`, "Footlong, Italian"), and the list under it when there are many. */
export function stepWords(menu: Menu, meal: BuiltMeal, step: MenuStep, before = ''): { said: string; list: string } {
  const named = (key: string): string => `${amountOf(menu, meal, key) === 'normal' ? '' : `${amountOf(menu, meal, key)} `}${inSentence(menu.parts[key])}`;
  const mineOf = (g: MenuGroup): string[] => g.parts.filter((p) => pickOf(meal, p.part)).map((p) => p.part);
  const mine = step.groups.flatMap(mineOf);
  if (mine.length === 0) return { said: missingIn(meal, step) ? (before ? `${before}, nothing yet` : 'Nothing yet') : step.comes_with ?? step.none ?? 'Nothing yet', list: '' };
  if (mine.length <= 2) return { said: upper([...(before ? [before] : []), ...mine.map(named)].join(', ')), list: '' };
  const [first, ...rest] = step.groups;
  const out = first.all ? offeredParts(menu, meal, first).filter((p) => !pickOf(meal, p.part)) : [];
  const said = first.all && allIn(menu, meal, first) ? [first.all, ...rest.flatMap(mineOf).map(named)].join(', ')
    : upper(`${countWord(mine.length)}${out.length === 1 ? `, no ${inSentence(menu.parts[out[0].part])}` : ''}`);
  return { said, list: `${upper(mine.map(named).join(', '))}.` };
}

/** The parts of a step the chain gives no number for. */
export const numberless = (menu: Menu, meal: BuiltMeal, step: MenuStep): string[] =>
  step.groups.flatMap((g) => picksOf(meal, g)).filter((p) => menu.parts[p.part].kcal === undefined).map((p) => inSentence(menu.parts[p.part]));

/** What each of two that share one portion is. */
export function shareWords(menu: Menu, meal: BuiltMeal, group: MenuGroup): string {
  const mine = picksOf(meal, group);
  if (mine.length < 2) return '';
  return factorOf(menu, meal, mine[0].part) < 1 ? 'Half a portion each.' : 'A whole portion each.';
}

/** "Each portion is 4 oz." when that is so for every part of the step. */
export function samePortion(menu: Menu, meal: BuiltMeal, step: MenuStep): string {
  const all = step.groups.flatMap((g) => g.parts).map((p) => portionOf(menu, { ...meal, picks: [] }, p.part));
  return all.length > 1 && all[0] && all.every((w) => w === all[0]) ? `Each portion is ${all[0]}.` : '';
}

/** A length has no calories of its own: they come with the bread. */
export const startHasKcal = (menu: Menu, start: MenuStart): boolean => !!start.kcal || !menu.forms[start.form].steps.some(movesOn);
export const sourceWords = (menu: Menu): string => `Numbers from ${menu.name}'s ${menu.source.words}.`;
/** What the whole meal still waits for. */
export const waitsFor = (menu: Menu, meal: BuiltMeal): string =>
  (meal.start ? `Pick your ${lower(firstMissing(menu, meal)?.short ?? menu.start.short)}` : menu.start.title);
/** The picks of a step as one word, to see whether they were changed. */
export const asPicked = (meal: BuiltMeal, step: MenuStep): string =>
  step.groups.flatMap((g) => picksOf(meal, g)).map((p) => `${p.part}:${p.amount}`).sort().join(' ');
