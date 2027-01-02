/**
 * QUIET-PICK (#DYN-E121, the look #DYN-E128): quiet hours are off until a client or a coach turns them on and picks From and
 * To, on a page of their own: the sign on a door. The pages, notificationsApi and the answer a failed save gets are the real
 * ones; the server is a row for each account. Saturday, January 2, 9:41 PM on the phone.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockBlur = new Set<() => void>();
jest.mock('@react-navigation/native', () => {
  const navigation = { goBack: jest.fn(), navigate: jest.fn(), addListener: (_event: string, tell: () => void) => { mockBlur.add(tell); return () => mockBlur.delete(tell); } };
  return { useNavigation: () => navigation };
});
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
import { untilWords } from '../QuietHoursPage';

const { get, patch } = api as unknown as Record<'get' | 'patch', jest.Mock>;
type Row = Record<string, boolean | string>;
const OFF: Row = { quiet_hours_enabled: false, quiet_hours_start: '22:00', quiet_hours_end: '06:00' };
const ON: Row = { ...OFF, quiet_hours_enabled: true };
let rows: Record<string, Row>;

const sent = () => patch.mock.calls.map(([, body]) => body);
const settings = async (who = mockWho.id, role = mockWho.role) => {
  Object.assign(mockWho, { id: who, role });
  const view = await render(<Settings />);
  await screen.findByLabelText('Mute all notifications');
  return view;
};
const tap = async (name: string | RegExp) => { await act(async () => { await fireEvent.press(screen.getByLabelText(name)); }); };
/** Settings, and a tap on its Quiet hours row. */
const open = async (who?: string, role?: string) => {
  const view = await settings(who, role);
  await tap(/^Quiet hours, /);
  return view;
};
const wait = async (ms: number) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };
/** A ready hour is seen as picked, the hours go by themselves, and then it is saved. */
const seen = async () => { await wait(500); await wait(1); };
const turn = async (h: number, m: number) => { await act(async () => { screen.getByTestId('quiet-hours-wheels').props.onPicked(new Date(2000, 0, 1, h, m)); }); };
const done = async () => { await act(async () => { screen.getByTestId('quiet-hours-wheels').props.onClose(); }); };
/** The page's own Back; Settings under it has one too. */
const back = async () => { await act(async () => { await fireEvent.press(screen.getByTestId('quiet-hours-back')); }); };
const phoneBack = async () => { await act(async () => { screen.getByTestId('quiet-hours-page').props.onRequestClose(); }); };
const offline = () => Object.assign(new Error('Network Error'), { isAxiosError: true });

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2027, 0, 2, 21, 41) });
  jest.clearAllMocks();
  mockBlur.clear();
  Object.assign(mockWho, { id: 'client-a', role: 'client' });
  rows = { 'client-a': { ...OFF }, 'coach-b': { ...OFF } };
  get.mockImplementation(async () => ({ data: { ...rows[mockWho.id] } }));
  patch.mockImplementation(async (_path: string, body: Row) => ({ data: { ...Object.assign(rows[mockWho.id], body) } }));
});
afterEach(() => { jest.useRealTimers(); });

