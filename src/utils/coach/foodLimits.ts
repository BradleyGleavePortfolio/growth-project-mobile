/**
 * FOOD-LIMITS-M (owner #203-D113, option 1): what a client cannot or will not eat, said where a coach writes and gives a
 * meal plan. It is said and never blocks, and no word here sounds as if the app had looked at the meals.
 *
 * Safety: there are four answers, and whatever is not understood is `unread`, never `none`. The server keeps an empty list
 * for a client nobody has asked, too: `none` stands only for an answer, by the one rule the client's own Profile goes by
 * (lib/profileCompletion). The names are those of the one list (lib/foodRestrictions).
 */
import type { CurrentUser } from '../../hooks/useCurrentUser';
import { restrictionName, restrictionNames } from '../../lib/foodRestrictions';
import { resolveProfileFields } from '../../lib/profileCompletion';

export type FoodLimits = { kind: 'named'; names: string[] } | { kind: 'none' | 'not_said' | 'unread' };
export const UNREAD: FoodLimits = { kind: 'unread' };

/** The ways of eating a client picks at sign-up that leave foods out; they are choices of the one list, too. */
const WAYS = ['vegetarian', 'vegan', 'pescatarian'];

/** The answer in a client's profile as the server sends it: the row, or null for a client who has none yet. */
export function foodLimitsOf(profile: unknown): FoodLimits {
  if (profile === null) return { kind: 'not_said' };
  const saved = (profile as { dietary_restrictions?: unknown } | undefined)?.dietary_restrictions;
  if (!Array.isArray(saved) || !saved.every((word) => typeof word === 'string')) return UNREAD;
  const pattern = (profile as { dietary_pattern?: unknown }).dietary_pattern;
  const way = typeof pattern === 'string' && WAYS.includes(pattern) ? [pattern] : [];
  if (saved.length === 0) {
    const answered = resolveProfileFields(profile as NonNullable<CurrentUser['profile']>).diet_restrictions;
    if (answered === undefined || way.length === 0) return { kind: answered === undefined ? 'not_said' : 'none' };
  }
  const names = restrictionNames([...way, ...saved]);
  if (names.length === 0) return UNREAD;
  return names[0] === restrictionName('None') ? { kind: 'none' } : { kind: 'named', names: names.map((name) => name.toLowerCase()) };
}

const SOMETHING_ELSE = restrictionName('other').toLowerCase();
/** The client wrote what it is: only the sign-up answers hold that text (ownWords). */
export const saysSomethingElse = (limits: FoodLimits) => limits.kind === 'named' && limits.names.includes(SOMETHING_ELSE);

/**
 * What the client wrote for "Something else", from the sign-up answers the coach may read. The server puts it in straight
 * quotes behind the names (its consultation-view.ts), so it runs from the first quote to the last. It is shown as it is.
 */
export function ownWords(view: { chapters: { answers: { screen: string; answer_label: string }[] }[] }): string | undefined {
  const label = view.chapters.flatMap((chapter) => chapter.answers).find((answer) => answer.screen === 'N2')?.answer_label;
  return /"([\s\S]*)"/.exec(label ?? '')?.[1].trim() || undefined;
}

// ── Words (listed under "New words for the owner") ──

const sentence = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
export const CHECK_THE_MEALS = 'The app does not check the meals. Please look at each one.';
export const MAYBE_OLD = 'This may be out of date.';

/** At a client's own row. A client who named none has nothing there. */
export const limitsAtRow = (limits: FoodLimits): string | undefined => (limits.kind === 'named' ? sentence(limits.names.join(', '))
  : { none: undefined, not_said: 'Has not said yet what to avoid', unread: 'Could not be read' }[limits.kind]);
/** The same behind the client's name, for a screen reader. */
export const limitsSpoken = (limits: FoodLimits): string | undefined => (limits.kind === 'named' ? `food limits: ${limits.names.join(', ')}`
  : { none: undefined, not_said: 'has not said yet what to avoid', unread: 'food limits could not be read' }[limits.kind]);
/** In the client's file, where an empty place would be a riddle. */
export const limitsInFile = (limits: FoodLimits): string =>
  (limits.kind === 'none' ? 'None named' : limits.kind === 'not_said' ? 'Has not said yet' : limitsAtRow(limits) ?? '');

/** `other`: the text behind "something else", once it is read. */
export interface Eater { id: string; name: string; limits: FoodLimits; other?: string }
/** `lead` is the heavier part. `names`: it names a limit. `unread`: there is something to read again. `quiet`: nothing to look out for. */
export interface Said { lead: string; text: string; names?: boolean; unread?: boolean; quiet?: boolean }
export const NONE_READ: Said = { lead: 'The food limits could not be read.', text: '', unread: true };
/** From one more on they are counted, not named. */
export const MOST_BY_NAME = 4;

/**
 * What a meal plan page says of the clients it is for. `everyone` holds the names of the whole roster: clients with one
 * first name are told apart by the whole name. `short`: the one line of the page where the meal is chosen.
 */
export function sayLimits(eaters: Eater[], everyone: string[], short = false, total = eaters.length): Said {
  const first = (name: string) => name.split(' ')[0];
  const who = ({ name }: Eater) => (everyone.filter((other) => first(other) === first(name)).length > 1 ? name : first(name));
  const list = (e: Eater) => {
    const names = e.limits.kind === 'named' ? e.limits.names : [];
    const other = e.other ? `${SOMETHING_ELSE} (“${e.other}”)` : `${SOMETHING_ELSE}, ask ${who(e)} what it is`;
    return [...names.filter((name) => name !== SOMETHING_ELSE), ...(saysSomethingElse(e.limits) ? [other] : [])].join(', ');
  };
  const [named, notSaid, unread] = (['named', 'not_said', 'unread'] as const).map((kind) => eaters.filter((e) => e.limits.kind === kind));
  const is = { names: named.length > 0, unread: unread.length > 0 };

  if (eaters.length === 1 && !short) {
    const [one] = eaters;
    if (named.length) return { ...is, lead: `${who(one)}’s food limits.`, text: `${sentence(list(one))}.` };
    if (notSaid.length) return { ...is, lead: `${who(one)} has not said yet what to avoid.`, text: 'Please ask first.' };
    if (unread.length) return { ...is, lead: `${who(one)}’s food limits could not be read.`, text: '' };
    return { lead: '', text: `${who(one)} named no food limits.`, quiet: true };
  }
  if (unread.length === eaters.length) return NONE_READ;
  const talking = named.length + notSaid.length + unread.length;
  if (talking === 0) return { lead: '', text: 'No food limits named.', quiet: true };
  if (talking > MOST_BY_NAME) {
    const [lead, ...rest] = ([[named.length, 'has food limits', 'have food limits'], [notSaid.length, 'has not said yet', 'have not said yet'],
      [unread.length, 'could not be read', 'could not be read']] as const).filter(([n]) => n > 0)
      .map(([n, one, many], i) => `${n}${i ? '' : ` of ${total}`} ${n === 1 ? one : many}.`);
    return { ...is, lead, text: rest.join(' ') };
  }
  const each = [...named.map((e) => `${who(e)}: ${list(e)}.`), ...notSaid.map((e) => `${who(e)} has not said yet.`),
    ...unread.map((e) => `${who(e)}’s could not be read.`)].join(' ');
  const lead = short ? (named.length ? `${who(named[0])}:` : '') : 'Food limits.';
  return { ...is, lead, text: short ? each.slice(lead.length).trim() : each };
}
