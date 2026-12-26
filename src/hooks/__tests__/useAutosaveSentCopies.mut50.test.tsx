/**
 * BUILDER-SAVE-M: the list of the copies that were sent and may be on the server, when one of them has landed. The caller sees
 * the list each time a newer plan is laid under the page (`lay`): what is missing there is taken for someone else's work.
 */
import { act, renderHook } from '@testing-library/react-native';
import { authEvents } from '../../utils/authEvents';
import { AUTOSAVE_DEBOUNCE_MS, autosaveAnswered, savesOnTheirWay, useAutosave, type AutosaveNewest } from '../useAutosave.mut50';

const mockLand: (() => void)[] = [];
jest.mock('../useAutosave', () => jest.requireActual('../useAutosave.mut50'));
jest.mock('../../api/workoutAutosaveApi', () => ({
  ...jest.requireActual('../../api/workoutAutosaveApi'),
  workoutAutosaveApi: {
    autosave: () => new Promise((answer) => { mockLand.push(() => answer({ head_revision_index: 1, lock_token: 'b'.repeat(16), saved_at: '2026-12-23T00:00:00.000Z' })); }),
  },
}));
jest.mock('../../storage/autosaveMirror', () => ({
  writeAutosaveMirror: async () => undefined, readAutosaveMirror: async () => null, clearAutosaveMirror: async () => undefined, clearAutosaveMirrorIfKey: async () => true,
}));
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { addEventListener: () => () => undefined } }));

interface Copy { text: string; renamed?: boolean }
let lists: Copy[][] = [];
/** The copy each change was made on, as it was laid. */
let starts: Copy[] = [];
/** As the builder's own: a newer plan goes under the change, and every copy on the list is a new object with new names. */
const newest: AutosaveNewest<Copy> = {
  isRead: true,
  read: async () => ({ text: '' }),
  lay: (theirs, changes) => {
    const { base, mine, sent = [] } = changes[changes.length - 1] as { base: Copy; mine: Copy; sent?: Copy[] };
    lists.push(sent);
    starts.push(base);
    return { base: theirs, mine, sent: sent.map((copy) => ({ ...copy, renamed: true })) };
  },
  stored: (_, saved) => saved,
  show: () => undefined,
};
const diff = (a: Copy, b: Copy) => (a.text === b.text ? [] : [{ op: 'plan_meta' as const, meta: { name: b.text } }]);

const openPage = () => renderHook(({ value }: { value: Copy }) => useAutosave<Copy>({ planId: 'p1', value, diff, baseRevisionIndex: 0, lockToken: 'a'.repeat(16), newest }), { initialProps: { value: { text: '' } } });
/** A page with one autosave on its way. */
async function sending() {
  const page = await openPage();
  await page.rerender({ value: { text: 'one' } });
  await act(async () => { await jest.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS + 1); });
  expect(mockLand).toHaveLength(1);
  const land = () => act(async () => { mockLand.shift()?.(); await jest.advanceTimersByTimeAsync(1); });
  /** The list as it is now. */
  const list = async () => { await act(async () => { page.result.current.adopt({ text: 'theirs' }); }); return lists[lists.length - 1]; };
  return { page, land, list };
}
beforeEach(() => { jest.useFakeTimers(); lists = []; starts = []; mockLand.length = 0; });
/** The sign-out lets go of the saves a case left on their way. */
afterEach(() => { authEvents.emit('logout'); jest.useRealTimers(); });

it('its own copy goes: the list is empty', async () => {
  const { land, list } = await sending();
  await land();
  expect(await list()).toEqual([]);
});

it('its own copy is not on the list any more, as every copy got a new name meanwhile: nothing is taken off', async () => {
  const { page, land, list } = await sending();
  await act(async () => { page.result.current.rebaselineToConflict({ text: 'theirs' }); });
  await land();
  expect(await list()).toEqual([{ text: 'one', renamed: true }]);
});

it('the plan was opened again meanwhile: the page before it keeps its starting point and its copy, so what it read before that is not taken for newer', async () => {
  const { page, land } = await sending();
  await openPage();
  await land();
  await act(async () => { page.result.current.rebaselineToConflict({ text: '' }); });
  expect([starts.pop(), lists.pop()]).toEqual([{ text: '' }, [{ text: 'one' }]]);
});

it('a save beside the autosave (the minutes of an older server) waits for every autosave of the workout that has left, one of the page before this one too', async () => {
  await sending();
  const next = await openPage();
  await next.rerender({ value: { text: 'two' } });
  await act(async () => { await jest.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS + 1); });
  expect(mockLand).toHaveLength(2);
  const done = jest.fn();
  void autosaveAnswered('p1')?.then(done);
  const answer = (at: number) => act(async () => { mockLand[at](); await jest.advanceTimersByTimeAsync(1); });
  await answer(1);
  expect(done).not.toHaveBeenCalled();
  await answer(0);
  expect(done).toHaveBeenCalled();
});

it.only('while the save of the whole workout is on its way nothing leaves; what was changed goes out by itself after it', async () => {
  let answered: () => void = () => undefined;
  const save = new Promise<void>((done) => { answered = done; });
  savesOnTheirWay.set('p1', save);
  const page = await openPage();
  await page.rerender({ value: { text: 'one' } });
  await act(async () => { await jest.advanceTimersByTimeAsync(10 * AUTOSAVE_DEBOUNCE_MS); });
  expect(mockLand).toHaveLength(0);
  await act(async () => { savesOnTheirWay.delete('p1'); answered(); await jest.advanceTimersByTimeAsync(1); });
  expect(mockLand).toHaveLength(1);
});
