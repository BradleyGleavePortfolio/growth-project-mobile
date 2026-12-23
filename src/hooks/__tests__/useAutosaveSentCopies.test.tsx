/**
 * BUILDER-SAVE-M: the list of the copies that were sent and may be on the server, when one of them has landed. The caller sees
 * the list each time a newer plan is laid under the page (`lay`): what is missing there is taken for someone else's work.
 */
import { act, renderHook } from '@testing-library/react-native';
import { AUTOSAVE_DEBOUNCE_MS, useAutosave, type AutosaveNewest } from '../useAutosave';

const mockLand: (() => void)[] = [];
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
/** As the builder's own: a newer plan goes under the change, and every copy on the list is a new object with new names. */
const newest: AutosaveNewest<Copy> = {
  isRead: true,
  read: async () => ({ text: '' }),
  lay: (theirs, changes) => {
    const { mine, sent = [] } = changes[changes.length - 1] as { mine: Copy; sent?: Copy[] };
    lists.push(sent);
    return { base: theirs, mine, sent: sent.map((copy) => ({ ...copy, renamed: true })) };
  },
  stored: (_, saved) => saved,
  show: () => undefined,
};
const diff = (a: Copy, b: Copy) => (a.text === b.text ? [] : [{ op: 'plan_meta' as const, meta: { name: b.text } }]);

/** A page with one autosave on its way. */
async function sending() {
  const page = await renderHook(({ value }: { value: Copy }) => useAutosave<Copy>({ planId: 'p1', value, diff, baseRevisionIndex: 0, lockToken: 'a'.repeat(16), newest }), { initialProps: { value: { text: '' } } });
  await page.rerender({ value: { text: 'one' } });
  await act(async () => { await jest.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS + 1); });
  expect(mockLand).toHaveLength(1);
  const land = () => act(async () => { mockLand.shift()?.(); await jest.advanceTimersByTimeAsync(1); });
  /** The list as it is now. */
  const list = async () => { await act(async () => { page.result.current.adopt({ text: 'theirs' }); }); return lists[lists.length - 1]; };
  return { page, land, list };
}
beforeEach(() => { jest.useFakeTimers(); lists = []; mockLand.length = 0; });
afterEach(() => { jest.useRealTimers(); });

it('its own copy goes, and one that "Save changes" put on the list while it was on its way stays', async () => {
  const { page, land, list } = await sending();
  await act(async () => { page.result.current.layOver({ text: 'theirs' }); });
  await land();
  expect(await list()).toEqual([{ text: 'one' }]);
});

it('with nothing put on after it, the list is empty', async () => {
  const { land, list } = await sending();
  await land();
  expect(await list()).toEqual([]);
});

it('its own copy is not on the list any more, as every copy got a new name meanwhile: nothing is taken off', async () => {
  const { page, land, list } = await sending();
  await act(async () => { page.result.current.layOver({ text: 'theirs' }); page.result.current.rebaselineToConflict({ text: 'theirs' }); });
  await land();
  expect(await list()).toEqual([{ text: 'one', renamed: true }, { text: 'one', renamed: true }]);
});
