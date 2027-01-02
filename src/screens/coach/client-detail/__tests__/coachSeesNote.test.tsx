/**
 * COACH-SEES-NOTE-M: at the end of a coach's workout the client says how hard it was and writes a note for the coach. The
 * coach reads both on that workout in the client's file. The real tab over the file's real read, with the server's answer
 * (GET /coach/clients/:id/summary) in its two shapes: the values on the workout itself, and, from a server that does not
 * send them there yet, only on the planned day the workout's exercises name.
 */
import React, { useEffect } from 'react';
import { View } from 'react-native';
import { cleanup, render, waitFor, within } from '@testing-library/react-native';
import { coachApi } from '../../../../services/api';
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';
import { testColors } from '../../../client/wearables/recoveryTestColors';
import { WorkoutsTab } from '../WorkoutsTab';
import { makeStyles } from '../styles';
import { useClientDetailData } from '../useClientDetailData';

/** The "Line by line" pages, which give the three answers; off in the app until LINE-ON-M. */
let mockLinePages = false;
jest.mock('../../../client/active-workout/line/lineSwitch', () => ({ get LINE_PAGES() { return mockLinePages; } }));

jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../../../client/wearables/recoveryTestColors').testColors,
  semanticColors: jest.requireActual('../../../../theme/tokens').lightTokens,
}) }));
jest.mock('../../../../services/api', () => ({ coachApi: { getClientSummary: jest.fn(), getClientTimeline: jest.fn() } }));
jest.mock('../../../../services/commandCenterApi', () => ({ commandCenterApi: {} }));
jest.mock('../../../../store/coachStore', () => ({
  useCoachStore: { getState: () => ({ clients: [{ id: 'client-a', status: 'active' }], loadError: null, loadClients: jest.fn() }) },
}));

type Extra = Record<string, unknown>;
const KNEE = 'Left knee hurt on the last set, stopped early.';
/** One logged exercise; `day` is the planned day it came from, null for one the client added or swapped in. */
const lift = (day: string | null, extra: Extra = {}) => ({
  id: `set-${day}`, exercise_name: 'Back squat', sets_completed: 3, weight_per_set: [185, 185, 185], reps_per_set: [5, 5, 5],
  notes: '', plan_assignment_id: day, ...extra,
});
const workout = (id: string, exercises: unknown[], extra: Extra = {}) => ({
  id, workout_name: 'Lower A', date: '2026-12-21T00:00:00.000Z', created_at: '2026-12-21T18:00:00.000Z', duration_minutes: 52,
  notes: '', exercises, ...extra,
});
const planned = (id: string, extra: Extra = {}) => ({ id, workout_plan_id: 'plan', post_rpe: null, post_notes: null, ...extra });
const AHEAD = Array.from({ length: 20 }, (_, i) => planned(`ahead-${i}`));

const read = coachApi.getClientSummary as jest.Mock;
function ClientFile() {
  const { workoutSessions, loadData } = useClientDetailData('client-a', testColors, 'coach-a');
  useEffect(() => { void loadData(); }, [loadData]);
  return (
    <View style={{ flex: 1, paddingHorizontal: 16 }}>
      <WorkoutsTab colors={testColors} styles={makeStyles(testColors)} clientName="Jordan Reyes" workoutSessions={workoutSessions} />
    </View>
  );
}
const openFile = async (recent_workouts: unknown[], recent_assignments?: unknown[]) => {
  read.mockResolvedValue({ data: { client_name: 'Jordan Reyes', recent_workouts, recent_assignments } });
  const v = await render(<ClientFile />);
  await waitFor(() => expect(v.queryAllByText('Volume (lb)')).toHaveLength(recent_workouts.length));
  return v;
};
type Opened = Awaited<ReturnType<typeof openFile>>;
const say = (node: { children: unknown[] }): string => node.children.map((c) => (typeof c === 'string' ? c : say(c as never))).join('');
/** What VoiceOver reads on one workout's card, in its order (the day tile is hidden from it). */
const spoken = (v: Opened, id: string) => within(v.getByTestId(`coach-session-${id}`)).getAllByText(/[\s\S]/).map((t) => say(t as never));
const TOP = ['Lower A', `Dec 21${new Date().getFullYear() === 2026 ? '' : ', 2026'} · 52 min`, 'Done'];
const NUMBERS = ['1', 'Exercises', '3', 'Sets', '2,775', 'Volume (lb)', 'Back squat', '3 sets · 185 lb x 5, 185 lb x 5, 185 lb x 5'];
/** What the client said, on the card: the lines between its top and its numbers. */
const said = (v: Opened, id: string) => {
  const all = spoken(v, id);
  expect(all.slice(0, 3)).toEqual(TOP);
  return all.slice(3, all.indexOf('Exercises') - 1);
};

