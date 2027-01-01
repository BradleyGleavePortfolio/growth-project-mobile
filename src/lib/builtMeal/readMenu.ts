/**
 * BOWL-PHONE: what comes from the server (or from this phone's storage) is read here, once. An index or a menu that
 * does not hold together is no menu: the builder's door stays shut and nothing else of the page changes.
 */
import { AMOUNTS, type Amount, type BuiltMeal, type ChainEntry, type Menu, type Usual } from './types';

type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter(isText) : []);
const isNumber = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v);

/** The index, or null when this server has none (the older server answers the address with an empty body). */
export function readIndex(data: unknown): ChainEntry[] | null {
  const chains = isRow(data) ? data.chains : undefined;
  if (!Array.isArray(chains)) return null;
  return chains.filter((c): c is Row => isRow(c) && isText(c.key) && isText(c.name)).map((c) => ({
    key: c.key as string,
    name: c.name as string,
    also: texts(c.also),
    numbers: c.numbers === true && isText(c.version),
    ...(isText(c.version) ? { version: c.version } : {}),
  }));
}

const NUMBERS = ['kcal', 'protein_g', 'carbs_g', 'fat_g'];
/** A number is there or left out; anything else beside it (null, a word) is no number. */
const numbersRight = (row: Row): boolean => NUMBERS.every((k) => row[k] === undefined || isNumber(row[k]));
const amountsRight = (v: unknown): boolean => Array.isArray(v) && v.length > 0 && v.every((a) => (AMOUNTS as readonly unknown[]).includes(a));

function groupRight(group: unknown, parts: Row): boolean {
  return isRow(group) && isText(group.key) && isNumber(group.least) && (group.most === null || isNumber(group.most))
    && amountsRight(group.amounts) && (group.amounts_shared === undefined || amountsRight(group.amounts_shared))
    && Array.isArray(group.parts) && group.parts.length > 0
    && group.parts.every((p) => isRow(p) && isText(p.part) && isRow(parts[p.part]) && (p.amounts === undefined || amountsRight(p.amounts)));
}

const stepRight = (step: unknown, parts: Row): boolean =>
  isRow(step) && isText(step.key) && isText(step.title) && (step.times === undefined || isNumber(step.times))
  && Array.isArray(step.groups) && step.groups.length > 0 && step.groups.every((g) => groupRight(g, parts));

const formRight = (form: unknown, parts: Row): boolean =>
  isRow(form) && Array.isArray(form.steps) && form.steps.every((s) => stepRight(s, parts))
  && (form.limit === undefined || (isRow(form.limit) && isNumber(form.limit.most) && Array.isArray(form.limit.groups)));

const countRight = (count: unknown): boolean =>
  count === undefined || (isRow(count) && Array.isArray(count.choices) && count.choices.every(isNumber) && isNumber(count.normal)
    && isNumber(count.of) && (count.of as number) > 0 && isText(count.one) && isText(count.many));

/** A whole menu whose every pick can be counted, or null. */
export function readMenu(data: unknown): Menu | null {
  if (!isRow(data) || !isText(data.key) || !isText(data.name) || !isText(data.version)) return null;
  const { parts, forms, start, source } = data;
  if (!isRow(parts) || !isRow(forms) || !isRow(start) || !isRow(source) || !isText(source.words)) return null;
  const partsRight = Object.values(parts).every((p) => isRow(p) && isText(p.name) && numbersRight(p));
  const formsRight = Object.values(forms).every((f) => formRight(f, parts));
  const startsRight = Array.isArray(start.choices) && start.choices.length > 0 && start.choices.every((s) =>
    isRow(s) && isText(s.key) && isText(s.name) && isText(s.line) && isText(s.form) && isRow(forms[s.form]) && numbersRight(s) && countRight(s.count));
  return partsRight && formsRight && startsRight ? ({ ...data, also: texts(data.also) } as unknown as Menu) : null;
}

/** The picks of a saved meal, as the builder opens them; null when the answer holds none. */
export function readMeal(data: unknown): BuiltMeal | null {
  if (!isRow(data) || !isText(data.start) || !Array.isArray(data.picks)) return null;
  const picks = data.picks.filter((p): p is Row => isRow(p) && isText(p.part))
    .map((p) => ({ part: p.part as string, amount: (amountsRight([p.amount]) ? p.amount : 'normal') as Amount }));
  return { start: data.start, ...(isNumber(data.count) ? { count: data.count as number } : {}), picks };
}

/** GET /me/foods/built: the chains where the client turned the usual off. None: this server does not take "off" yet. */
export const readNoUsual = (data: unknown): string[] | undefined => (isRow(data) && Array.isArray(data.no_usual) ? texts(data.no_usual) : undefined);

/** GET /me/foods/built, as it answers or as this phone kept it. */
export function readUsuals(data: unknown): Usual[] {
  const rows = isRow(data) && Array.isArray(data.usuals) ? data.usuals : [];
  return rows.flatMap((u): Usual[] => {
    const meal = isRow(u) ? readMeal(u.meal ?? u) : null;
    if (!meal || !isRow(u) || !isText(u.food_item_id) || !isText(u.chain) || !isText(u.name) || !NUMBERS.every((k) => isNumber(u[k]))) return [];
    const last = isRow(u.last) && isText(u.last.date) && isText(u.last.meal_type) ? { date: u.last.date, meal_type: u.last.meal_type } : null;
    const [kcal, protein_g, carbs_g, fat_g] = NUMBERS.map((k) => u[k] as number);
    return [{
      food_item_id: u.food_item_id, chain: u.chain, chain_name: isText(u.chain_name) ? u.chain_name : u.chain, name: u.name,
      words: isText(u.words) ? u.words : '', meal, kcal, protein_g, carbs_g, fat_g, last,
    }];
  });
}
