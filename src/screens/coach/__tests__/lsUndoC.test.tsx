/**
 * COACH-HOURS-PICK-M: a coach sets the weekly hours and a day off by tapping. The real pages with their real hooks; only the
 * network and the phone's own picker are stand-ins: jest has no phone, so its part keeps its props and the tests turn it.
 * The numbers run once more on a phone in Los Angeles and in Sydney (coachHoursPick.*.test.tsx).
 */
jest.mock('../CoachAvailabilityEditorScreen', () => jest.requireActual('../EditorLsC'));
jest.mock('../CoachTimeOffScreen', () => jest.requireActual('../TimeOffLsC'));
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
import { PressAnswer } from '../calendar/PressAnswer';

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

describe('Weekly availability', () => {
  it('3: a window is two times and Remove; a tap opens the wheels on that time, another tap or Done closes them, and one is open at a time', async () => {
    const p = await hours();
    expect([p.says(START), p.says(END), p.pickers()]).toEqual(['9:00 AM', '5:00 PM', 0]);
    expect(p.view.queryByLabelText(/minus|plus/)).toBeNull();
    await p.press(START);
    expect(p.picker()).toMatchObject({ mode: 'time', value: clock(h(9)) });
    expect([START, END].map((name) => p.button(name).props.accessibilityState.expanded)).toEqual([true, false]);
    await p.press(END);
    expect([p.pickers(), p.picker()?.value]).toEqual([1, clock(h(17))]);
    await p.press(END);
    expect(p.pickers()).toBe(0);
    await p.press(START);
    await p.done();
    expect(p.pickers()).toBe(0);
  });

  it('2: from 9 AM over 5 PM to 5 AM and back the end comes back; what the rows show is what Save sends', async () => {
    const p = await hours();
    await p.press(START);
    const seen = [];
    for (const minute of [h(12), h(17), h(21), h(5), h(17), h(9), h(9, 5)]) { await p.turn(clock(minute)); seen.push(`${p.says(START)} ${p.says(END)}`); }
    expect(seen).toEqual(['12:00 PM 5:00 PM', '5:00 PM 12:00 AM', '9:00 PM 12:00 AM', '5:00 AM 5:00 PM', '5:00 PM 12:00 AM', '9:00 AM 5:00 PM', '9:05 AM 5:00 PM']);
    await p.press(SAVE);
    expect([p.pickers(), sentHours()]).toEqual([0, [[{ day_of_week: 1, start_minute: h(9, 5), end_minute: h(17) }]]]);
  });

  it('2: midnight is the end of the day as an end and its start as a start', async () => {
    const p = await hours();
    await p.press(END);
    await p.turn(clock(0));
    await p.press(START);
    await p.turn(clock(0));
    expect([p.says(START), p.says(END), p.has(END_FIRST)]).toEqual(['12:00 AM', '12:00 AM', 0]);
    await p.press(SAVE);
    expect(sentHours()).toEqual([[{ day_of_week: 1, start_minute: 0, end_minute: 1440 }]]);
  });

  it('2: an end before its start is called wrong once the wheels are closed; Save sends nothing and says what to do; put right it is sent', async () => {
    const p = await hours();
    await p.press(END);
    await p.turn(clock(h(8)));
    expect(p.has(END_FIRST)).toBe(0);
    await p.done();
    expect([p.has(END_FIRST), p.says(END), spoken]).toEqual([1, '8:00 AM', [END_FIRST]]);
    await p.press(SAVE);
    expect([p.has(END_FIRST), p.has(FIX), sentHours()]).toEqual([1, 1, []]);
    await p.press(START);
    await p.turn(clock(h(7)));
    await p.done();
    expect([p.has(END_FIRST), p.has(FIX)]).toEqual([0, 0]);
    await p.press(SAVE);
    expect(sentHours()).toEqual([[{ day_of_week: 1, start_minute: h(7), end_minute: h(8) }]]);
  });

  it('3: Add window gives a working day, then an hour after the last end; it closes the wheels, and a new row stands last until Save', async () => {
    api.getAvailability.mockResolvedValue([win(1, h(9), h(12)), win(1, h(20), h(22, 30))]);
    const p = await hours();
    await p.press(START);
    await p.press('Add window', 1);
    expect(p.pickers()).toBe(0);
    await p.press('Add window', 0);
    const starts = () => p.view.getAllByRole('button', { name: START }).map((b) => (b.props.accessibilityValue as { text: string }).text);
    expect([starts(), p.says('Sunday, start time'), p.says('Sunday, end time')]).toEqual([['9:00 AM', '8:00 PM', '9:00 AM'], '9:00 AM', '5:00 PM']);
    await p.press(START, 2);
    await p.turn(clock(h(14)));
    expect(starts()).toEqual(['9:00 AM', '8:00 PM', '2:00 PM']);
    await p.press(SAVE);
    expect(sentHours()[0].map((w: AvailabilityWindow) => [w.day_of_week, w.start_minute])).toEqual([[1, h(9)], [1, h(20)], [1, h(14)], [0, h(9)]]);
    expect([starts(), p.has('Saved.')]).toEqual([['9:00 AM', '2:00 PM', '8:00 PM'], 1]);
  });

  it('3: Remove takes its own row away and closes the wheels of any other', async () => {
    api.getAvailability.mockResolvedValue([win(1, h(9), h(12)), win(1, h(13), h(17))]);
    const p = await hours();
    await p.press(START, 1);
    await p.press('Remove window', 0);
    expect([p.pickers(), p.says(START), p.view.getAllByRole('button', { name: START }).length]).toEqual([0, '1:00 PM', 1]);
    await p.press('Remove window');
    expect(p.has('No windows.')).toBe(7);
    await p.press(SAVE);
    expect(sentHours()).toEqual([[]]);
  });

  it('3: "Saved." stands over the button, is read once, and goes with the first change after it', async () => {
    const p = await hours();
    for (const change of [() => p.press('Add window', 2), async () => { await p.press(START); await p.turn(clock(h(10))); }, () => p.press('Remove window')]) {
      spoken.length = 0;
      await p.press(SAVE);
      expect([p.has('Saved.'), spoken]).toEqual([1, ['Saved.']]);
      const drawn = JSON.stringify(p.view.toJSON());
      expect(drawn.indexOf('"Saved."')).toBeLessThan(drawn.indexOf('"Save availability"'));
      await change();
      expect(p.has('Saved.')).toBe(0);
    }
    // Opening and closing the wheels changes nothing.
    await p.press(SAVE);
    await p.press('Tuesday, start time');
    await p.done();
    expect(p.has('Saved.')).toBe(1);
  });

  it('3: while Save runs the times, Add window and Remove take no tap; its answer takes the place of the rows', async () => {
    let answer: (rows: AvailabilityWindow[]) => void = () => undefined;
    api.setAvailability.mockImplementation(() => new Promise((ok) => { answer = ok; }));
    const p = await hours();
    await p.press(END);
    const save = p.button(SAVE);
    await act(async () => { await fireEvent.press(save); await fireEvent.press(save); }); // two taps before the page is drawn again
    for (let i = 0; i < 10; i++) await fireEvent.press(p.view.getByRole('button', { name: /^Sav/ }));
    await settle();
    expect(api.setAvailability).toHaveBeenCalledTimes(1);
    for (const name of [START, 'Remove window', 'Add window']) { await p.press(name); expect(p.button(name).props.accessibilityState).toMatchObject({ disabled: true }); }
    expect([p.pickers(), p.has('No windows.'), p.has('Saved.')]).toEqual([0, 6, 0]);
    await act(async () => answer([win(1, h(9), h(17)), win(3, h(9), h(10))]));
    await settle();
    expect([p.has('Saved.'), p.says('Wednesday, end time')]).toEqual([1, '10:00 AM']);
  });

  it('3: Save is refused, the hours are changed, and saved: each answer stands alone', async () => {
    api.setAvailability.mockRejectedValueOnce(refused);
    const p = await hours();
    await p.press(START);
    await p.turn(clock(h(8)));
    await p.press(SAVE);
    expect([p.view.queryAllByText(/save weekly availability/).length, p.has('Saved.'), p.says(START)]).toEqual([1, 0, '8:00 AM']);
    await p.press(START);
    await p.turn(clock(h(7)));
    await p.press(SAVE);
    expect([p.view.queryAllByText(/save weekly availability/).length, p.has('Saved.'), sentHours()[1][0].start_minute]).toEqual([0, 1, h(7)]);
  });

  it('3: an equal answer of the server leaves open wheels; another one closes them; none takes away what the coach changed', async () => {
    const p = await hours();
    const read = async (rows: AvailabilityWindow[]) => { api.getAvailability.mockResolvedValue(rows); await act(async () => { await p.qc.invalidateQueries({ queryKey: ['scheduling', 'availability'] }); }); await settle(); };
    await p.press(START);
    await read([{ ...win(1, h(9), h(17)), id: 'other' }]);
    expect(p.pickers()).toBe(1);
    await read([win(1, h(8), h(16))]);
    expect([p.pickers(), p.says(START)]).toEqual([0, '8:00 AM']);
    await p.press(START);
    await p.turn(clock(h(6)));
    await read([win(1, h(12), h(13))]);
    expect([p.pickers(), p.says(START)]).toEqual([1, '6:00 AM']);
    api.getAvailability.mockRejectedValue(refused);
    await act(async () => { await p.qc.invalidateQueries({ queryKey: ['scheduling', 'availability'] }); });
    await settle();
    expect(p.says(START)).toBe('6:00 AM');
  });

  it('7: 9:07 keeps its minutes and its appointment type until its own wheels are turned, and twenty windows go as they are', async () => {
    api.getAvailability.mockResolvedValue([win(1, 547, h(12), 'st-1'), ...Array.from({ length: 19 }, (_x, i) => win(2, i * 60, i * 60 + 30))]);
    const p = await hours();
    expect(p.says(START)).toBe('9:07 AM');
    await p.press(END);
    await p.turn(clock(h(12, 5)));
    await p.press(START);
    await p.done();
    await p.press(SAVE);
    expect(sentHours()[0][0]).toEqual({ day_of_week: 1, start_minute: 547, end_minute: h(12, 5), session_type_id: 'st-1' });
    expect(sentHours()[0]).toHaveLength(20);
  });
});

