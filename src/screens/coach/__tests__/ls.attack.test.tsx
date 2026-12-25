/**
 * COACH-HOURS-PICK-M: a coach sets the weekly hours and a day off by tapping. The real pages with their real hooks; only the
 * network and the phone's own picker are stand-ins: jest has no phone, so its part keeps its props and the tests turn it.
 * The numbers run once more on a phone in Los Angeles and in Sydney (coachHoursPick.*.test.tsx).
 */
import React from 'react';
import { AccessibilityInfo, Alert, Keyboard } from 'react-native';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AvailabilityOverride, AvailabilityWindow, CoachCalendar, CoachingSession } from '../../../api/schedulingApi';

let mockPhoneZone = 'America/New_York';
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('../../../ui/pickers/PhonePicker', () => ({
  bringInSight: jest.fn(), PhonePicker: (props: object) => require('react').createElement(require('react-native').View, props),
}));
jest.mock('../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../api/schedulingApi'),
  resolveClientTimezone: () => mockPhoneZone,
  schedulingApi: {
    getAvailability: jest.fn(), setAvailability: jest.fn(), getOpenSlots: jest.fn(), listMyAvailabilityOverrides: jest.fn(),
    createAvailabilityOverride: jest.fn(), deleteAvailabilityOverride: jest.fn(), getCoachCalendar: jest.fn(),
  },
}));

import { schedulingApi } from '../../../api/schedulingApi';
import { bringInSight } from '../../../ui/pickers/PhonePicker';
import CoachAvailabilityEditorScreen from '../CoachAvailabilityEditorScreen';
import CoachTimeOffScreen from '../CoachTimeOffScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const h = (hour: number, minute = 0) => hour * 60 + minute;
const win = (day_of_week: number, start_minute: number, end_minute: number, session_type_id: string | null = null) =>
  ({ id: `${day_of_week}-${start_minute}`, coach_id: 'coach-1', day_of_week, start_minute, end_minute, session_type_id }) as AvailabilityWindow;
const off = (date: string, start_minute: number | null = null, end_minute: number | null = null, kind: AvailabilityOverride['kind'] = start_minute === null ? 'holiday' : 'block') =>
  ({ id: `o-${date}`, coach_id: 'coach-1', date: `${date}T00:00:00.000Z`, start_minute, end_minute, kind, note: null }) as AvailabilityOverride;
const refused = { response: { status: 500, data: {} } };
const zoneIs = (timezone: string) => api.getOpenSlots.mockResolvedValue({ coach_id: 'coach-1', timezone, generated_at: '', slots: [] });
/** What the server keeps: a save makes new rows, in order. */
const store = (windows: { day_of_week: number; start_minute: number; end_minute: number; session_type_id?: string }[]) => windows
  .map((w, i) => ({ ...win(w.day_of_week, w.start_minute, w.end_minute, w.session_type_id ?? null), id: `new-${i}` })).sort((a, b) => a.day_of_week - b.day_of_week || a.start_minute - b.start_minute);

const spoken: string[] = [];
const clients: QueryClient[] = [];
beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-23T15:00:00Z'), advanceTimers: true }); // Wednesday, 10 AM in New York
  jest.clearAllMocks();
  mockPhoneZone = 'America/New_York';
  spoken.length = 0;
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation((words) => { spoken.push(words); });
  zoneIs('America/New_York');
  api.getAvailability.mockResolvedValue([win(1, h(9), h(17))]);
  api.setAvailability.mockImplementation(async (_id, { windows }) => store(windows));
  api.listMyAvailabilityOverrides.mockResolvedValue([]);
  api.createAvailabilityOverride.mockImplementation(async (input) => off(input.date));
  api.deleteAvailabilityOverride.mockResolvedValue(undefined);
  api.getCoachCalendar.mockResolvedValue({ sessions: [] } as unknown as CoachCalendar);
});
afterEach(async () => { await cleanup(); clients.splice(0).forEach((qc) => qc.clear()); jest.restoreAllMocks(); jest.useRealTimers(); });

