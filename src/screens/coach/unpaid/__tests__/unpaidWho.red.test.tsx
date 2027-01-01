/**
 * UNPAID-CHOICE-M, seat LO: a coach has two clients called Nora, and one of them waits. The page opens on that client at
 * once, without the list, so the page itself has to say which Nora it is before anything ends.
 */
import { pageWords, rowWords, sheetWords } from '../unpaidWords';
import type { UnpaidItem } from '../unpaidData';

const nora = (clientName: string): UnpaidItem => ({
  id: clientName, clientId: clientName, clientName, planName: 'Strength Coaching', amountCents: 7900, currency: 'usd',
  unpaidSince: '2026-12-18T17:00:00.000Z', closedSince: '2026-12-28T17:00:00.000Z', planEnded: false, freeNames: ['Getting started'], removing: false,
});
const [BELL, LANE] = [nora('Nora Bell'), nora('Nora Lane')];

it('PIN: the list tells the two apart', () => {
  expect(rowWords(BELL).title).not.toBe(rowWords(LANE).title);
});
it('RED: the page of one client, or its question, tells the two apart', () => {
  const all = (u: UnpaidItem) => JSON.stringify([pageWords(u), sheetWords(u)]);
  expect(all(BELL)).not.toBe(all(LANE));
});
