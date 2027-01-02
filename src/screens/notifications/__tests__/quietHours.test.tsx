/**
 * QUIET-PICK (#DYN-E121): quiet hours are off until a client or a coach switches them on and picks From and To. The page,
 * notificationsApi and the answer a failed save gets are the real ones; the server is a row for each account.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn() }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../config/featureFlags', () => ({ NOTIFICATIONS_MOCK_ENABLED: false, featureFlags: {} }));
jest.mock('../../../lib/consultation/report', () => ({ reportUnexpected: jest.fn() }));
jest.mock('../../settings/usePlanRenewalGate', () => {
  const gate = { renewalOn: false, gateFailed: false, rereadIfFailed: () => Promise.resolve() };
  return { usePlanRenewalGate: () => gate };
});
jest.mock('../../../ui/pickers/PhonePicker', () => ({
  PhonePicker: (props: object) => require('react').createElement(require('react-native').View, props),
}));
const mockWho = { id: 'client-a', role: 'client' };
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => mockWho }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), patch: jest.fn() }, notificationsApi: {} }));

import api from '../../../services/api';
import Settings from '../NotificationPreferencesScreen';

const { get, patch } = api as unknown as Record<'get' | 'patch', jest.Mock>;
type Row = Record<string, boolean | string>;
const OFF: Row = { quiet_hours_enabled: false, quiet_hours_start: '22:00', quiet_hours_end: '06:00' };
const ON: Row = { ...OFF, quiet_hours_enabled: true };
const ONE_SENTENCE = 'Messages still arrive while your phone stays silent.';
let rows: Record<string, Row>;

const sent = () => patch.mock.calls.map(([, body]) => body);
const quiet = () => screen.getByLabelText('Quiet hours');
const open = async (who = mockWho.id, role = mockWho.role) => {
  Object.assign(mockWho, { id: who, role });
  const view = await render(<Settings />);
  await screen.findByLabelText('Mute all notifications');
  return view;
};
const flip = async (on: boolean) => { await act(async () => { await fireEvent(quiet(), 'valueChange', on); }); };
const tap = async (name: string) => { await act(async () => { await fireEvent.press(screen.getByLabelText(name)); }); };
const turn = async (h: number, m: number) => { await act(async () => { screen.getByTestId('quiet-hours-wheels').props.onPicked(new Date(2000, 0, 1, h, m)); }); };
const done = async () => { await act(async () => { screen.getByTestId('quiet-hours-wheels').props.onClose(); }); };
const wait = async (ms: number) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  Object.assign(mockWho, { id: 'client-a', role: 'client' });
  rows = { 'client-a': { ...OFF }, 'coach-b': { ...OFF } };
  get.mockImplementation(async () => ({ data: { ...rows[mockWho.id] } }));
  patch.mockImplementation(async (_path: string, body: Row) => ({ data: { ...Object.assign(rows[mockWho.id], body) } }));
});
afterEach(() => { jest.useRealTimers(); });

describe.each([['client', 'client-a'], ['coach', 'coach-b']])('a %s', (role, who) => {
  it('has no quiet hours until the switch is on: no times stand there, and one sentence says what it does', async () => {
    await open(who, role);
    expect(quiet().props.value).toBe(false);
    expect(screen.getByText(ONE_SENTENCE)).toBeTruthy();
    expect(screen.queryByText('From')).toBeNull();
    expect(screen.queryByText(/9:00 PM|8:00 AM/)).toBeNull();
  });

  it('switches them on, picks both times, and each is saved at once', async () => {
    await open(who, role);
    await flip(true);
    expect(sent()).toEqual([ON]);
    await tap('From, 10:00 PM');
    await turn(23, 30);
    await done();
    await wait(1);
    await tap('To, 6:00 AM');
    await turn(7, 15);
    await wait(600); // the wheels rest, Done is not tapped
    expect(sent().slice(1)).toEqual([{ ...ON, quiet_hours_start: '23:30' }, { ...ON, quiet_hours_start: '23:30', quiet_hours_end: '07:15' }]);
    expect(screen.getByLabelText('From, 11:30 PM')).toBeTruthy();
    expect(screen.getByLabelText('To, 7:15 AM')).toBeTruthy();
    expect(rows[who]).toMatchObject({ quiet_hours_start: '23:30', quiet_hours_end: '07:15' });
  });
});

it('switching off sends that alone', async () => {
  rows['client-a'] = { ...ON };
  await open();
  await flip(false);
  expect(sent()).toEqual([{ quiet_hours_enabled: false }]);
  expect(screen.queryByText('From')).toBeNull();
});

it('a turn while the save before it is on its way stays, and is saved after it', async () => {
  rows['client-a'] = { ...ON };
  await open();
  let answer = () => undefined as void;
  patch.mockImplementationOnce((_path: string, body: Row) => new Promise((ok) => { answer = () => ok({ data: { ...Object.assign(rows['client-a'], body) } }); }));
  await tap('From, 10:00 PM');
  await turn(23, 0);
  await wait(600);
  await turn(23, 30);
  await act(async () => { answer(); });
  expect(screen.getByLabelText('From, 11:30 PM')).toBeTruthy();
  await wait(600);
  expect(sent().map((body) => body.quiet_hours_start)).toEqual(['23:00', '23:30']);
});

it('a time that could not be saved goes back, and the page says so', async () => {
  rows['client-a'] = { ...ON };
  await open();
  patch.mockRejectedValue(Object.assign(new Error('Network Error'), { isAxiosError: true }));
  await tap('To, 6:00 AM');
  await turn(9, 0);
  await done();
  await wait(1);
  await waitFor(() => expect(screen.getByTestId('notification-prefs-save-failed')).toHaveTextContent(/^Your quiet hours setting was not saved because the app could not reach the server/));
  expect(screen.getByLabelText('To, 6:00 AM')).toBeTruthy();
  // Right under the times: over the card it would be off the page on a small phone.
  const drawn = JSON.stringify(screen.toJSON());
  const at = ['"quiet-hours-to"', '"notification-prefs-save-failed"', '"Notification types"'].map((part) => drawn.indexOf(part));
  expect(at.every((place, i) => place > (i ? at[i - 1] : 0))).toBe(true);
});

it('From and To at the same time are not sent: the page asks for two different times', async () => {
  rows['client-a'] = { ...ON };
  await open();
  await tap('To, 6:00 AM');
  await turn(22, 0);
  await done();
  await wait(5000);
  expect(sent()).toEqual([]);
  expect(screen.getByText('From and To are the same. Pick two different times.')).toBeTruthy();
});

it('a page left right after the last turn still saves it, once', async () => {
  rows['client-a'] = { ...ON };
  const view = await open();
  await tap('From, 10:00 PM');
  await turn(21, 45);
  await view.unmount();
  await wait(5000);
  expect(sent()).toEqual([{ ...ON, quiet_hours_start: '21:45' }]);
});

it('a second account on the same phone sees and changes its own hours only', async () => {
  rows['client-a'] = { ...ON, quiet_hours_start: '23:30' };
  const first = await open();
  expect(screen.getByLabelText('From, 11:30 PM')).toBeTruthy();
  await first.unmount();
  await open('coach-b', 'coach');
  expect(quiet().props.value).toBe(false);
  await flip(true);
  expect(screen.getByLabelText('From, 10:00 PM')).toBeTruthy();
  expect(rows['client-a']).toEqual({ ...ON, quiet_hours_start: '23:30' });
});

it('a server from before the choice: the page states its one window, and offers and sends nothing', async () => {
  rows['client-a'] = { quiet_hours_start: '22:00', quiet_hours_end: '06:00', muted: false };
  await open();
  expect(screen.getByText('Quiet hours, 9:00 PM to 8:00 AM')).toBeTruthy();
  expect(screen.queryByLabelText('Quiet hours')).toBeNull();
  await act(async () => { await fireEvent(screen.getByLabelText('Mute all notifications'), 'valueChange', true); });
  expect(sent()).toEqual([{ muted: true }]);
});