describe('B1: an answer is looked at once, as it comes', () => {
  /** What a phone tells the box of the answer: also when only its place is another one. */
  const told = (p: Awaited<ReturnType<typeof open>>, words: RegExp, y: number, height: number) =>
    fireEvent(p.view.getByText(words).parent!, 'layout', { nativeEvent: { layout: { x: 0, y, width: 300, height } } });
  const looks = () => jest.mocked(bringInSight).mock.calls.length;

  it('B1: wheels opened, turned and closed and a window added above a refusal move nothing; the next refusal in the same words does', async () => {
    api.setAvailability.mockRejectedValue(refused);
    const p = await hours();
    await p.press(SAVE);
    const REFUSAL = /save weekly availability/;
    await told(p, REFUSAL, 900, 88);
    expect(looks()).toBe(1);
    await p.press(START);
    await told(p, REFUSAL, 1160, 88);
    await p.turn(clock(h(8)));
    await p.done();
    await told(p, REFUSAL, 900, 88);
    await p.press('Add window');
    await told(p, REFUSAL, 956, 88);
    expect(looks()).toBe(1);
    await p.press(SAVE);
    await told(p, REFUSAL, 956, 88);
    expect(looks()).toBe(2);
  });

  it('B1: Save pressed again with the same wrong time: the same words are a new answer, in sight and read', async () => {
    api.getAvailability.mockResolvedValue([win(1, h(9), h(8))]);
    const p = await hours();
    for (const n of [1, 2]) {
      await p.press(SAVE);
      await told(p, /^Fix the times/, 900, 22);
      expect([looks(), spoken.filter((words) => words === FIX).length]).toEqual([n, n]);
    }
  });

  it('B1: Add pressed again with the same wrong end: a new answer too; the same words grown by a larger text size are none', async () => {
    const p = await timeOff();
    await fireEvent(p.view.getByTestId('time-off-full-day'), 'valueChange', false);
    await p.press('To');
    await p.turn(clock(h(8)));
    for (const n of [1, 2]) {
      spoken.length = 0;
      await p.press('Add time off');
      await told(p, /^The end time/, 0, 22);
      expect([looks(), spoken]).toEqual([n, [END_FIRST]]);
      await told(p, /^The end time/, 0, 29);
      expect(looks()).toBe(n);
    }
  });

  const three = { sessions: Array(3).fill({ status: 'scheduled', start_at: '2026-12-23T18:00:00Z', end_at: '2026-12-23T19:00:00Z' }) } as unknown as CoachCalendar;
  it.each([[false, 2], [true, 1]])('B1: the answer grows a moment later, the calendar open: %s', async (isOpen, times) => {
    let answer: (c: CoachCalendar) => void = () => undefined;
    api.getCoachCalendar.mockImplementation(() => new Promise((ok) => { answer = ok; }));
    const p = await timeOff();
    await p.press('Add time off');
    await told(p, /^Time off added/, 0, 22);
    if (isOpen) await p.press('Date');
    await act(async () => answer(three));
    await settle();
    await told(p, /3.sessions still stand/, 0, 66);
    expect(looks()).toBe(times);
    if (isOpen) await p.done();
    await told(p, /3.sessions still stand/, 10, 66);
    expect(looks()).toBe(times);
  });

  it('B1: the first answer itself comes while the calendar is open: it stays where it is', async () => {
    let done: (row: AvailabilityOverride) => void = () => undefined;
    api.createAvailabilityOverride.mockImplementation(() => new Promise((ok) => { done = ok; }));
    const p = await timeOff();
    await p.press('Add time off');
    await p.press('Date');
    await act(async () => done(off('2026-12-23')));
    await settle();
    await told(p, /^Time off added/, 0, 22);
    await p.done();
    await told(p, /^Time off added/, 5, 22);
    expect([p.view.getByTestId('time-off-told') !== null, looks()]).toEqual([true, 0]);
  });

  it('B1: new words that need no more room stand in sight already, and do not call the page later', async () => {
    const box = (text: string) => <PressAnswer text={text} />;
    const view = await render(box('One session.'));
    const at = (y: number) => fireEvent(view.getByText(/session/).parent!, 'layout', { nativeEvent: { layout: { x: 0, y, width: 300, height: 22 } } });
    await at(0);
    await view.rerender(box('Two sessions.'));
    await at(260);
    expect(looks()).toBe(1);
  });
});