describe.each([['client', 'client-a'], ['coach', 'coach-b']])('a %s', (role, who) => {
  it('has no quiet hours to begin with: Come in hangs on the door, and no times', async () => {
    await open(who, role);
    for (const words of ['Come in', 'at any hour', 'Quiet hours are off', 'Messages can ring at any hour.\nQuiet hours keep your phone silent.']) expect(screen.getByText(words)).toBeTruthy();
    expect(screen.queryByText('Do not\ndisturb')).toBeNull();
    expect(screen.queryByText(/\d (AM|PM)/)).toBeNull();
    expect(screen.queryByText(/still rings/)).toBeNull();
    expect(sent()).toEqual([]);
  });

  it('turns them on, picks a ready hour and another time, each saved at once, and Settings shows them', async () => {
    await open(who, role);
    await tap('Turn on quiet hours');
    await wait(1);
    expect(sent()).toEqual([ON]);
    for (const words of ['Do not\ndisturb', 'Starts in 19 minutes', 'Every night. Messages still arrive while your phone stays silent.', 'A reminder an hour before a session still rings. Tap a time to change it.']) expect(screen.getByText(words)).toBeTruthy();
    await tap('From, 10:00 PM');
    expect(screen.getByLabelText('10:00 PM').props.accessibilityState.selected).toBe(true);
    await tap('11:30 PM');
    expect(screen.getByLabelText('11:30 PM').props.accessibilityState.selected).toBe(true);
    await seen();
    expect(screen.queryByLabelText('12:30 AM')).toBeNull();
    expect(screen.getByText('Starts in 1 hr 49 min')).toBeTruthy();
    await tap('To, 6:00 AM');
    await tap('Another time');
    await turn(7, 15);
    await wait(600); // the wheels rest, Done is not tapped
    expect(sent().slice(1)).toEqual([{ ...ON, quiet_hours_start: '23:30' }, { ...ON, quiet_hours_start: '23:30', quiet_hours_end: '07:15' }]);
    await done();
    await back();
    expect(screen.queryByTestId('quiet-hours-page')).toBeNull();
    expect(screen.getByLabelText('Quiet hours, 11:30 PM to 7:15 AM')).toBeTruthy();
    expect(rows[who]).toMatchObject({ quiet_hours_enabled: true, quiet_hours_start: '23:30', quiet_hours_end: '07:15' });
  });
});

it('offers nine hours around a night for each end, every half hour', async () => {
  rows['client-a'] = { ...ON };
  await open();
  const ready = () => screen.getAllByTestId('quiet-hours-ready').map((hour) => hour.props.accessibilityLabel);
  await tap('From, 10:00 PM');
  expect(ready()).toEqual(['9:00 PM', '9:30 PM', '10:00 PM', '10:30 PM', '11:00 PM', '11:30 PM', '12:00 AM', '12:30 AM', '1:00 AM']);
  await tap('To, 6:00 AM');
  expect(ready()).toEqual(['5:00 AM', '5:30 AM', '6:00 AM', '6:30 AM', '7:00 AM', '7:30 AM', '8:00 AM', '8:30 AM', '9:00 AM']);
  await tap('To, 6:00 AM'); // the same time again puts the hours away
  expect(screen.queryAllByTestId('quiet-hours-ready')).toEqual([]);
});

it.each([
  ['22:00', '06:00', 'night'],
  ['18:00', '20:00', 'night'],
  ['05:00', '09:00', 'night'],
  ['13:00', '15:00', 'day'],
  ['09:00', '17:00', 'day'],
])('from %s to %s it says Every %s', async (start, end, word) => {
  rows['client-a'] = { ...ON, quiet_hours_start: start, quiet_hours_end: end };
  await open();
  expect(screen.getByText(/^Every /)).toHaveTextContent(`Every ${word}. Messages still arrive while your phone stays silent.`);
});

it('turning them off sends that alone', async () => {
  rows['client-a'] = { ...ON };
  await open();
  await tap('Turn off');
  await wait(1);
  expect(sent()).toEqual([{ quiet_hours_enabled: false }]);
  expect(screen.getByText('Come in')).toBeTruthy();
});

it('what is tapped while a save is on its way stands at once, and is saved after it', async () => {
  rows['client-a'] = { ...ON };
  await open();
  let answer = () => undefined as void;
  patch.mockImplementationOnce((_path: string, body: Row) => new Promise((ok) => { answer = () => ok({ data: { ...Object.assign(rows['client-a'], body) } }); }));
  await tap('From, 10:00 PM');
  await tap('11:00 PM');
  await seen();
  await tap('From, 11:00 PM');
  await tap('11:30 PM');
  await seen();
  await act(async () => { answer(); });
  expect(screen.getByLabelText('From, 11:30 PM')).toBeTruthy();
  await wait(1);
  expect(sent().map((body) => body.quiet_hours_start)).toEqual(['23:00', '23:30']);
});