const settle = () => act(async () => { await jest.advanceTimersByTimeAsync(60); });
async function open(page: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(qc);
  const view = await render(<QueryClientProvider client={qc}>{page}</QueryClientProvider>);
  await settle();
  const PICKER = /^(hours-wheels|time-off-picker)$/;
  const button = (name: string, n = 0) => view.getAllByRole('button', { name })[n];
  return {
    view, qc, button,
    press: async (name: string, n = 0) => { await fireEvent.press(button(name, n)); await settle(); },
    says: (name: string, n = 0) => (button(name, n).props.accessibilityValue as { text: string }).text,
    picker: () => view.queryByTestId(PICKER)?.props as { mode: string; value: Date; minDay?: Date } | undefined,
    pickers: () => view.queryAllByTestId(PICKER).length,
    turn: (to: Date) => act(async () => { view.getByTestId(PICKER).props.onPicked(to); }),
    done: () => act(async () => { view.getByTestId(PICKER).props.onClose(); }),
    has: (words: string) => view.queryAllByText(words).length,
  };
}
const clock = (minute: number) => new Date(2000, 0, 1, Math.floor(minute / 60) % 24, minute % 60);
const hours = () => open(<CoachAvailabilityEditorScreen route={{ key: 'a', name: 'CoachAvailabilityEditor', params: { coachId: 'coach-1' } }} />);
const timeOff = () => open(<CoachTimeOffScreen />);
const [START, END, SAVE] = ['Monday, start time', 'Monday, end time', 'Save availability'];
const END_FIRST = 'The end time must be after the start time.';
const FIX = 'Fix the times marked above, then save again.';
const sentHours = () => api.setAvailability.mock.calls.map(([, { windows }]) => JSON.parse(JSON.stringify(windows)));
const sentOff = () => api.createAvailabilityOverride.mock.calls.map(([input]) => input);


