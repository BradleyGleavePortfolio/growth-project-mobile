/**
 * CALM-LOAD: what comes late to the coach Home finds its place, as tall as it stood the last time on this phone; what turns
 * out empty keeps its room until the Home is left or pulled, so nothing moves away under a finger.
 */
import React from 'react';
import { StyleSheet, Text, type ViewStyle } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { cacheStorage } from '../storage/mmkv';
import { authEvents } from '../utils/authEvents';
import { Place, useHeld, useKeptPlaces, type Heights } from '../screens/coach/home-v11/keptPlaces';
import { UnpaidCard } from '../screens/coach/home-v11/UnpaidCard';
import CoachSetupChecklist from '../components/coach/setup/CoachSetupChecklist';

const mockGet = jest.fn();
const mockStatus = jest.fn();
jest.mock('../services/api', () => ({ __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a) }, coachApi: {} }));
jest.mock('../lib/coachSetup/setupStatus', () => ({ loadSetupStatus: () => mockStatus() }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1' }) }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn() }),
  useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]),
}));

const KEY = 'coach_home_places';
const LOOK = '750/2'; // the window of the test phone
const last = (heights: Heights, look = LOOK) => cacheStorage.set(KEY, JSON.stringify({ look, heights }));
const saved = async () => JSON.parse((await cacheStorage.getStringAsync(KEY)) ?? 'null') as { heights: Heights } | null;
const laidOut = (testID: string, height: number) => fireEvent(screen.getByTestId(testID), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 360, height } } });
const roomOf = (id: string) => {
  const el = screen.queryByTestId(`home-place-${id}`, { includeHiddenElements: true });
  return el ? (StyleSheet.flatten(el.props.style) as ViewStyle).height : null;
};
const row = { id: 'u1', client_id: 'c1', client_name: 'Riley Hart', plan_name: 'Strength', unpaid_since: '2026-12-18T17:00:00.000Z', closed_since: '2026-12-28T17:00:00.000Z', free_plan_names: ['Start'], state: 'waiting' };
function Unpaid({ focused = true, pulled = false }: { focused?: boolean; pulled?: boolean }) {
  const { kept, keep } = useKeptPlaces();
  return <><UnpaidCard focused={focused} pulled={pulled} kept={kept} keep={keep} /><Text>under it</Text></>;
}
// As after a sign-out: what was kept is gone, from the phone and from memory.
const signedOut = async () => { await cacheStorage.delete(KEY); authEvents.emit('logout'); };
beforeEach(async () => { jest.clearAllMocks(); await signedOut(); });

it('the unpaid card comes into the room that was kept for it, and its height is kept for the next opening', async () => {
  await last({ unpaid: 92 });
  let answer: (v: unknown) => void = () => undefined;
  mockGet.mockReturnValue(new Promise((r) => { answer = r; }));
  await render(<Unpaid />);
  await waitFor(() => expect(roomOf('unpaid')).toBe(92));
  await act(async () => answer({ data: { items: [row] } }));
  expect([roomOf('unpaid'), !!screen.queryByTestId('home-unpaid')]).toEqual([null, true]);
  await laidOut('home-unpaid', 112);
  await waitFor(async () => expect((await saved())?.heights).toEqual({ unpaid: 112 }));
});

it.each([['the Home is left', { focused: false }], ['a pull', { pulled: true }]])('nobody waits any more: the room stays while the coach looks, and closes with %s', async (_, away) => {
  await last({ unpaid: 92 });
  mockGet.mockResolvedValue({ data: { items: [] } });
  const view = await render(<Unpaid />);
  await waitFor(async () => expect((await saved())?.heights).toEqual({ unpaid: 0 })); // the next opening keeps none
  expect(roomOf('unpaid')).toBe(92);
  await view.rerender(<Unpaid {...away} />);
  expect(roomOf('unpaid')).toBeNull();
  await view.rerender(<Unpaid />);
  expect(roomOf('unpaid')).toBeNull();
});

it.each([
  ['nothing kept yet', async () => undefined],
  ['nothing stood there last', () => last({ unpaid: 0 })],
  ['other letters than last time', () => last({ unpaid: 92 }, '750/1')],
  ['a copy that is no copy', () => cacheStorage.set(KEY, '{"look":')],
])('%s: no room, as before', async (_, before) => {
  await before();
  mockGet.mockReturnValue(new Promise(() => undefined));
  await render(<Unpaid />);
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  expect(roomOf('unpaid')).toBeNull();
});

it('a read that failed teaches nothing: the next opening keeps the room again', async () => {
  await last({ unpaid: 92 });
  mockGet.mockRejectedValue(new Error('Network Error'));
  await render(<Unpaid />);
  await waitFor(() => expect(roomOf('unpaid')).toBe(92));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  expect((await saved())?.heights).toEqual({ unpaid: 92 });
});

it('a part that is whole again stands in its place at once', async () => {
  const keep = jest.fn();
  await render(<Place id="new" kept={{ new: 92 }} keep={keep} waiting={false} away={false}><Text testID="card">New clients</Text></Place>);
  await laidOut('card', 92);
  expect([roomOf('new'), keep.mock.calls]).toEqual([null, [['new', 92]]]);
});

it('a part that is there from the start keeps its height until it is whole, also when the last answer moves nothing', async () => {
  const keep = jest.fn();
  function Part({ whole }: { whole: boolean }) {
    const held = useHeld({ roman: 256 }, keep, 'roman', whole);
    return <Text testID="part" style={{ minHeight: held.minHeight }} onLayout={held.onLayout}>Roman</Text>;
  }
  const view = await render(<Part whole={false} />);
  await laidOut('part', 256);
  expect([StyleSheet.flatten(screen.getByTestId('part').props.style).minHeight, keep.mock.calls]).toEqual([256, []]);
  await view.rerender(<Part whole />);
  expect([StyleSheet.flatten(screen.getByTestId('part').props.style).minHeight, keep.mock.calls]).toEqual([undefined, [['roman', 256]]]);
});

const DONE = { connect: { state: 'active' }, livePackageTitle: 'One', hasClient: true, paid: true, sharedLink: true, errors: [] };
it('the setup card: a coach who was done at the last look sees nothing come and go; an open list keeps its place', async () => {
  mockStatus.mockReturnValue(new Promise(() => undefined));
  await last({ setup: 0 });
  const view = await render(<CoachSetupChecklist look="home" onOpen={jest.fn()} />);
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  expect(screen.queryByTestId('coach-setup-checklist-loading')).toBeNull();
  await view.unmount();
  await signedOut();
  await last({ setup: 310 });
  await render(<CoachSetupChecklist look="home" onOpen={jest.fn()} />);
  await waitFor(() => expect(StyleSheet.flatten(screen.getByTestId('coach-setup-checklist-loading').props.style)).toMatchObject({ minHeight: 310 }));
});
it('the setup card: done today is known at the next opening', async () => {
  mockStatus.mockResolvedValue(DONE);
  await render(<CoachSetupChecklist look="home" onOpen={jest.fn()} />);
  await waitFor(async () => expect((await saved())?.heights).toEqual({ setup: 0 }));
});
