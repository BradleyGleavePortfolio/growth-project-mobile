/**
 * PLAN-DAY-EXERCISE-M: the page of one exercise of a client's day, and the sheet to find another one. The real page, sheet,
 * planDraft and search hook run here, on a stand-in for the day's page that holds the draft; only the network is made up.
 */
import React, { useState } from 'react';
import { AccessibilityInfo, Dimensions, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useExerciseNames } from '../../../../hooks/useExerciseNames';
import PlanExercisePage from '../PlanExercisePage';
import { blocksIn, changeRow, openDraft, saveBody, stepBack, swapRow, type PlanDraft } from '../planDraft';
import type { PlanDay, PlanRow } from '../planTypes';

const mockSearch = jest.fn();
const mockById = jest.fn();
jest.mock('../../../../api/exerciseLibraryApi', () => ({
  exerciseLibraryApi: { search: (p: unknown) => mockSearch(p), getById: (id: string) => mockById(id) },
}));
let mockItalicIsThere = true;
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [mockItalicIsThere] }));

const NAMES: Record<string, string> = { squat: 'Back squat', bench: 'Bench press', pull: 'Pull-up', push: 'Push-up', lunge: 'Walking lunge', press: 'Leg press' };
const row = (order: number, id: string, more: Partial<PlanRow> = {}): PlanRow => ({
  order, exercise_external_id: id, key: id, sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 120,
  superset_group_id: null, notes: null, alternatives: 0, was: null, added: false, ...more,
});
const DAY = { id: 'd', day: '2026-10-13', name: 'Full body A', type: 'strength', program: null, program_day: null, state: 'open', can_change: true, version: 'v1', note: null, kept_earlier: false, removed: [] };
const dayOf = (...exercises: PlanRow[]) => openDraft({ ...DAY, exercises } as unknown as PlanDay);
const five = (first: Partial<PlanRow> = {}) => dayOf(row(1, 'squat', first), row(2, 'pull', { superset_group_id: 'g' }), row(3, 'push', { superset_group_id: 'g', sets: 4 }), row(4, 'bench'), row(5, 'lunge'));

/** The day as its page holds it now, and what the page of one exercise told it. */
let day: PlanDraft;
const told = jest.fn();
const closed = jest.fn();
let client: QueryClient;
interface Way { at?: number; clientFirst?: string | null; coachFirst?: string | null; nameOf?: (id: string) => string | undefined }
function Day({ start, at = 0, clientFirst = 'Jordan', coachFirst = 'Sam', nameOf }: Way & { start: PlanDraft }) {
  const [draft, setDraft] = useState(start);
  const [open, setOpen] = useState(true);
  day = draft;
  const { names } = useExerciseNames(draft.rows.map((r) => r.exercise_external_id).filter((id) => !NAMES[id]));
  const { key } = start.rows[at];
  if (!open) return null;
  return (
    <PlanExercisePage draft={draft} rowKey={key} title="Full body A" clientFirst={clientFirst} coachFirst={coachFirst} nameOf={nameOf ?? ((id) => NAMES[id] ?? names[id])}
      letter={String.fromCharCode(65 + blocksIn(draft.rows).findIndex((b) => b.some((r) => r.key === key)))}
      onChange={(next) => { told(next); setDraft(next); }} onClose={() => { closed(); setOpen(false); }} />
  );
}
const show = (el: React.ReactElement) => render(<QueryClientProvider client={client}>{el}</QueryClientProvider>);
const open = (start: PlanDraft, way: Way = {}) => show(<Day start={start} {...way} />);
const tap = async (label: string, times = 1) => { for (let i = 0; i < times; i += 1) await fireEvent.press(screen.getByLabelText(label)); };
/** Taps that come before the first one is drawn. */
const fast = (on: ReturnType<typeof screen.getByText>, times: number) => act(async () => {
  let node: typeof on | null = on;
  while (node && !node.props.onClick) node = node.parent;
  for (let i = 0; i < times; i += 1) node?.props.onClick({ stopPropagation: () => undefined });
});
const press = (words: string) => fireEvent.press(screen.getByText(words));
const type = async (label: string, ...texts: string[]) => { for (const t of texts) await fireEvent.changeText(screen.getByLabelText(label), t); };
/** Types as a phone does: the first key goes over what the tap has selected, every other one stands behind what is there. */
const key = async (label: string, keys: string) => {
  const box = () => screen.getByLabelText(label).props;
  await fireEvent(screen.getByLabelText(label), 'focus');
  let over = box().selectTextOnFocus === true;
  for (const k of keys) { await type(label, over ? k : `${box().value}${k}`.slice(0, box().maxLength)); over = false; }
};
const leave = (label: string) => fireEvent(screen.getByLabelText(label), 'blur');
const count = (words: string) => screen.queryAllByText(words).length;
const off = (label: string) => screen.getByLabelText(label).props.accessibilityState.disabled === true;
const sees = () => screen.getByTestId('plan-exercise-sees').props.accessibilityLabel;
const load = () => { const box = screen.getByLabelText('Load in pounds'); return box.props.value || box.props.placeholder; };
const as = (os: typeof Platform.OS) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
const found = (...names: string[]) => ({ data: { items: names.map((name) => ({ id: name === 'leg press' ? 'press' : `seed:${name}`, name, bodyPart: 'legs' })), nextCursor: null, total: names.length } });
const find = async (text: string, row_?: string) => { await type('Search exercise catalog', text); if (row_) await waitFor(() => screen.getByText(row_)); };