it('Turn off while a time is on its way is not lost', async () => {
  rows['client-a'] = { ...ON };
  await open();
  let answer = () => undefined as void;
  patch.mockImplementationOnce((_path: string, body: Row) => new Promise((ok) => { answer = () => ok({ data: { ...Object.assign(rows['client-a'], body) } }); }));
  await tap('From, 10:00 PM');
  await tap('11:00 PM');
  await seen();
  await tap('Turn off');
  expect(screen.getByText('Come in')).toBeTruthy();
  await act(async () => { answer(); });
  await wait(1);
  expect(sent()).toEqual([{ ...ON, quiet_hours_start: '23:00' }, { quiet_hours_enabled: false }]);
  expect(screen.getByText('Come in')).toBeTruthy();
});

it('a time that could not be saved goes back, and the page in sight says so', async () => {
  rows['client-a'] = { ...ON };
  await open();
  patch.mockRejectedValue(offline());
  await tap('To, 6:00 AM');
  await tap('9:00 AM');
  await seen();
  const said = /^Your quiet hours setting was not saved because the app could not reach the server/;
  await waitFor(() => expect(screen.getByTestId('notification-prefs-save-failed')).toHaveTextContent(said));
  expect(screen.getByLabelText('To, 6:00 AM')).toBeTruthy();
  const order = (...parts: string[]) => { const drawn = JSON.stringify(screen.toJSON()); const at = parts.map((part) => drawn.indexOf(part)); return at.every((place, i) => place > (i ? at[i - 1] : 0)); };
  expect(order('"Starts in 19 minutes"', '"notification-prefs-save-failed"', '"Turn off"')).toBe(true);
  // Left just then, Settings says it, right under the row.
  await back();
  expect(screen.getByTestId('notification-prefs-save-failed')).toHaveTextContent(said);
  expect(order('"quiet-hours"', '"notification-prefs-save-failed"', '"Notification types"')).toBe(true);
});

it('From and To at the same time are not sent: the page asks for two different times', async () => {
  rows['client-a'] = { ...ON };
  await open();
  await tap('To, 6:00 AM');
  await tap('Another time');
  await turn(22, 0);
  await done();
  await wait(5000);
  expect(sent()).toEqual([]);
  expect(screen.getByText('From and To are the same. Pick two different times.')).toBeTruthy();
  expect(screen.queryByText(/^(Starts|Ends) in/)).toBeNull();
  await back(); // left so: Settings shows what is saved, not what was never sent
  expect(screen.getByLabelText('Quiet hours, 10:00 PM to 6:00 AM')).toBeTruthy();
});

it('a save that fails while the wheels are still open is said at once', async () => {
  rows['client-a'] = { ...ON };
  await open();
  patch.mockRejectedValue(offline());
  await tap('From, 10:00 PM');
  await tap('Another time');
  await turn(21, 15);
  await wait(600);
  expect(screen.getByTestId('quiet-hours-wheels')).toBeTruthy();
  await waitFor(() => expect(screen.getByTestId('notification-prefs-save-failed')).toBeTruthy());
});

it('left right after a tap, it is still saved, once: the page alone, or Settings with it', async () => {
  rows['client-a'] = { ...ON };
  const view = await open();
  await tap('From, 10:00 PM');
  await tap('9:30 PM');
  await back();
  expect(screen.getByLabelText('Quiet hours, 9:30 PM to 6:00 AM')).toBeTruthy();
  await wait(5000);
  expect(sent()).toEqual([{ ...ON, quiet_hours_start: '21:30' }]);
  await tap(/^Quiet hours, /);
  await tap('From, 9:30 PM');
  await tap('1:00 AM');
  await view.unmount();
  await wait(5000);
  expect(sent().slice(1)).toEqual([{ ...ON, quiet_hours_start: '01:00' }]);
});

it('a second account on the same phone sees and changes its own hours only', async () => {
  rows['client-a'] = { ...ON, quiet_hours_start: '23:30' };
  const first = await settings();
  expect(screen.getByLabelText('Quiet hours, 11:30 PM to 6:00 AM')).toBeTruthy();
  await first.unmount();
  await open('coach-b', 'coach');
  await tap('Turn on quiet hours');
  await wait(1);
  expect(screen.getByLabelText('From, 10:00 PM')).toBeTruthy();
  expect(rows['client-a']).toEqual({ ...ON, quiet_hours_start: '23:30' });
});

