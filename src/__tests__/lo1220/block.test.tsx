/** LO 1220 r1: the block, when its question about the team is slow, crosses, or is answered while the coach is away. */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

let mockCoach = 'b0';
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: mockCoach, role: 'coach' }) }));
const mockStatus = jest.fn();
jest.mock('../../services/api', () => ({ __esModule: true, default: { get: () => mockStatus() } }));
const mockCapture = jest.fn();
jest.mock('../../services/sentry', () => ({ captureError: () => mockCapture(), setSentryUser: jest.fn() }));
import FinishGetPaid from '../../components/coach/setup/FinishGetPaid';

const no = () => Object.assign(new Error('403'), { response: { status: 403, data: { code: 'sub_coach_billing_blocked' } } });
let n = 0;
beforeEach(() => { mockCoach = `b${(n += 1)}`; mockStatus.mockReset(); mockCapture.mockReset(); });
function page() {
  const on: Record<string, Array<() => void>> = { focus: [], blur: [] };
  let focused = true;
  const nav = {
    isFocused: () => focused, getState: () => ({ type: 'stack' }), dispatch: jest.fn(), navigate: jest.fn(),
    addListener: (e: string, run: () => void) => { on[e].push(run); return () => { on[e] = on[e].filter((r) => r !== run); }; },
  };
  const go = (to: boolean) => act(async () => { focused = to; on[to ? 'focus' : 'blur'].forEach((r) => r()); });
  return { nav, go };
}

it('the answer "member" comes while Get paid is open: back on the page the button says Codes and works', async () => {
  let refuse: (e: Error) => void = () => undefined;
  mockStatus.mockImplementation(() => new Promise((_r, j) => { refuse = j; }));
  const { nav, go } = page();
  const ui = await render(<FinishGetPaid navigation={nav} />);
  await fireEvent.press(ui.getByTestId('share-get-paid'));
  expect(nav.dispatch).toHaveBeenCalledTimes(1);
  await go(false);
  await act(async () => { refuse(no()); });
  await go(true);
  await fireEvent.press(ui.getByTestId('share-codes'));
  expect(nav.navigate).toHaveBeenCalledTimes(1);
  expect(mockCapture).not.toHaveBeenCalled();
});

it('Get paid, back, Get paid, back, again: the button never goes dead', async () => {
  mockStatus.mockResolvedValue({ data: {} });
  const { nav, go } = page();
  const ui = await render(<FinishGetPaid navigation={nav} />);
  for (let i = 1; i <= 3; i += 1) {
    await fireEvent.press(ui.getByTestId('share-get-paid'));
    await fireEvent.press(ui.getByTestId('share-get-paid'));
    expect(nav.dispatch).toHaveBeenCalledTimes(i);
    await go(false); await go(true);
  }
});

it.each([['401', 401, {}], ['a 403 of another kind', 403, { code: 'LOCKED_DUNNING' }], ['500', 500, {}], ['no signal', 0, {}]])('%s is no word that the coach is a member', async (_n, status, data) => {
  mockStatus.mockRejectedValue(status ? Object.assign(new Error('x'), { response: { status, data } }) : Object.assign(new Error('Network Error'), { isAxiosError: true }));
  const ui = await render(<FinishGetPaid navigation={page().nav} />);
  await act(async () => undefined);
  expect(ui.getByText('Finish Get paid setup to share your link.')).toBeTruthy();
  expect(ui.queryByTestId('share-codes')).toBeNull();
});

it('CROSSING: a member who left the team; the newer answer is there first, the older one lands last', async () => {
  const wait: Array<{ ok: (v: object) => void; no: (e: Error) => void }> = [];
  mockStatus.mockImplementation(() => new Promise((ok, j) => { wait.push({ ok, no: j }); }));
  const first = await render(<FinishGetPaid navigation={page().nav} />);
  await first.unmount();
  const ui = await render(<FinishGetPaid navigation={page().nav} />);
  await act(async () => { wait[1].ok({ data: {} }); });
  await act(async () => { wait[0].no(no()); });
  expect(ui.getByText('Finish Get paid setup to share your link.')).toBeTruthy();
});