beforeEach(() => {
  as('android');
  mockItalicIsThere = true;
  jest.clearAllMocks();
  mockSearch.mockReset().mockResolvedValue(found('leg press', 'leg curl'));
  mockById.mockReset().mockRejectedValue({ response: { status: 404 } });
  client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
});
afterEach(() => { client.clear(); jest.restoreAllMocks(); as('ios'); });

describe('one visit is one step', () => {
  it('thirty taps on plus and a typed note: one step back gives the day as it was', async () => {
    const start = five();
    await open(start);
    await tap('Increase reps', 30);
    await type('Note for your client', 'S', 'Sl', 'Slow ', 'Slow d');
    expect(day.rows[0]).toMatchObject({ reps_or_duration_seconds: 40, notes: 'Slow d' });
    expect([told.mock.calls.length, stepBack(day) === start]).toEqual([34, true]);
    expect(screen.getByLabelText('Note for your client').props.value).toBe('Slow d');
  });
  it('back at the first values the day gets the very draft it had; two letters typed over a number are one step', async () => {
    const start = five({ weight_lbs: 185, notes: 'Slow' });
    await open(start);
    await tap('Increase sets'); await tap('Decrease sets');
    expect(day).toBe(start);
    await press('Seconds'); await press('Reps');
    await type('Note for your client', 'Slow d', 'Slow ');
    await type('Load in pounds', '18', '185');
    expect(day).toBe(start);
    await type('Reps', '1', '12');
    expect([day.rows[0].reps_or_duration_seconds, stepBack(day) === start]).toEqual([12, true]);
  });
  const unit = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
  it('COACH-BUILDS: Seconds begins at 30, not at the reps; Reps gives the reps back, and Seconds the seconds the coach had set; a tap on the chosen one does nothing', async () => {
    const start = five({ reps_or_duration_seconds: 12 });
    const counts = () => [day.rows[0].unit, day.rows[0].reps_or_duration_seconds];
    await open(start);
    await unit('Reps');
    expect([day === start, told.mock.calls.length]).toEqual([true, 0]);
    await unit('Seconds');
    expect([counts(), sees()]).toEqual([['seconds', 30], expect.stringContaining('3 sets of 30 seconds')]);
    await unit('Seconds');
    expect([counts(), told.mock.calls.length]).toEqual([['seconds', 30], 1]);
    await tap('Increase seconds', 3);
    await unit('Reps'); expect([counts(), day === start]).toEqual([['reps', 12], true]);
    await unit('Seconds'); expect(counts()).toEqual(['seconds', 45]);
    await unit('Reps'); await fast(screen.getByText('Seconds'), 2); await unit('Reps');
    expect(day).toBe(start);
  });
  it('COACH-BUILDS: a row saved in seconds is not changed by opening it, and a wrong 3 by 10 seconds goes back to 10 reps', async () => {
    const start = five({ unit: 'seconds' });
    await open(start);
    await unit('Seconds');
    expect([day === start, told.mock.calls.length]).toEqual([true, 0]);
    await unit('Reps');
    expect([day.rows[0].unit, day.rows[0].reps_or_duration_seconds]).toEqual(['reps', 10]);
  });
  it.each([['with nothing', false], ['with a change', true]])('Swap, an arrow and Remove are steps of their own, %s before', async (_w, before) => {
    const swap = async () => { await press('Swap exercise'); await find('leg', 'Leg Press'); await press('Leg Press'); };
    for (const [go, closes] of [[swap, 1], [() => tap('Move down'), 0], [() => press('Remove from this day'), 1]] as const) {
      closed.mockClear();
      const start = five();
      const page = await open(start);
      if (before) await tap('Increase reps', 3);
      const changed = day;
      await go();
      expect([day === changed, stepBack(day) === changed, before && stepBack(changed) === start, closed.mock.calls.length]).toEqual([false, true, before, closes]);
      await page.unmount();
    }
  });
  it('after an arrow the page goes on from there, however fast it is tapped', async () => {
    const start = five();
    await open(start, { at: 4 });
    await fast(screen.getByLabelText('Move up'), 10);
    expect([day.rows[0].exercise_external_id, told.mock.calls.length, off('Move up'), off('Move down')]).toEqual(['lunge', 3, true, false]);
    const moved = day;
    await tap('Increase reps', 2);
    expect([stepBack(day) === moved, count('A')]).toEqual([true, 2]);
    await tap('Move down');
    expect(jest.mocked(AccessibilityInfo.announceForAccessibility).mock.calls.map(([said]) => said)).toEqual([4, 2, 1, 2].map((n) => `Exercise ${n} of 5`));
  });
  it('its place is in sight and follows each arrow, also inside a superset, where the letter stays; it is said once', async () => {
    const page = await open(five(), { at: 1 });
    const place = () => screen.getAllByText(/^Exercise \d+ of \d+$/).map((t) => t.props.children);
    const seen = [[...place(), count('B')]];
    for (const way of ['down', 'down', 'up', 'up']) { await tap(`Move ${way}`); seen.push([...place(), count('B'), count('C')]); }
    expect(seen).toEqual([['Exercise 2 of 5', 2], ['Exercise 3 of 5', 2, 0], ['Exercise 4 of 5', 0, 2], ['Exercise 3 of 5', 0, 2], ['Exercise 2 of 5', 2, 0]]);
    expect(jest.mocked(AccessibilityInfo.announceForAccessibility).mock.calls.map(([said]) => said)).toEqual([3, 4, 3, 2].map((n) => `Exercise ${n} of 5`));
    // The arrow has said it: the words in sight are in no live region, which would say them again.
    for (let n: ReturnType<typeof screen.getByText> | null = screen.getByText('Exercise 2 of 5'); n; n = n.parent) expect(n.props.accessibilityLiveRegion ?? 'none').toBe('none');
    await page.unmount();
    await open(dayOf(row(1, 'squat')));
    expect(screen.queryAllByText(/^Exercise \d/).length).toBe(0);
  });
  it.each([['Done', () => press('Done')], ['Back', () => tap('Back')], ['the Back of an Android phone', () => fireEvent(screen.getByTestId('plan-exercise'), 'requestClose')]])(
    '%s closes, keeps what was changed and sends nothing', async (_w, go) => {
      await open(five());
      await tap('Increase sets');
      await type('Sets', ''); // an emptied box: the last number stands, as the card says
      await go();
      expect([closed.mock.calls.length, day.rows[0].sets, screen.queryAllByTestId('plan-exercise').length]).toEqual([1, 4, 0]);
      expect([mockSearch, mockById].map((f) => f.mock.calls.length)).toEqual([0, 0]);
    });
});

