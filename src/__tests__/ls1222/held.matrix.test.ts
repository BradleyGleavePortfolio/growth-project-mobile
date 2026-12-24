/** LS on #1222, point 1: the phone's "held" against the server's own calculator, for every combination of the answers. */
import { caloriesHeld } from '../../lib/consultation/engine';
import { macroRomanLine } from '../../lib/consultation/copy';
import { fullAnswers } from '../../lib/consultation/__fixtures__/consultFixtures';
import { computeMacros, resolveMacroInputs } from './serverCalculator';

const PAGES = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'];
const GOALS = ['fat_loss', 'muscle_gain', 'maintenance', 'performance'];
// Around 18 on a leap day, on the first and the last day of a year, and far from it.
const BORN = ['2008-10-01', '2008-02-29', '2008-12-31', '2009-01-01', '2012-05-05', '1988-03-14', '1950-06-30'];
const MADE = ['2026-02-28T23:59:59.000Z', '2026-03-01T00:00:00.000Z', '2026-09-30T23:59:59.999Z', '2026-10-01T00:00:00.000Z',
  '2026-12-31T00:00:00.000Z', '2027-01-01T00:00:00.000Z', '2026-12-30T23:30:00.000Z'];

it('4 goals, 128 sets of safety answers, 7 birthdays, 7 moments: the phone says held exactly when the server holds', () => {
  let n = 0;
  const wrong: string[] = [];
  for (const G1 of GOALS) for (const B2 of BORN) for (const at of MADE) for (let bits = 0; bits < 128; bits += 1) {
    const page = Object.fromEntries(PAGES.map((p, i) => [p, bits & (1 << i) ? 'yes' : 'no']));
    const resolved = resolveMacroInputs({ current_weight_lbs: 172, target_weight_lbs: 150, height_cm: 167.6,
      date_of_birth: new Date(`${B2}T00:00:00.000Z`), sex: 'female', activity_level: 'moderate', goal_type: G1 }, new Date(at));
    if (!resolved.ok) throw new Error(JSON.stringify(resolved));
    const r = computeMacros({ ...resolved.inputs, screening_yes: bits > 0 }) as unknown as { maintenance_hold?: boolean; no_deficit_under_18?: boolean };
    const server = !!(r.maintenance_hold || r.no_deficit_under_18);
    if (caloriesHeld(fullAnswers({ G1, B2, ...page }), new Date(at)) !== server) wrong.push(`${G1} ${B2} ${at} ${bits} server ${server}`);
    n += 1;
  }
  expect(n).toBe(4 * 7 * 7 * 128);
  expect(wrong).toEqual([]);
});

it('missing answers: never a promise to lose or gain that nobody can stand for', () => {
  const at = new Date('2026-09-30T19:00:00.000Z');
  const said = (over: Record<string, unknown>) => macroRomanLine(over.G1, 'Maya', false, caloriesHeld(fullAnswers(over as never), at));
  expect(said({ G1: undefined })).not.toMatch(/lose fat|build muscle/);
  expect(said({ G1: 'fat_loss', B2: undefined })).not.toMatch(/lose fat|build muscle/);
  expect(said({ G1: 'fat_loss', B2: 'x' })).not.toMatch(/lose fat|build muscle/);
  expect(caloriesHeld({}, at)).toBe(false);
  expect(macroRomanLine(undefined, null, false, caloriesHeld({}, at))).not.toMatch(/lose fat|build muscle/);
});
