/**
 * PLAN-DAY-EXERCISE-M: the sheet to find another exercise for one day of a client's plan. The real sheet and search hook
 * run here; only the network is made up.
 */
import React from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ExerciseFindSheet from '../ExerciseFindSheet';

const mockSearch = jest.fn();
const mockById = jest.fn();
jest.mock('../../../../api/exerciseLibraryApi', () => ({
  exerciseLibraryApi: { search: (p: unknown) => mockSearch(p), getById: (id: string) => mockById(id) },
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));

const FAILED = { response: { status: 403, data: {} } };
const found = (...names: string[]) => ({ data: { items: names.map((name) => ({ id: name.replace(' ', '-'), name, bodyPart: 'legs' })), nextCursor: null, total: names.length } });
const picks = jest.fn();
const closed = jest.fn();
let client: QueryClient;
const sheet = (more: Partial<React.ComponentProps<typeof ExerciseFindSheet>> = {}) => (
  <QueryClientProvider client={client}><ExerciseFindSheet visible title="Add exercise" purpose="add" onPick={picks} onClose={closed} {...more} /></QueryClientProvider>
);
const box = () => screen.getByLabelText('Search exercise catalog');
const find = async (text: string, words?: string) => { await fireEvent.changeText(box(), text); if (words) await waitFor(() => screen.getByText(words)); };
const press = (words: string) => fireEvent.press(screen.getByText(words));
/** Taps that come before the first one is drawn. */
const fast = (words: string, times: number) => act(async () => {
  let node: ReturnType<typeof screen.getByText> | null = screen.getByText(words);
  while (node && !node.props.onClick) node = node.parent;
  for (let i = 0; i < times; i += 1) node?.props.onClick({ stopPropagation: () => undefined });
});
const count = (words: string) => screen.queryAllByText(words).length;
const drawn = (icon: string) => JSON.stringify(screen.toJSON()).includes(`"${icon}"`);

beforeEach(() => {
  jest.clearAllMocks();
  mockSearch.mockReset().mockResolvedValue(found('leg press', 'leg curl'));
  client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
});
afterEach(() => { client.clear(); jest.restoreAllMocks(); });

it('asks what the builder asks, from two letters on, with the box in use at once', async () => {
  await render(sheet());
  expect([count('Add exercise'), box().props.autoFocus]).toEqual([1, true]);
  await find('l');
  await act(async () => { await new Promise((r) => setTimeout(r, 450)); });
  expect(mockSearch).not.toHaveBeenCalled();
  await find('leg', 'Leg Press');
  expect([mockSearch.mock.calls, count('legs')]).toEqual([[[{ q: 'leg', limit: 8 }]], 2]);
});

it('a pick counts once however fast it is tapped, and its name is known with no call; a name that is there stays', async () => {
  client.setQueryData(['exercises', 'by-id', 'leg-curl'], { id: 'leg-curl', name: 'Known' });
  const view = await render(sheet());
  await find('leg', 'Leg Press');
  await fast('Leg Press', 3);
  expect([picks.mock.calls, client.getQueryData(['exercises', 'by-id', 'leg-press'])]).toEqual([[['leg-press']], expect.objectContaining({ name: 'leg press' })]);
  await view.rerender(sheet({ visible: false }));
  await view.rerender(sheet());
  await find('leg', 'Leg Curl');
  await press('Leg Curl');
  expect([picks.mock.calls.length, client.getQueryData(['exercises', 'by-id', 'leg-curl']), mockById.mock.calls.length]).toEqual([2, { id: 'leg-curl', name: 'Known' }, 0]);
});

it('closed while an answer is under way it changes nothing, and it opens empty for another exercise', async () => {
  let answer: (a: unknown) => void = () => undefined;
  mockSearch.mockReturnValueOnce(new Promise((r) => { answer = r; }));
  const view = await render(sheet());
  await find('leg');
  await waitFor(() => expect(mockSearch).toHaveBeenCalled());
  screen.getByText('Searching exercises…');
  await fireEvent.press(screen.getByLabelText('Close'));
  await view.rerender(sheet({ visible: false }));
  await act(async () => answer(found('leg press')));
  await view.rerender(sheet({ title: 'Swap Bench press', purpose: 'swap' }));
  expect([count('Swap Bench press'), box().props.value, count('Leg Press')]).toEqual([1, '', 0]);
  expect([closed.mock.calls.length, picks.mock.calls.length]).toEqual([1, 0]);
});

it('while it slides away it takes no tap; opened again before it has gone it is empty and takes a pick', async () => {
  const sliding = { visible: undefined }; // the Modal of the tests keeps what it shows then, as an iPhone does until the sheet has gone
  const view = await render(sheet());
  await find('leg', 'Leg Press');
  await view.rerender(sheet(sliding));
  await press('Leg Press');
  expect(picks).not.toHaveBeenCalled();
  for (const name of ['Leg Press', 'Leg Curl']) {
    await view.rerender(sheet());
    expect(box().props.value).toBe('');
    await find('leg', name);
    await press(name);
    await view.rerender(sheet(sliding));
  }
  expect(picks.mock.calls).toEqual([['leg-press'], ['leg-curl']]);
});

it('says when nothing is found and when it did not load; a quick second tap after Try again picks no row', async () => {
  mockSearch.mockResolvedValueOnce(found());
  await render(sheet());
  await find('qqq', 'No exercise matches “qqq”. Try a shorter word.');
  mockSearch.mockRejectedValueOnce(FAILED);
  await find('leg', 'Exercises did not load.');
  const at = Date.now();
  const now = jest.spyOn(Date, 'now').mockReturnValue(at);
  await press('Try again');
  now.mockReturnValue(at + 300);
  await waitFor(() => screen.getByText('Leg Press'));
  await press('Leg Press');
  expect(picks).not.toHaveBeenCalled();
  now.mockReturnValue(at + 900);
  await press('Leg Press');
  expect(picks).toHaveBeenCalledTimes(1);
});

it('the mark at the end of a row is a plus to add and two arrows to swap; Back closes; no slide when the phone wants less motion', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const gone = jest.fn();
  const view = await render(sheet({ onGone: gone }));
  await find('leg', 'Leg Press');
  expect([drawn('add-outline'), drawn('swap-horizontal-outline')]).toEqual([true, false]);
  await view.rerender(sheet({ purpose: 'swap', onGone: gone }));
  expect([drawn('add-outline'), drawn('swap-horizontal-outline')]).toEqual([false, true]);
  const modal = screen.getByTestId('exercise-find-sheet');
  await waitFor(() => expect(screen.getByTestId('exercise-find-sheet').props.animationType).toBe('none'));
  await fireEvent(modal, 'requestClose');
  await act(async () => modal.props.onDismiss());
  expect([closed.mock.calls.length, gone.mock.calls.length, Platform.OS]).toEqual([1, 1, 'ios']);
});