describe('the four lines', () => {
  it('Sets go from 1 to 100, Reps from 1; a box left empty or at 0 is 1', async () => {
    await open(five({ sets: 1 }));
    expect(off('Decrease sets')).toBe(true);
    await type('Sets', '99'); await tap('Increase sets');
    expect([day.rows[0].sets, off('Increase sets')]).toEqual([100, true]);
    await type('Sets', '250');
    expect([day.rows[0].sets, screen.getByLabelText('Sets').props.value]).toEqual([100, '100']);
    for (const text of ['', '0']) { await type('Reps', '8', text); await leave('Reps'); }
    expect(day.rows[0].reps_or_duration_seconds).toBe(1);
  });
  it('Rest stands at 1:00 when none is given, goes to none and back, and cannot be typed', async () => {
    const start = five({ rest_seconds: null });
    await open(start);
    screen.getByLabelText('Rest, 1 minute');
    await tap('Decrease rest', 4);
    expect([day.rows[0].rest_seconds, off('Decrease rest'), screen.getByLabelText('Rest, none').props.children]).toEqual([0, true, 'none']);
    await tap('Increase rest', 4);
    expect(day).toBe(start);
    await tap('Increase rest', 4);
    expect([screen.getByLabelText('Rest, 2 minutes').props.children, screen.queryAllByLabelText('Rest').length]).toEqual(['2:00', 0]);
  });
  it('Rounds start from the highest of the superset, go to all of it, and plus then minus is no change', async () => {
    const start = five();
    await open(start, { at: 1 });
    expect([screen.getByLabelText('Rounds').props.value, count('Superset · 4 rounds')]).toEqual(['4', 1]);
    await tap('Increase rounds');
    expect(day.rows.map((r) => r.sets)).toEqual([3, 5, 5, 3, 3]);
    await tap('Decrease rounds');
    expect(day).toBe(start);
    await type('Load in pounds', '25'); // the weight belongs to this exercise alone
    expect(day.rows.map((r) => [r.sets, r.weight_lbs])).toEqual([[3, null], [3, 25], [4, null], [3, null], [3, null]]);
  });
});