it('a server from before the choice: Settings states its one window, and offers and sends nothing', async () => {
  rows['client-a'] = { quiet_hours_start: '22:00', quiet_hours_end: '06:00', muted: false };
  await settings();
  expect(screen.getByText('Quiet hours, 9:00 PM to 8:00 AM')).toBeTruthy();
  expect(screen.queryByTestId('quiet-hours')).toBeNull();
  await act(async () => { await fireEvent(screen.getByLabelText('Mute all notifications'), 'valueChange', true); });
  expect(sent()).toEqual([{ muted: true }]);
});

it('the row waits while everything is muted, as the switches do: Messages can ring would not be true', async () => {
  rows['client-a'] = { ...ON, muted: true };
  await settings();
  expect(screen.getByLabelText('Quiet hours, 10:00 PM to 6:00 AM').props.accessibilityState.disabled).toBe(true);
  await tap(/^Quiet hours, /);
  expect(screen.queryByTestId('quiet-hours-page')).toBeNull();
});

it('the phone\'s own Back puts the hours away, then the page; a page that opens over Settings closes the door too', async () => {
  rows['client-a'] = { ...ON };
  await open();
  await tap('From, 10:00 PM');
  await phoneBack();
  expect(screen.queryAllByTestId('quiet-hours-ready')).toEqual([]);
  expect(screen.getByTestId('quiet-hours-page')).toBeTruthy();
  await phoneBack();
  expect(screen.queryByTestId('quiet-hours-page')).toBeNull();
  await tap(/^Quiet hours, /);
  await act(async () => { mockBlur.forEach((tell) => tell()); });
  expect(screen.queryByTestId('quiet-hours-page')).toBeNull();
});

describe('the time that is left', () => {
  it('counts down by the minute while the page is open, and no clock runs when it is closed', async () => {
    rows['client-a'] = { ...ON };
    await settings();
    await wait(1000);
    const before = jest.getTimerCount();
    await tap(/^Quiet hours, /);
    expect(screen.getByText('Starts in 19 minutes')).toBeTruthy();
    for (let minute = 0; minute < 18; minute += 1) await wait(60_000);
    expect(screen.getByText('Starts in 1 minute')).toBeTruthy();
    await wait(60_000);
    expect(screen.getByText('Ends in 8 hr')).toBeTruthy();
    await back();
    await wait(1000); // the tap's own movement ends
    expect(jest.getTimerCount()).toBe(before);
  });

  const zone = (tz?: string) => require('vm').runInThisContext(tz ? `process.env.TZ = '${tz}'` : 'delete process.env.TZ');
  const was = process.env.TZ;
  beforeAll(() => zone('America/Los_Angeles'));
  afterAll(() => zone(was));
  it.each([
    ['an evening', [0, 2, 21, 41, 0], 'Starts in 19 minutes'],
    ['half a minute later', [0, 2, 21, 41, 30], 'Starts in 19 minutes'],
    ['the afternoon', [0, 2, 16, 40, 0], 'Starts in 5 hr 20 min'],
    ['the very start', [0, 2, 22, 0, 0], 'Ends in 8 hr'],
    ['after midnight', [0, 3, 5, 59, 0], 'Ends in 1 minute'],
    ['the very end', [0, 3, 6, 0, 0], 'Starts in 16 hr'],
    ['the night the clocks go forward', [2, 13, 23, 0, 0], 'Ends in 6 hr'],
    ['the night the clocks go back', [10, 6, 23, 0, 0], 'Ends in 8 hr'],
  ])('%s', (_name, [month, day, h, m, sec], words) => {
    expect(untilWords('22:00', '06:00', new Date(2027, month, day, h, m, sec))).toBe(words);
  });
  it('a window inside one day', () => {
    expect(untilWords('13:00', '14:30', new Date(2027, 0, 2, 13, 45))).toBe('Ends in 45 minutes');
    expect(untilWords('13:00', '14:30', new Date(2027, 0, 2, 15, 0))).toBe('Starts in 22 hr');
  });
});