beforeEach(() => { jest.clearAllMocks(); mockLinePages = false; });

it('the coach reads how hard the workout was and the whole note, above the numbers, also with twenty days planned ahead', async () => {
  const v = await openFile([workout('w', [lift('d')], { post_rpe: 9, post_notes: KNEE })], AHEAD);
  expect(spoken(v, 'w')).toEqual([...TOP, 'How hard: 9 of 10', `Note for the coach: ${KNEE}`, ...NUMBERS]);
  expect(read).toHaveBeenCalledTimes(1);
  expect(coachApi.getClientTimeline).not.toHaveBeenCalled();
});

it('a server that has them on the planned day only: each workout has its own, two of one name on one day too', async () => {
  const days = [planned('later'), planned('d2', { post_rpe: 4, post_notes: 'Easy.' }), planned('d1', { post_rpe: 9, post_notes: KNEE })];
  const v = await openFile([
    // One exercise swapped for another and one added: the rest still names the day.
    workout('am', [lift(null, { exercise_name: 'Leg press' }), lift('d1'), lift(null, { exercise_name: 'Plank' })]),
    workout('pm', [lift('d2')]),
    workout('own', [lift(null)]),
  ], days);
  expect(said(v, 'am')).toEqual(['How hard: 9 of 10', `Note for the coach: ${KNEE}`]);
  expect(said(v, 'pm')).toEqual(['How hard: 4 of 10', 'Note for the coach: Easy.']);
  expect(said(v, 'own')).toEqual([]);
});

const FULL = planned('d', { post_rpe: 9, post_notes: KNEE });
it.each<[string, unknown, unknown[] | undefined, string[]]>([
  ['a rating alone', workout('w', [lift('d')], { post_rpe: 1, post_notes: null }), [], ['How hard: 1 of 10']],
  ['a note alone', workout('w', [lift('d')], { post_rpe: null, post_notes: ` ${KNEE}\n` }), [], [`Note for the coach: ${KNEE}`]],
  ['neither', workout('w', [lift('d')], { post_rpe: null, post_notes: null }), [], []],
  ['a rating of 0 and a note of blanks', workout('w', [lift('d')], { post_rpe: 0, post_notes: ' \n ' }), [], []],
  ['a rating under 0', workout('w', [lift('d')], { post_rpe: -3 }), [], []],
  ['a rating of 11', workout('w', [lift('d')], { post_rpe: 11 }), [], []],
  ['a rating of 7.5', workout('w', [lift('d')], { post_rpe: 7.5 }), [], []],
  ['a rating and a note of another kind', workout('w', [lift('d')], { post_rpe: '9', post_notes: 9 }), [], []],
  ['a server that says there is none: no look at the planned days', workout('w', [lift('d')], { post_rpe: null, post_notes: null }), [FULL], []],
  ['exercises of two planned days: no guess', workout('w', [lift('d'), lift('e')]), [FULL, planned('e')], []],
  ['only exercises of the client', workout('w', [lift(null)]), [FULL], []],
  ['a planned day out of reach of an older server', workout('w', [lift('d')]), AHEAD, []],
  ['an answer without planned days', workout('w', [lift('d')]), undefined, []],
])('%s', async (_case, row, days, lines) => {
  expect(said(await openFile([row], days), 'w')).toEqual(lines);
});