describe('the weight', () => {
  it('goes by 5 from the number that stands there: none, 5, none; 187.5, 192.5; it ends at 2000', async () => {
    const start = five();
    await open(start);
    expect([load(), off('Decrease load'), screen.getByLabelText('Load in pounds').props.accessibilityValue]).toEqual(['none', true, { text: 'none' }]);
    await tap('Increase load');
    expect([load(), day.rows[0].weight_lbs]).toEqual(['5', 5]);
    await tap('Decrease load');
    expect([load(), day]).toEqual(['none', start]);
    await type('Load in pounds', '187.5'); await tap('Increase load');
    expect([load(), day.rows[0].weight_lbs]).toEqual(['192.5', 192.5]);
    await type('Load in pounds', '1998'); await tap('Increase load');
    expect([load(), off('Increase load')]).toEqual(['2000', true]);
    await type('Load in pounds', '2500');
    expect([load(), day.rows[0].weight_lbs]).toEqual(['2000', 2000]);
  });
  it('is typed with a point or a comma, one digit after it; emptied or 0 is none once it is left', async () => {
    await open(five());
    const seen: unknown[] = [];
    for (const t of ['1', '18', '187', '187.', '187.5', '187.55', '187,5', '', '0']) { await type('Load in pounds', t); seen.push([load(), day.rows[0].weight_lbs]); }
    expect(seen).toEqual([['1', 1], ['18', 18], ['187', 187], ['187.', 187], ['187.5', 187.5], ['187.5', 187.5], ['187.5', 187.5], ['none', null], ['0', null]]);
    expect(screen.getByLabelText('Load in pounds').props.keyboardType).toBe('decimal-pad');
    await leave('Load in pounds');
    expect(load()).toBe('none');
    await type('Load in pounds', '187.'); await leave('Load in pounds');
    expect(load()).toBe('187');
  });
  it('typed over the weight that stands there it is the weight typed; in a count, too, the first digit takes the place of the old number', async () => {
    await open(five({ weight_lbs: 185 }));
    await key('Load in pounds', '200');
    expect([load(), day.rows[0].weight_lbs, sees()]).toEqual(['200', 200, 'Jordan sees, A, Back squat, 3 sets of 10, 200 pounds, Changed by Sam, was 185 pounds']);
    await key('Reps', '5');
    expect(day.rows[0].reps_or_duration_seconds).toBe(5);
  });
  it.each([
    ['a 0 that was read', { weight_lbs: 0 }, 0, false],
    ['a first weight of 0', { weight_lbs: 185, was: { weight_lbs: 0 } }, 0, true],
    ['a first weight of 0 of another exercise', { weight_lbs: 185, was: { exercise_external_id: 'bench', weight_lbs: 0 } }, null, true],
    ['a stored weight', { weight_lbs: 185 }, null, true],
    ['none, where the first weight was 0', { weight_lbs: null, was: { weight_lbs: 0 } }, null, false],
  ])('%s: untouched it is not sent; none gives back what none is there', async (_w, first, none, changes) => {
    const start = five(first as Partial<PlanRow>);
    await open(start);
    await press('Seconds'); // a hold keeps its weight
    expect([day.rows[0].weight_lbs, load()]).toEqual([first.weight_lbs, first.weight_lbs ? '185' : 'none']);
    await press('Reps');
    await type('Load in pounds', '40', '');
    expect([day.rows[0].weight_lbs, saveBody(day) !== null]).toEqual([none, changes]);
  });
});

