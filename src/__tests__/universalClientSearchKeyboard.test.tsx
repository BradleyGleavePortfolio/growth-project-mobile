/**
 * KEYBOARD-COACH-2-M: the search across both practices. Its rows are drawn under the box with no page around them that
 * scrolls, so the ones behind the keyboard could not be reached. While it is up the rows end at its top edge and scroll.
 */
import React from 'react';
import { DeviceEventEmitter, FlatList, StyleSheet, View } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: new Proxy({}, { get: () => '#000000' }) }) }));
import { UniversalClientSearch } from '../components/coach/UniversalClientSearch';

const TOP = 140; // where the first row starts
const people = Array.from({ length: 25 }, (_, i) => ({ email: `c${i}@example.org`, name: `Client ${i}`, pillars: ['fitness' as const] }));
const emit = (name: string, screenY: number) => act(async () => { DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY, width: 360, height: 800 - screenY }, duration: 0, easing: 'keyboard' }); });
type Node = { type: string; props: Record<string, unknown>; parent: Node | null };
/** The tallest the rows can be: the least of the limits around them. */
const limit = () => {
  let least = Infinity;
  for (let n = screen.getByText('Client 0') as unknown as Node | null; n; n = n.parent) least = Math.min(least, (StyleSheet.flatten(n.props.style as never) as { maxHeight?: number } | undefined)?.maxHeight ?? Infinity);
  return least;
};
beforeEach(() => { jest.spyOn(View.prototype, 'measure').mockImplementation((answer) => answer(0, 0, 328, 1400, 16, TOP)); });
afterEach(async () => { await emit('keyboardDidHide', 800); jest.restoreAllMocks(); });
const find = async () => {
  await fireEvent.changeText(screen.getByLabelText('Search clients'), 'client');
  await screen.findByText('Client 0');
};

it('the results: no limit at rest, up to the keyboard while it is up, no limit after', async () => {
  await render(<UniversalClientSearch searchFn={async () => people} onSelect={jest.fn()} showRecent={false} debounceMs={0} />);
  await find();
  expect(limit()).toBe(Infinity);
  await emit('keyboardDidShow', 504);
  expect(limit()).toBe(504 - TOP);
  await emit('keyboardDidShow', 480); // a taller keyboard
  expect(limit()).toBe(480 - TOP);
  await emit('keyboardDidHide', 800);
  expect(limit()).toBe(Infinity);
});

it('results that come while the keyboard is up already, as they do when a name is typed', async () => {
  await render(<UniversalClientSearch searchFn={async () => people} onSelect={jest.fn()} showRecent={false} debounceMs={0} />);
  await emit('keyboardDidShow', 504);
  await find();
  for (let n = screen.getByText('Client 0') as unknown as Node | null; n; n = n.parent) if (n.type === 'View' && n.props.onLayout) await fireEvent(n as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 328, height: 1400 } } });
  expect(limit()).toBe(504 - TOP);
  expect(screen.container.queryAll((n) => /ScrollView$/.test(String(n.type)))[0].props.keyboardShouldPersistTaps).toBe('handled');
});

it('the clients seen last, shown before anything is typed, the same', async () => {
  await render(<UniversalClientSearch searchFn={async () => people} onSelect={jest.fn()} initialRecent={people.slice(0, 5).map((p) => ({ ...p, last_seen_at: '2026-12-22T09:00:00.000Z' }))} debounceMs={0} />);
  await fireEvent(screen.getByLabelText('Search clients'), 'focus');
  expect(limit()).toBe(Infinity);
  await emit('keyboardDidShow', 344);
  expect(limit()).toBe(344 - TOP);
});