// LINE-DONE-M: the "Line by line" page asks in three words. The coach reads them only once clients are asked that way: the
// number a client tapped on today's page is never read back as a word that client did not choose.
it.each<[number, string, string]>([
  [3, '3 of 10', 'Easy'], [6, '6 of 10', 'Just right'], [9, '9 of 10', 'Hard'], [8, '8 of 10', '8 of 10'], [10, '10 of 10', '10 of 10'],
])('a saved %s is "%s" today, and "%s" when the "Line by line" pages are on', async (post_rpe, today, on) => {
  const file = async () => said(await openFile([workout('w', [lift('d')])], [planned('d', { post_rpe })]), 'w');
  expect(await file()).toEqual([`How hard: ${today}`]);
  await cleanup();
  mockLinePages = true;
  expect(await file()).toEqual([`How hard: ${on}`]);
});

it('without a rating and a note the card is as it was', async () => {
  const v = await openFile([workout('w', [lift(null)])], AHEAD);
  expect(spoken(v, 'w')).toEqual([...TOP, ...NUMBERS]);
});

it('a note of 1,000 characters is there to the last one, with its line breaks and its signs', async () => {
  const note = `Warm up fine \u{1F4AA}\n\n${'Knee felt tight. '.repeat(60)}`.slice(0, 999).concat('.');
  const v = await openFile([workout('w', [lift('d')], { post_rpe: 8, post_notes: note })]);
  const line = v.getByText(`Note for the coach: ${note}`, { normalizer: (s) => s });
  expect(line.props.numberOfLines).toBeUndefined();
});

it('three notes on one card are three different things', async () => {
  const v = await openFile([workout('w', [lift('d', { notes: 'Belt on.' })], { post_rpe: 9, post_notes: KNEE, notes: 'Trained at home.' })]);
  expect(spoken(v, 'w').filter((t) => /note/i.test(t))).toEqual([
    `Note for the coach: ${KNEE}`, 'Client note: Belt on.', 'Workout note: Trained at home.',
  ]);
});

it('a client who does not share workouts: no card and none of the words', async () => {
  const v = await openFile([], []);
  expect(v.getByText('No shared workout sessions to show')).toBeTruthy();
  expect(v.queryByText(/How hard|Note for the coach/)).toBeNull();
});

it('"so a coach can tell he assigned something and you did not do it": Sets is the number the client did, "2 of 3" while a logged set stands open', async () => {
  const left = { weight: 185, reps: 5, completed: false };
  const v = await openFile([
    workout('some', [lift('d', { sets_data: [{ ...left, completed: true }, { ...left, completed: true }, left] })]),
    workout('all', [lift('d')]),
  ]);
  const sets = (id: string) => { const all = spoken(v, id); return all[all.indexOf('Sets') - 1]; };
  expect([sets('some'), sets('all')]).toEqual(['2 of 3', '3']);
});

it.each([320, 360, 390].flatMap((width) => [1, 1.3, 2].map((fontScale) => [width, fontScale])))(
  'on a phone %s wide with text at %s the note has the whole width and ends above the numbers', async (width, fontScale) => {
    const v = await openFile([workout('w', [lift('d')], { post_rpe: 9, post_notes: `${KNEE} `.repeat(9).trim() })]);
    const placed = onPhone(v.container.children as unknown as Part[], { width, height: 844, fontScale });
    const at = (word: string) => placed.find(({ part }) => part.type === 'Text' && say(part as never).startsWith(word))!;
    const [day, hard, note, sets] = [at(TOP[1]), at('How hard'), at('Note for the coach'), at('Sets')];
    expect(day.y + day.height).toBeLessThanOrEqual(hard.y);
    expect(hard.y + hard.height).toBeLessThanOrEqual(note.y);
    expect([note.x, note.width]).toEqual([16, width - 32]);
    expect(note.y + note.height).toBeLessThan(sets.y);
  });
