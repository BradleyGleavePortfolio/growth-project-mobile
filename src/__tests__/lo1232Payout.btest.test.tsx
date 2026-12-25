/**
 * @jest-environment ./src/__tests__/helpers/profileDateZones.cjs
 */
import { payoutDate, payoutDay } from '../lib/money/payoutDay';
import { shortDate } from '../lib/money/moneyCopy';
import { payoutWords } from '../screens/coach/command-center/coachHomeCopy';

const setZone = (globalThis as unknown as { setZone: (zone: string) => void }).setZone;
const ZONES = ['Pacific/Pago_Pago', 'Pacific/Honolulu', 'America/Los_Angeles', 'America/New_York', 'America/Santiago', 'America/St_Johns', 'Europe/London', 'Asia/Beirut', 'Asia/Kolkata', 'Australia/Lord_Howe', 'Pacific/Auckland', 'Pacific/Kiritimati'];
const says = (arrivalDate: string, now: Date) => payoutWords({ arrivalDate } as Parameters<typeof payoutWords>[0], now);
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
afterEach(() => setZone('UTC'));
it.each(ZONES)('%s: every day from Oct 2026 to Dec 2027 is the day of the bank, on Home and on Money', (zone) => {
  setZone(zone);
  const wrong: string[] = [];
  for (let n = 0; n < 456; n += 1) {
    const bank = new Date(Date.UTC(2026, 9, 1 + n));
    const [y, m, d] = [bank.getUTCFullYear(), bank.getUTCMonth(), bank.getUTCDate()];
    const iso = bank.toISOString();
    const at = (off: number, h: number, min: number) => new Date(y, m, d + off, h, min);
    const seen = [
      payoutDate(iso), says(iso, at(0, 1, 1)), says(iso, at(0, 23, 59)), says(iso, at(-1, 1, 1)), says(iso, at(-1, 23, 59)),
      says(iso, at(-2, 23, 59)), says(iso, at(-6, 1, 1)), says(iso, at(-7, 23, 59)),
    ];
    const should = [`${MONTH[m]} ${d}`, 'lands today', 'lands today', 'lands tomorrow', 'lands tomorrow', `lands ${WEEK[bank.getUTCDay()]}`, `lands ${WEEK[bank.getUTCDay()]}`, `lands ${MONTH[m]} ${d}`];
    if (JSON.stringify(seen) !== JSON.stringify(should)) wrong.push(`${iso} ${JSON.stringify(seen)}`);
  }
  expect(wrong).toEqual([]);
});
it('the dates of charges and clients on Money are read as before, also one at exactly midnight UTC; a payout a second off it is a moment', () => {
  setZone('America/Los_Angeles');
  expect([shortDate('2026-10-16T00:00:00.000Z'), shortDate('2026-10-16T12:00:00.000Z')]).toEqual(['Oct 15', 'Oct 16']);
  expect([payoutDate('2026-10-16T00:00:01.000Z'), payoutDate('2026-10-15T23:59:59.000Z'), payoutDate('2026-10-16')]).toEqual(['Oct 15', 'Oct 15', 'Oct 16']);
  expect([payoutDay(null), payoutDay(''), payoutDate('soon')]).toEqual([null, null, null]);
});