describe('the note', () => {
  it('hides the word it begins with, counts it, and gives it back', async () => {
    await open(five({ notes: 'REPS. Easy pace' }));
    const box = () => screen.getByLabelText('Note for your client').props;
    expect([box().value, box().maxLength, box().placeholder]).toEqual(['Easy pace', 494, undefined]);
    await type('Note for your client', 'Easy ');
    expect([box().value, day.rows[0].notes]).toEqual(['Easy ', 'REPS. Easy']);
    await type('Note for your client', '');
    expect(day.rows[0].notes).toBeNull();
    await type('Note for your client', 'a'.repeat(494));
    expect(day.rows[0].notes).toBe(`REPS. ${'a'.repeat(494)}`);
  });
  it('emptied on one visit and written again on another it is the note that was read, its hidden word too', async () => {
    const start = five({ notes: 'SECONDS. Easy pace' });
    await open(changeRow(start, start.rows[0].key, { notes: null }));
    expect(screen.getByLabelText('Note for your client').props.value).toBe('');
    await type('Note for your client', 'Easy pace');
    expect([day.rows[0].notes, saveBody(day)]).toEqual(['SECONDS. Easy pace', null]);
  });
  const letters = () => { const { fontFamily, fontSize, lineHeight, fontWeight } = StyleSheet.flatten(screen.getByLabelText('Note for your client').props.style); return { fontFamily, fontSize, lineHeight, fontWeight }; };
  const heights = () => { const { minHeight, maxHeight, padding } = StyleSheet.flatten(screen.getByLabelText('Note for your client').props.style); return { minHeight, maxHeight, padding }; };
  const BODY = { fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 26, fontWeight: '400' };
  const VOICE = { ...BODY, fontFamily: 'CormorantGaramond_400Regular_Italic', fontSize: 19 };
  const line = 26 * Dimensions.get('window').fontScale;
  const BOX = { minHeight: line + 26, maxHeight: 8 * line + 26, padding: 12 }; // one line at rest, eight at most
  it('is in the voice of the coach from the first letter on, the example in the empty box is not, and the box stays as high', async () => {
    await open(five({ exercise_external_id: 'seed:cardio-008' }));
    expect([letters(), heights(), screen.getByLabelText('Note for your client').props.placeholder]).toEqual([BODY, BOX, '1 mile, easy pace']);
    await type('Note for your client', 'S');
    expect([letters(), heights()]).toEqual([VOICE, BOX]);
    await type('Note for your client', '');
    expect([letters(), heights()]).toEqual([BODY, BOX]);
  });
  // The owner, #203-E194 D100: the example is for a run and for nothing else.
  it.each([
    ['Outdoor Run', 'seed:cardio-008', '1 mile, easy pace'], ['Treadmill Run', 'seed:cardio-001', '1 mile, easy pace'],
    ['Bench Press', 'seed:chest-001', undefined], ['one the list does not know', 'nobody', undefined],
  ])('the example in the empty box: %s; a written note stands as it is', async (_, id, example) => {
    const box = () => screen.getByLabelText('Note for your client').props;
    const view = await open(dayOf(row(1, id)));
    expect([box().value, box().placeholder, heights()]).toEqual(['', example, BOX]);
    await view.unmount();
    await open(dayOf(row(1, id, { notes: 'Slow and even' })));
    expect(box().value).toBe('Slow and even');
  });
  it('the example goes with the run: swapped for Bench Press the box is empty, with no example', async () => {
    as('ios'); // the page still stands under the sheet that slides away
    mockSearch.mockResolvedValue({ data: { items: [{ id: 'seed:chest-001', name: 'bench press', bodyPart: 'chest' }], nextCursor: null, total: 1 } });
    await open(dayOf(row(1, 'seed:cardio-008')));
    await press('Swap exercise'); await find('bench', 'Bench Press'); await press('Bench Press');
    const { value, placeholder } = screen.getByLabelText('Note for your client').props;
    expect([day.rows[0].exercise_external_id, value, placeholder]).toEqual(['seed:chest-001', '', undefined]);
  });
  it('stands in the type of the page until the italic is there, in a box of the same height', async () => {
    mockItalicIsThere = false;
    await open(five({ notes: 'Slow' }));
    expect([letters(), heights()]).toEqual([BODY, BOX]);
    mockItalicIsThere = true;
    await type('Note for your client', 'Slow d');
    expect([letters(), heights()]).toEqual([VOICE, BOX]);
  });
});

