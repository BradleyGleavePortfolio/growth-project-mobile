/**
 * FIRST-WEEK-M, row 10: the first weigh-in. With no number on the sheet and none before it, less and more have nothing to
 * step from: "0.1 lb more" wrote 40.0, the least the server takes. They wait until a number stands there.
 */
import React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';

jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), warning: jest.fn(), success: jest.fn(), error: jest.fn() } }));
import LogWeightSheetV2 from '../LogWeightSheetV2';

const LAST = { id: 'b', userId: 'u1', coachId: '', date: '2026-12-18', weight: 172.4, unit: 'lbs' as const, createdAt: '' };
const sheet = (lastLog: typeof LAST | null) => render(<LogWeightSheetV2 visible unit="lb" today="2026-12-23" lastLog={lastLog} coachName={null} onClose={jest.fn()} onSaved={jest.fn()} />);
type Drawn = Awaited<ReturnType<typeof render>>;
const press = async (v: Drawn, id: string) => { await act(async () => { fireEvent.press(v.getByTestId(id)); }); };
const type = async (v: Drawn, words: string) => { await act(async () => { fireEvent.changeText(v.getByTestId('log-weight-input'), words); }); };
const shown = (v: Drawn) => v.getByTestId('log-weight-input').props.value;
const waits = (v: Drawn) => ['log-weight-remove', 'log-weight-add'].map((id) => v.getByTestId(id).props.accessibilityState?.disabled === true);
afterEach(cleanup);

it('the first weigh-in: less and more wait for a number and write none', async () => {
  const v = await sheet(null);
  expect(waits(v)).toEqual([true, true]);
  await press(v, 'log-weight-add');
  await press(v, 'log-weight-remove');
  expect(shown(v)).toBe('');
});

it('a typed number wakes them; emptied again, they wait again', async () => {
  const v = await sheet(null);
  await type(v, '172');
  expect(waits(v)).toEqual([false, false]);
  await press(v, 'log-weight-add');
  expect(shown(v)).toBe('172.1');
  await type(v, '');
  expect(waits(v)).toEqual([true, true]);
});

it('with a weigh-in before it they step from that one, also when the field was emptied', async () => {
  const v = await sheet(LAST);
  expect([shown(v), ...waits(v)]).toEqual(['172.4', false, false]);
  await type(v, '');
  await press(v, 'log-weight-add');
  expect(shown(v)).toBe('172.5');
});

// The first digit of "172" is no weight: from it, plus wrote 40.0 as well.
it.each([['a first weigh-in', null], ['a later one', LAST]])('%s: they wait until what is typed can be a weight', async (_when, last) => {
  const v = await sheet(last);
  for (const words of ['1', '17', '0', '1600']) {
    await type(v, words);
    await press(v, 'log-weight-add');
    await press(v, 'log-weight-remove');
    expect([shown(v), ...waits(v)]).toEqual([words, true, true]);
  }
  await type(v, '172');
  await press(v, 'log-weight-remove');
  expect([shown(v), ...waits(v)]).toEqual(['171.9', false, false]);
  await type(v, '40');
  await press(v, 'log-weight-remove');
  expect(shown(v)).toBe('40.0');
});
