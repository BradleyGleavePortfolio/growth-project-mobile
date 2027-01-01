/**
 * Every word a coach reads about a plan that stayed unpaid (sheet 93, W1 to W17). The two questions are the owner's own
 * (#203-E233). They say "them", so the client's name always stands on the page with them. A name goes into a sentence here,
 * by a function, and nowhere else.
 */
import { formatPlainAmount, formatPlainDay } from '../../../entitlements/dunning/dunningApi';
import { firstNameOrNull, nameOrNull } from '../../../utils/userName';
import type { Answer, Choice, UnpaidItem } from './unpaidData';

const NEXT = 'Choose what happens next';
const joined = (names: readonly string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
/** One client without a name is "This client" at the start of a sentence and "this client" in it. */
const Who = (u: UnpaidItem) => firstNameOrNull(u.clientName) ?? 'This client';
const who = (u: UnpaidItem) => firstNameOrNull(u.clientName) ?? 'this client';
/** Said in full where the coach decides: one client waiting opens without the list, and two clients may
 *  share one first name. In the sentence, not the title: a second line of the title pushes Keep off a small phone. */
const fullName = (u: UnpaidItem) => nameOrNull(u.clientName);
/** "Starter plan" ends in the word already: never "Starter plan plan". */
const onPlan = (names: string) => (/plans?\s*$/i.test(names) ? names : `${names} plan`);
/** "both" is two: with a second free package it is all of them. */
const both = (u: UnpaidItem) => (u.freeNames.length > 1 ? 'all' : 'both');
const planLine = (u: UnpaidItem) => [u.planName, formatPlainAmount(u.amountCents, u.currency)].filter(Boolean).join(', ');
const buyAgain = (u: UnpaidItem) => `${u.planName} has ended. ${Who(u)} can buy it again.`;

/** W1 and W2: the card on the Home. */
export const cardWords = (waiting: readonly UnpaidItem[]) => ({
  title: waiting.length === 1 ? `${Who(waiting[0])}'s plan is unpaid` : `${waiting.length} unpaid plans`, line: NEXT,
});

/** W3: the list. */
export const LIST = { title: 'Unpaid plans', intro: `${NEXT}, one client at a time.` };
export const countLine = (n: number) => `${n} ${n === 1 ? 'client' : 'clients'}`;
export const rowWords = (u: UnpaidItem) => ({
  title: fullName(u) ?? 'This client',
  lines: [planLine(u), u.removing ? 'Being removed' : `Unpaid since ${formatPlainDay(u.unpaidSince)}`],
});

/** W4 to W8: the page of one client. */
export const pageWords = (u: UnpaidItem) => ({
  title: `${Who(u)}'s plan is unpaid`,
  plan: planLine(u),
  what: `Unpaid since ${formatPlainDay(u.unpaidSince)}. On ${formatPlainDay(u.closedSince)} the plan closed for ${fullName(u) ?? 'this client'} by itself. ${joined(u.freeNames)} ${u.freeNames.length > 1 ? 'are' : 'is'} still open.`,
  remove: {
    title: 'Remove them from the active client roster?',
    line: `Ends ${u.planEnded ? `${joined(u.freeNames)} too` : `${both(u)} plans`}. No card is charged later.`,
  },
  keep: {
    title: `Keep them on the ${onPlan(joined(u.freeNames))}?`,
    line: `Ends this alert. ${u.planEnded ? buyAgain(u) : `If ${who(u)} pays later, ${u.planName} opens again.`}`,
  },
  stays: `Everything ${who(u)} logged stays, whichever you choose.`,
});

/** W9: the question before Remove. */
export const sheetWords = (u: UnpaidItem) => ({
  title: `Remove ${fullName(u) ?? 'this client'}?`,
  lines: [
    `${Who(u)} leaves your active client roster and moves to Archived.`,
    `${joined(u.freeNames)} ${u.freeNames.length > 1 ? 'end' : 'ends'} today and cannot be given to ${who(u)} again.`,
    `${u.planName} ${u.planEnded ? 'has ended' : 'ends today'}. No card is charged for it later.`,
    `Everything ${who(u)} logged stays.`,
  ],
  button: `Remove ${who(u)}`,
  back: 'Go back',
});

/** W10: said while the choice is on its way. */
export const runningWords = (u: UnpaidItem, choice: Choice) => (choice === 'remove' ? `Removing ${who(u)}` : 'Saving your choice');

/** W11 to W15 and W17: what came of it. `others`: somebody else still waits, so "No unpaid plans" would not be true. */
export function answerWords({ kind, item: u }: Extract<Answer, { item: UnpaidItem }>, others: boolean): { title: string; strong?: string; text: string } {
  switch (kind) {
    case 'kept': return {
      title: `${Who(u)} stays on ${joined(u.freeNames)}`, strong: 'No more alerts about this plan',
      text: u.planEnded ? buyAgain(u) : `If ${who(u)} pays later, ${u.planName} opens again by itself.`,
    };
    case 'removed': return {
      title: `${Who(u)} is off your active roster`, strong: both(u) === 'all' ? 'All plans have ended' : 'Both plans have ended',
      text: `No card is charged later. What ${who(u)} logged stays.`,
    };
    case 'paid': return { title: `${Who(u)} has paid`, strong: 'Nothing was changed', text: `${u.planName} is open again.` };
    case 'chosen': return { title: 'Already chosen', text: `A choice for ${who(u)} was made before. Nothing was changed now.` };
    case 'removing': return { title: `${Who(u)} is being removed`, text: 'The payments are still being stopped. This finishes by itself.' };
    default: return others ? { title: 'Nothing was changed', text: `There is nothing to choose for ${who(u)} right now.` } : NOBODY;
  }
}

/** W16: nothing was changed, or nobody answered: the page stays and the same tap can be made again. */
export const AGAIN = {
  unchanged: 'Nothing was changed. Try again in a minute.',
  unanswered: 'No answer came. Check your connection and try again.',
  list: 'Unpaid plans could not be loaded.',
};

/** W17: nobody waits any more. */
export const NOBODY = { title: 'No unpaid plans', text: 'There is nothing to choose right now.' };