describe('5: the zone, on both pages', () => {
  it.each([['Weekly availability', hours, SAVE], ['Time off', timeOff, 'Add time off']] as const)('5: %s', async (title, page, go) => {
    const line = (p: Awaited<ReturnType<typeof open>>) => p.view.getByRole('header', { name: title }).parent!.children.slice(1).map((c) => (c as { children: unknown[] }).children.join(''));
    let p = await page();
    expect(line(p)).toEqual(['In your time, Eastern (New York)']);
    await cleanup();
    mockPhoneZone = 'Australia/Sydney';
    p = await page();
    expect(line(p)).toEqual(['Coach calendar time zone: Eastern (New York).']);
    await cleanup();
    for (const answer of [() => new Promise<never>(() => undefined), () => Promise.reject(refused)]) {
      api.getOpenSlots.mockImplementation(answer);
      p = await page();
      expect([line(p), p.button(go).props.accessibilityState.disabled]).toEqual([[' '], true]);
      expect(p.view.queryByText(/[Ll]oading the coach calendar|profile time zone/)).toBeNull();
      await cleanup();
    }
  });
});

describe('Time off', () => {
  const added = (words: string) => `Time off added: ${words}.`;
  const session = (start: string, end: string, status: CoachingSession['status'] = 'scheduled') => ({ start_at: start, end_at: end, status }) as CoachingSession;

  it('4: the date opens the calendar from today on; the picked day is sent, said, and the calendar was asked once', async () => {
    const p = await timeOff();
    expect(p.says('Date')).toBe('Wed, Dec 23');
    await p.press('Date');
    expect(p.picker()).toMatchObject({ mode: 'day', value: new Date(2026, 11, 23, 12), minDay: new Date(2026, 11, 23, 12) });
    await p.turn(new Date(2026, 11, 25, 23, 59));
    await p.press('Add time off');
    expect([p.pickers(), sentOff()]).toEqual([0, [{ date: '2026-12-25', kind: 'holiday' }]]);
    expect(p.view.getByTestId('time-off-told').props.children).toBe(added('Fri, Dec 25, full day off'));
    expect([api.getCoachCalendar.mock.calls.length, spoken]).toEqual([1, [added('Fri, Dec 25, full day off')]]);
  });

  it('4: a part of a day: From and To follow the same rules, a wrong end is not sent, and midnight goes as 24:00', async () => {
    const p = await timeOff();
    await fireEvent(p.view.getByTestId('time-off-full-day'), 'valueChange', false);
    expect([p.says('From'), p.says('To')]).toEqual(['9:00 AM', '12:00 PM']);
    await p.press('To');
    await p.turn(clock(h(8)));
    expect(p.has(END_FIRST)).toBe(0);
    await p.done();
    expect(p.has(END_FIRST)).toBe(1);
    await p.press('Add time off');
    expect([p.has(END_FIRST), p.view.getByTestId('time-off-error').props.children, sentOff()]).toEqual([1, END_FIRST, []]);
    await p.press('To');
    await p.turn(clock(h(11)));
    await p.press('From');
    await p.turn(clock(h(13)));
    expect([p.pickers(), p.says('From'), p.says('To')]).toEqual([1, '1:00 PM', '3:00 PM']);
    await fireEvent.changeText(p.view.getByLabelText('Note'), ' Dentist ');
    await p.press('Add time off');
    await p.press('To');
    await p.turn(clock(0));
    await p.press('Add time off');
    expect(sentOff()).toEqual([
      { date: '2026-12-23', kind: 'block', start_time: '13:00', end_time: '15:00', note: 'Dentist' }, { date: '2026-12-23', kind: 'block', start_time: '13:00', end_time: '24:00' }]);
    expect(p.has(added('Wed, Dec 23, off 1:00 PM to 12:00 AM'))).toBe(1);
  });

  it.each([
    ['none', 0, ''], ['one', 1, ' 1\u00A0session still stands that day. Move or cancel it in Calendar.'], ['three', 3, ' 3\u00A0sessions still stand that day. Move or cancel them in Calendar.'],
  ])('4: sessions that stand on the day off: %s; each word is read once', async (_name, n, more) => {
    const all = [session('2026-12-24T14:00:00Z', '2026-12-24T15:00:00Z'), session('2026-12-24T04:30:00Z', '2026-12-24T05:30:00Z', 'requested'), session('2026-12-25T04:00:00Z', '2026-12-25T06:00:00Z', 'pending_provider')];
    api.getCoachCalendar.mockResolvedValue({ sessions: [...all.slice(0, n), session('2026-12-25T14:00:00Z', '2026-12-25T15:00:00Z'), session('2026-12-24T14:00:00Z', '2026-12-24T15:00:00Z', 'completed')] } as unknown as CoachCalendar);
    const p = await timeOff();
    await p.press('Date');
    await p.turn(new Date(2026, 11, 24, 12));
    await p.press('Add time off');
    expect(p.view.getByTestId('time-off-told').props.children).toBe(added('Thu, Dec 24, full day off') + more);
    expect(spoken.join(' ')).toBe(added('Thu, Dec 24, full day off') + more);
  });

  it('4: a part of a day names the sessions in that time; a failed read adds nothing; a late one never comes over a changed form', async () => {
    api.getCoachCalendar.mockResolvedValue({ sessions: [session('2026-12-23T15:30:00Z', '2026-12-23T16:30:00Z'), session('2026-12-23T20:00:00Z', '2026-12-23T21:00:00Z')] } as unknown as CoachCalendar);
    const p = await timeOff();
    await fireEvent(p.view.getByTestId('time-off-full-day'), 'valueChange', false);
    await p.press('Add time off');
    const told = added('Wed, Dec 23, off 9:00 AM to 12:00 PM');
    expect(p.view.getByTestId('time-off-told').props.children).toBe(`${told} 1\u00A0session still stands in that time. Move or cancel it in Calendar.`);
    api.getCoachCalendar.mockRejectedValue(refused);
    await p.press('Add time off');
    expect(p.has(told)).toBe(1);
    let answer: (c: CoachCalendar) => void = () => undefined;
    api.getCoachCalendar.mockImplementation(() => new Promise((ok) => { answer = ok; }));
    await p.press('Add time off');
    await fireEvent.changeText(p.view.getByLabelText('Note'), 'x');
    await act(async () => answer({ sessions: [session('2026-12-23T15:30:00Z', '2026-12-23T16:30:00Z')] } as unknown as CoachCalendar));
    await settle();
    expect(p.view.queryByTestId('time-off-told')).toBeNull();
  });

  it('4: the sessions are read a moment later: a screen reader hears only what is new', async () => {
    let answer: (c: CoachCalendar) => void = () => undefined;
    api.getCoachCalendar.mockImplementation(() => new Promise((ok) => { answer = ok; }));
    const p = await timeOff();
    await p.press('Add time off');
    await act(async () => answer({ sessions: [session('2026-12-23T18:00:00Z', '2026-12-23T19:00:00Z')] } as unknown as CoachCalendar));
    await settle();
    expect(spoken).toEqual([added('Wed, Dec 23, full day off'), '1\u00A0session still stands that day. Move or cancel it in Calendar.']);
  });

  it('4: the answer goes at each change of the form and at a Remove', async () => {
    api.listMyAvailabilityOverrides.mockResolvedValue([off('2027-01-01', 780, 900)]);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, b) => b?.find((x) => x.style === 'destructive')?.onPress?.());
    const p = await timeOff();
    let day = 24;
    for (const change of [
      () => fireEvent.changeText(p.view.getByLabelText('Note'), 'a'), () => fireEvent(p.view.getByTestId('time-off-full-day'), 'valueChange', true),
      async () => { await p.press('Date'); await p.turn(new Date(2026, 11, 30, 12)); await p.done(); }, () => p.press('Remove Fri, Jan 1, off 1:00 PM to 3:00 PM'),
    ]) {
      await p.press('Date');
      await p.turn(new Date(2026, 11, day++, 12));
      expect(p.view.queryByTestId('time-off-told')).toBeNull();
      await p.press('Add time off');
      expect(p.view.getByTestId('time-off-told')).toBeTruthy();
      await change();
      expect(p.view.queryByTestId('time-off-told')).toBeNull();
    }
    expect(alert).toHaveBeenCalledWith('Remove this time off?', 'Fri, Jan 1, off 1:00 PM to 3:00 PM', expect.anything());
    expect(api.deleteAvailabilityOverride).toHaveBeenCalledWith('o-2027-01-01');
  });

  it('4: the same full day is not made twice, not by ten taps, nor before the list has it, nor from the list; removed it can be made again', async () => {
    const p = await timeOff();
    let list: AvailabilityOverride[] = [];
    api.createAvailabilityOverride.mockImplementation(async (input) => { list = [off(input.date)]; return list[0]; });
    api.listMyAvailabilityOverrides.mockImplementation(() => new Promise(() => undefined)); // the list waits
    const add = p.view.getByTestId('time-off-add');
    await act(async () => { await fireEvent.press(add); await fireEvent.press(add); });
    for (let i = 0; i < 10; i++) await fireEvent.press(p.view.getByTestId('time-off-add'));
    await settle();
    await p.press('Add time off');
    expect([sentOff().length, p.has('Wed, Dec 23 is off already.')]).toEqual([1, 1]);
    api.listMyAvailabilityOverrides.mockImplementation(async () => list);
    await act(async () => { await p.qc.cancelQueries(); await p.qc.invalidateQueries({ queryKey: ['scheduling', 'overrides'] }); });
    await settle();
    await p.press('Add time off');
    expect(sentOff().length).toBe(1);
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, b) => b?.find((x) => x.style === 'destructive')?.onPress?.());
    api.listMyAvailabilityOverrides.mockImplementation(() => new Promise(() => undefined)); // it still shows the removed day
    await p.press('Remove Wed, Dec 23, full day off');
    await p.press('Add time off');
    expect(sentOff().length).toBe(2);
  });

  it('4: midnight passes while the page stands open: the day of yesterday is refused, and the date takes today when it is opened', async () => {
    const p = await timeOff();
    jest.setSystemTime(new Date('2026-12-24T05:01:00Z'));
    await p.press('Add time off');
    expect([p.has('Pick today or a later date.'), sentOff()]).toEqual([1, []]);
    await p.press('Date');
    expect([p.says('Date'), p.picker()?.minDay, p.has('Pick today or a later date.')]).toEqual(['Thu, Dec 24', new Date(2026, 11, 24, 12), 0]);
    await p.press('Add time off');
    expect(sentOff()).toEqual([{ date: '2026-12-24', kind: 'holiday' }]);
  });

  it.each([['Pacific/Kiritimati', 'Thu, Dec 24', '2026-12-24'], ['Pacific/Pago_Pago', 'Wed, Dec 23', '2026-12-23']])('4: a coach in %s: today is the day there', async (zone, word, date) => {
    zoneIs(zone);
    const p = await timeOff();
    expect(p.says('Date')).toBe(word);
    await p.press('Add time off');
    expect(sentOff()[0].date).toBe(date);
  });

  it('4: a day next year has its year, and the list is asked for it only once the calendar is closed', async () => {
    const p = await timeOff();
    const asked = () => api.listMyAvailabilityOverrides.mock.calls.map(([range]) => range?.to);
    await p.press('Date');
    for (const day of [1, 2, 3]) await p.turn(new Date(2027, 10, day, 12));
    await settle();
    expect([p.says('Date'), asked()]).toEqual(['Wed, Nov 3, 2027', ['2027-06-21']]);
    await p.done();
    await settle();
    expect(asked()).toEqual(['2027-06-21', '2027-11-03']);
    await p.press('Add time off');
    expect(p.has(added('Wed, Nov 3, 2027, full day off'))).toBe(1);
  });

  it('4: one picker at a time; Full day and a touch on the note close it, and Add sends the keyboard away', async () => {
    const p = await timeOff();
    await fireEvent(p.view.getByTestId('time-off-full-day'), 'valueChange', false);
    await p.press('Date');
    await p.press('From');
    expect([p.pickers(), p.picker()?.mode]).toEqual([1, 'time']);
    await fireEvent(p.view.getByTestId('time-off-full-day'), 'valueChange', true);
    expect(p.pickers()).toBe(0);
    await fireEvent(p.view.getByTestId('time-off-full-day'), 'valueChange', false);
    expect(p.pickers()).toBe(0);
    await p.press('Date');
    await fireEvent(p.view.getByLabelText('Note'), 'focus');
    expect(p.pickers()).toBe(0);
    const keyboard = jest.spyOn(Keyboard, 'dismiss');
    await p.press('Add time off');
    expect(keyboard).toHaveBeenCalled();
  });

  it('4: a refusal stands in the same place, and the page is moved until the answer is in sight', async () => {
    api.createAvailabilityOverride.mockRejectedValue(refused);
    const p = await timeOff();
    await p.press('Add time off');
    const error = p.view.getByTestId('time-off-error');
    expect(error.props.children).toMatch(/save time off/);
    await fireEvent(error.parent!, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 44 } } });
    expect(bringInSight).toHaveBeenCalledTimes(1);
  });

  it.each([['2027-03-14', new Date(2027, 2, 14, 12)], ['2027-11-07', new Date(2027, 10, 7, 12)]])('2: %s, when the clocks change in New York, from 2:30 to 3:30 in the morning', async (date, day) => {
    const p = await timeOff();
    await p.press('Date');
    await p.turn(day);
    await fireEvent(p.view.getByTestId('time-off-full-day'), 'valueChange', false);
    await p.press('From');
    await p.turn(clock(h(2, 30)));
    await p.press('To');
    await p.turn(clock(h(3, 30)));
    await p.press('Add time off');
    expect(sentOff()).toEqual([{ date, kind: 'block', start_time: '02:30', end_time: '03:30' }]);
  });
});
