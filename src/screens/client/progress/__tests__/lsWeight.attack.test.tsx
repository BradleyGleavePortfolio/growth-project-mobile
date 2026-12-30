/** LS-FIRST-WEEK-1-M: the weight field under odd input. */
import React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
jest.mock('../../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), warning: jest.fn(), success: jest.fn(), error: jest.fn() } }));
import LogWeightSheetV2 from '../LogWeightSheetV2';
const LAST = { id: 'b', userId: 'u1', coachId: '', date: '2026-12-18', weight: 172.4, unit: 'lbs' as const, createdAt: '' };
const el = (lastLog: typeof LAST | null, unit: 'lb' | 'kg' = 'lb', visible = true) => <LogWeightSheetV2 visible={visible} unit={unit} today="2026-12-23" lastLog={lastLog} coachName={null} onClose={jest.fn()} onSaved={jest.fn()} />;
type V = Awaited<ReturnType<typeof render>>;
const press = async (v: V, id: string, n = 1) => { for (let i = 0; i < n; i += 1) await act(async () => { fireEvent.press(v.getByTestId(id)); }); };
const type = async (v: V, words: string) => { await act(async () => { fireEvent.changeText(v.getByTestId('log-weight-input'), words); }); };
const shown = (v: V) => v.getByTestId('log-weight-input').props.value;
const waits = (v: V) => ['log-weight-remove', 'log-weight-add'].map((id) => v.getByTestId(id).props.accessibilityState?.disabled === true);
afterEach(cleanup);

it('odd input on a first weigh-in', async () => {
  const out: unknown[] = [];
  for (const t of ['0', '1', '72,5', '99999', '.', ',', '-5', 'abc', ' ', '172.', '1e3', '172.4.5']) {
    const v = await render(el(null));
    await type(v, t); const w = waits(v)[1]; await press(v, 'log-weight-add', 2);
    out.push([t, w, shown(v), v.getByTestId('log-weight-save').props.accessibilityState?.disabled === true]);
    await v.unmount();
  }
  console.log(JSON.stringify(out));
  // Where no number stands, nothing is written.
  for (const [t, w, s] of out as [string, boolean, string][]) if (Number.isNaN(parseFloat(t.replace(',', '.')))) expect([t, w, s]).toEqual([t, true, t]);
});
it('the older weigh-ins arrive after the sheet opened: they fill it and wake the steps; typed and removed: steps from the older', async () => {
  const v = await render(el(null)); expect(waits(v)).toEqual([true, true]);
  await v.rerender(el(LAST)); expect([shown(v), ...waits(v)]).toEqual(['172.4', false, false]);
  await type(v, ''); await press(v, 'log-weight-remove', 2); expect(shown(v)).toBe('172.2');
});
it('closed and opened again empty: it waits again; kg too', async () => {
  const v = await render(el(null, 'kg')); await type(v, '72,5'); await press(v, 'log-weight-add'); expect(shown(v)).toBe('72.6');
  await v.rerender(el(null, 'kg', false)); await v.rerender(el(null, 'kg', true)); expect([shown(v), ...waits(v)]).toEqual(['', true, true]);
});