describe('what the client sees', () => {
  it('follows at once, with what it was', async () => {
    await open(five({ weight_lbs: 185 }));
    screen.getByText('Jordan gets this when you send the day.');
    expect([sees(), count('3 × 10 · 185 lb')]).toEqual(['Jordan sees, A, Back squat, 3 sets of 10, 185 pounds', 1]);
    await tap('Decrease reps', 2);
    screen.getByText('Changed by Sam · was 3 × 10');
    await tap('Increase reps', 2); await type('Load in pounds', '187.5');
    expect(count('Changed by Sam · was 185 lb')).toBe(1);
    expect(sees()).toBe('Jordan sees, A, Back squat, 3 sets of 10, 187.5 pounds, Changed by Sam, was 185 pounds');
  });
  it('without names it says your client and your coach; an added exercise says so; a first weight says there was none', async () => {
    const page = await open(five({ added: true }), { clientFirst: null, coachFirst: null });
    [screen.getByText('Your client sees'), screen.getByText('Added by your coach'), screen.getByText('Your client gets this when you send the day.')];
    await page.unmount();
    await open(five());
    await tap('Increase load');
    screen.getByText('Changed by Sam · was no weight');
  });
  it('a name that is not known is a quiet bar, never the id, and the only exercise cannot be removed', async () => {
    await open(dayOf(row(1, 'zz-91')), { nameOf: () => undefined });
    expect([screen.getAllByTestId('plan-exercise-no-name').length, screen.queryAllByText(/zz-91/).length]).toEqual([2, 0]);
    expect([count('Remove from this day'), count('A workout needs one exercise.')]).toEqual([0, 1]);
    expect([off('Move up'), off('Move down'), StyleSheet.flatten(screen.getByLabelText('Move up').props.style).opacity]).toEqual([true, true, 0.4]);
    await press('Swap exercise');
    expect(count('Swap exercise')).toBe(2);
  });
});

describe('Swap exercise', () => {
  it('a swap: the same place, sets, reps and rest, no weight, and its name with no other call', async () => {
    await open(five({ weight_lbs: 185 }));
    await press('Swap exercise');
    screen.getByText('Swap Back squat');
    await find('leg', 'Leg Curl');
    await press('Leg Curl');
    expect(day.rows[0]).toMatchObject({ exercise_external_id: 'seed:leg curl', sets: 3, reps_or_duration_seconds: 10, rest_seconds: 120, weight_lbs: null });
    expect([closed.mock.calls.length, mockById.mock.calls.length, client.getQueryData(['exercises', 'by-id', 'seed:leg curl'])]).toEqual([1, 0, expect.objectContaining({ name: 'leg curl' })]);
  });
  const squat = { data: { items: [{ id: 'squat', name: 'back squat', bodyPart: 'legs' }], nextCursor: null, total: 1 } };
  it('picking the exercise that is there changes nothing; on an iPhone the page closes once the sheet has gone, after a pick only', async () => {
    as('ios');
    mockSearch.mockResolvedValue(squat);
    await open(five());
    const gone = async (then: () => Promise<unknown>) => { const { onDismiss } = screen.getByTestId('exercise-find-sheet').props; await then(); await act(async () => onDismiss()); };
    await press('Swap exercise');
    await gone(() => tap('Close'));
    await press('Swap exercise');
    await gone(async () => { await find('squat', 'Back Squat'); await press('Back Squat'); expect([closed.mock.calls.length, screen.queryAllByTestId('exercise-find-sheet').length]).toEqual([0, 0]); });
    expect([told.mock.calls.length, closed.mock.calls.length]).toEqual([0, 1]);
  });
  it('the exercise that was read, picked again, has its weight and its note again', async () => {
    as('ios');
    mockSearch.mockResolvedValue(squat);
    const start = five({ weight_lbs: 185, notes: 'Chest up' });
    await open(swapRow(start, start.rows[0].key, 'press'));
    const both = () => [load(), screen.getByLabelText('Note for your client').props.value];
    expect(both()).toEqual(['none', '']);
    await press('Swap exercise'); await find('squat', 'Back Squat'); await press('Back Squat');
    expect([both(), saveBody(day)]).toEqual([['185', 'Chest up'], null]);
  });
});

it('comes in with no slide when the phone wants less motion, and not before it is known', async () => {
  let say: (less: boolean) => void = () => undefined;
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockReturnValue(new Promise((r) => { say = r; }));
  await open(five());
  expect(screen.queryAllByTestId('plan-exercise').length).toBe(0);
  await act(async () => say(true));
  expect(screen.getByTestId('plan-exercise').props.animationType).toBe('none');
});