describe('LS attack', () => {
  it('LS1 midnight passes: once the date takes today, "Pick today or a later date." is gone', async () => {
    const p = await timeOff();
    jest.setSystemTime(new Date('2026-12-24T05:01:00Z'));
    await p.press('Add time off');
    expect(p.has('Pick today or a later date.')).toBe(1);
    await p.press('Date');
    await p.done();
    expect([p.says('Date'), p.has('Pick today or a later date.')]).toEqual(['Thu, Dec 24', 0]);
  });
  it('LS2 a second press of Save with the same wrong end is said again to a screen reader', async () => {
    const p = await hours();
    await p.press(END); await p.turn(clock(h(8))); await p.done();
    await p.press(SAVE); await p.press(SAVE);
    expect(spoken.filter((x) => x === FIX).length).toBe(2);
  });
  it('LS3 a sign-in page in the place of the list of time off does not take the page down', async () => {
    api.listMyAvailabilityOverrides.mockResolvedValue('<html>Sign in</html>' as never);
    const p = await timeOff();
    expect(p.has('Coming up')).toBe(1);
  });
  it('LS4 a day of next year that is off already is not made twice when Add is pressed with the calendar open', async () => {
    api.listMyAvailabilityOverrides.mockImplementation(async (range) => ((range?.to ?? '') >= '2027-12-24' ? [off('2027-12-24')] : []));
    const p = await timeOff();
    await p.press('Date');
    await p.turn(new Date(2027, 11, 24, 12));
    await p.press('Add time off');
    expect(sentOff()).toEqual([]);
  });
  it('LS5 after Add of a far day and a new near date the far day is still in the list or was said', async () => {
    let list: AvailabilityOverride[] = [];
    api.createAvailabilityOverride.mockImplementation(async (input) => { list = [off(input.date)]; return list[0]; });
    api.listMyAvailabilityOverrides.mockImplementation(async (range) => list.filter((o) => o.date.slice(0, 10) <= (range?.to ?? '')));
    const p = await timeOff();
    await p.press('Date'); await p.turn(new Date(2027, 11, 24, 12)); await p.press('Add time off');
    expect([sentOff().length, p.has('Fri, Dec 24, 2027, full day off')]).toEqual([1, 1]);
    await p.press('Date'); await p.turn(new Date(2027, 0, 4, 12)); await p.done();
    expect([p.says('Date'), p.has('Fri, Dec 24, 2027, full day off')]).toEqual(['Mon, Jan 4', 1]);
  });
  it('LS6 Save without a signal, then the coach goes on: what is on the page is kept and sent', async () => {
    api.setAvailability.mockRejectedValueOnce(new Error('Network Error'));
    const p = await hours();
    await p.press(START); await p.turn(clock(h(8))); await p.press(SAVE);
    await p.press('Add window', 3); await p.press('Wednesday, end time'); await p.turn(clock(h(12))); await p.press(SAVE);
    expect(sentHours()[1]).toEqual([{ day_of_week: 1, start_minute: h(8), end_minute: h(17) }, { day_of_week: 3, start_minute: h(9), end_minute: h(12) }]);
    expect(p.has('Saved.')).toBe(1);
  });
  it('LS7 wheels closed and opened again: the end goes along from what stands now, and no turn is lost between two pickers', async () => {
    const p = await hours();
    await p.press(START); await p.turn(clock(h(17))); await p.done();
    await p.press(START); await p.turn(clock(h(9)));
    await p.press(END); await p.turn(clock(h(13)));
    await p.press(START); await p.turn(clock(h(13)));
    expect([p.says(START), p.says(END)]).toEqual(['1:00 PM', '5:00 PM']);
  });
  it('LS8 a part of today that goes over midnight on the clock is refused; the full day then goes without hours', async () => {
    const p = await timeOff();
    await fireEvent(p.view.getByTestId('time-off-full-day'), 'valueChange', false);
    await p.press('From'); await p.turn(clock(h(22))); await p.press('To'); await p.turn(clock(h(2))); await p.press('Add time off');
    expect(sentOff()).toEqual([]);
    await fireEvent(p.view.getByTestId('time-off-full-day'), 'valueChange', true);
    expect(p.has(END_FIRST)).toBe(0);
    await p.press('Add time off');
    expect(sentOff()).toEqual([{ date: '2026-12-23', kind: 'holiday' }]);
  });
  it('LS9 two days off one after the other, the answer names the second and its sessions only', async () => {
    const answers: ((c: CoachCalendar) => void)[] = [];
    api.getCoachCalendar.mockImplementation(() => new Promise((ok) => { answers.push(ok); }));
    const p = await timeOff();
    await p.press('Add time off');
    await p.press('Date'); await p.turn(new Date(2026, 11, 24, 12)); await p.press('Add time off');
    const s = (day: string) => ({ start_at: `${day}T18:00:00Z`, end_at: `${day}T19:00:00Z`, status: 'scheduled' });
    await act(async () => { answers[1]({ sessions: [s('2026-12-24')] } as unknown as CoachCalendar); answers[0]({ sessions: [s('2026-12-23'), s('2026-12-23')] } as unknown as CoachCalendar); });
    await settle();
    expect(p.view.getByTestId('time-off-told').props.children).toBe('Time off added: Thu, Dec 24, full day off. 1\u00A0session still stands that day. Move or cancel it in Calendar.');
  });
  it('LS10 hours that overlap in one day go to the server without a word', async () => {
    api.getAvailability.mockResolvedValue([win(1, h(9), h(12)), win(1, h(13), h(17))]);
    const p = await hours();
    await p.press(START, 1); await p.turn(clock(h(10))); await p.press(SAVE);
    expect([sentHours().length, p.has('Saved.')]).toEqual([1, 1]);
  });
});
