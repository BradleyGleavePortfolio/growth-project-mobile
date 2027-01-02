/**
 * PHONE-ONLY: the time beside a message that the coach's search found, on an iPhone. Its formatToParts (Hermes,
 * PlatformIntlApple.mm) calls a weekday or a month that stands alone "literal", so neither was found and the time was empty.
 */
import { whenOf } from '../CoachCommunitySearchScreen';

jest.mock('../../../api/schedulingApi', () => ({ resolveClientTimezone: () => 'America/New_York' }));

const real = Intl.DateTimeFormat.prototype.formatToParts;
beforeEach(() => {
  jest.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts').mockImplementation(function (this: Intl.DateTimeFormat, d) {
    const parts = real.call(this, d);
    return parts.length === 1 && /^(weekday|month)$/.test(parts[0].type) ? [{ ...parts[0], type: 'literal' }] : parts;
  });
});
afterEach(() => jest.restoreAllMocks());

it.each([
  ['2026-11-12T13:02:00Z', '8:02'],
  ['2026-11-12T23:30:00Z', '6:30'],
  ['2026-11-09T15:00:00Z', 'Mon'],
  ['2026-11-04T15:00:00Z', 'Nov 4'],
])('%s reads %s', (at, words) => {
  expect(whenOf(at, new Date('2026-11-13T01:00:00Z'))).toBe(words);
});
