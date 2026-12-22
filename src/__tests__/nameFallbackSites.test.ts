/**
 * NAME-FALLBACK-M (t4, t5, t6): the name sites that draw from a plain helper.
 *   - t4, the coach's own name: the setup's first card, K0 ("Welcome, Sam." or "Welcome."), from
 *     coachConsultation/flow firstNameOf; the coach Overview's greeting line ("Good morning, Sam" or the greeting
 *     alone), from coachHomeCopy greetingOverline, which OverviewScreen feeds firstName or name.
 *   - t5, the coach's name shown to a client: the Train tab's lines ("When Sam sends a plan", "your coach" before a
 *     name), from TrainToday trainCoachName on GET /scheduling/my-coaches rows.
 * A saved name that is an address gives each site its own no-name words; a real name is unchanged.
 */
jest.mock('expo-font', () => ({ useFonts: () => [true] }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1 }));

import { firstNameOf } from '../lib/coachConsultation/flow';
import { greetingOverline, overlinePair } from '../screens/coach/command-center/coachHomeCopy';
import { trainCoachName } from '../screens/client/train/TrainToday';

const ADDRESS = 'coach.sam@example.org';
const RELAY = 'x7k2q9@privaterelay.example.org';
const NOW = new Date(2026, 11, 21, 9, 0);

describe('t4: the setup welcome (K0) names no address', () => {
  it.each([
    ['the address', { name: ADDRESS }],
    ['a relay address', { name: RELAY }],
    ['the address in firstName', { firstName: ADDRESS, name: ADDRESS }],
  ])('a saved name that is %s gives K0 no name ("Welcome.")', (_l, user) => {
    expect(firstNameOf(user)).toBe('');
  });

  it('t6: a real name is unchanged', () => {
    expect(firstNameOf({ name: 'Sam Carter' })).toBe('Sam');
    expect(firstNameOf({ firstName: ' Sam ', name: 'Samuel Carter' })).toBe('Sam');
    expect(firstNameOf({ name: '  ' })).toBe('');
    expect(firstNameOf(null)).toBe('');
  });
});

describe("t4: the coach Overview's greeting names no address", () => {
  it.each([ADDRESS, RELAY, `  ${ADDRESS}  `])('a saved name "%s" gives the greeting alone', (name) => {
    expect(greetingOverline(name)).toBe(greetingOverline(null));
    expect(greetingOverline(name)).not.toMatch(/@/);
    expect(overlinePair(NOW, name, 1000)[1]).toBe(greetingOverline(null));
  });

  it('t6: a real name is unchanged', () => {
    expect(greetingOverline('Sam Carter')).toBe(`${greetingOverline(null)}, Sam`);
    expect(overlinePair(NOW, 'Sam', 1000)[1]).toBe(`${greetingOverline(null)}, Sam`);
  });
});

describe("t5: the Train tab names no coach address to the client", () => {
  const coaches = (name: string) => [{ coach_id: 'k1', name }];
  it.each([ADDRESS, RELAY])('a coach saved as "%s" gives no name, so the lines say "your coach"', (name) => {
    expect(trainCoachName(coaches(name), 'k1')).toBeNull();
    expect(trainCoachName(coaches(name), null)).toBeNull();
  });

  it('t6: a real coach name is unchanged', () => {
    expect(trainCoachName(coaches('Sam Carter'), 'k1')).toBe('Sam');
    expect(trainCoachName([], 'k1')).toBeNull();
  });
});
