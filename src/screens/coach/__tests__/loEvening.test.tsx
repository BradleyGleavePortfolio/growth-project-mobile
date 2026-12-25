import React from 'react';
import { writeSync } from 'fs';
import { AccessibilityInfo, Dimensions } from 'react-native';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import type { AvailabilityOverride, AvailabilityWindow, CoachCalendar, CoachingSession } from '../../../api/schedulingApi';

let mockPhone = 'America/New_York';
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: { display: string; style?: object }) => {
  const size = props.display === 'inline' ? { width: 295, height: 380 } : { width: 290, height: 216 };
  return require('react').createElement(require('react-native').View, { ...props, style: [props.style, size] });
} }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(async () => undefined), softImpact: jest.fn(async () => undefined) } }));
jest.mock('../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../api/schedulingApi'),
  resolveClientTimezone: () => mockPhone,
  schedulingApi: {
    getAvailability: jest.fn(), setAvailability: jest.fn(), getOpenSlots: jest.fn(), listMyAvailabilityOverrides: jest.fn(),
    createAvailabilityOverride: jest.fn(), deleteAvailabilityOverride: jest.fn(), getCoachCalendar: jest.fn(),
  },
}));

import { schedulingApi } from '../../../api/schedulingApi';
import CoachAvailabilityEditorScreen from '../CoachAvailabilityEditorScreen';
import CoachTimeOffScreen from '../CoachTimeOffScreen';
import { stillStanding } from '../calendar/pickHours';

jest.setTimeout(300_000);
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const refused = { response: { status: 500, data: {} } };
let hoursKept: AvailabilityWindow[] = [];
let offKept: AvailabilityOverride[] = [];
beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-23T23:30:00Z'), advanceTimers: true });
  mockPhone = 'America/New_York';
  hoursKept = []; offKept = [];
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  api.getOpenSlots.mockResolvedValue({ coach_id: 'coach-1', timezone: 'America/New_York', generated_at: '', slots: [] });
  api.getAvailability.mockImplementation(async () => hoursKept);
  api.setAvailability.mockClear();
  api.setAvailability.mockImplementation(async (_id, { windows }) => {
    hoursKept = windows.map((w, i) => ({ id: `k${i}`, coach_id: 'coach-1', session_type_id: null, ...w }) as AvailabilityWindow).sort((a, b) => a.day_of_week - b.day_of_week || a.start_minute - b.start_minute);
    return hoursKept;
  });
  api.listMyAvailabilityOverrides.mockImplementation(async () => [...offKept]);
  api.createAvailabilityOverride.mockClear();
  api.createAvailabilityOverride.mockImplementation(async (input) => {
    const m = (t?: string) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : null);
    const row = { id: `o${offKept.length}`, coach_id: 'coach-1', date: `${input.date}T00:00:00.000Z`, kind: input.kind, start_minute: m(input.start_time), end_minute: m(input.end_time), note: input.note ?? null } as AvailabilityOverride;
    offKept.push(row);
    return row;
  });
  api.getCoachCalendar.mockResolvedValue({ sessions: [] } as unknown as CoachCalendar);
});
afterEach(async () => { await cleanup(); jest.restoreAllMocks(); jest.useRealTimers(); });
const settle = () => act(async () => { await jest.advanceTimersByTimeAsync(600); });
const clock = (h: number, m = 0) => new Date(2000, 0, 1, h, m);
async function open(page: React.ReactElement, width = 375, fontScale = 1) {
  const size = { width, height: 667, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  const view = await render(<QueryClientProvider client={qc}>{page}</QueryClientProvider>);
  await settle();
  let taps = 0;
  return {
    view, qc, taps: () => taps,
    press: async (name: string, n = 0) => { taps++; await fireEvent.press(view.getAllByRole('button', { name })[n]); await settle(); },
    turn: (id: string, to: Date) => act(async () => { view.getByTestId(id).props.onValueChange({}, to); }),
    done: async (id: string) => { taps++; await fireEvent.press(view.getByTestId(`${id}-done`)); await settle(); },
    laid: () => onPhone([view.toJSON() as unknown as Part], size),
  };
}
const hours = <CoachAvailabilityEditorScreen route={{ key: 'a', name: 'CoachAvailabilityEditor', params: { coachId: 'coach-1' } }} />;
const words = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(words).join(''));

it('EVENING: Monday to Friday, two parts on Tuesday, Christmas off: the page shows what the server holds and says it is saved', async () => {
  const p = await open(hours);
  for (const day of [1, 2, 3, 4, 5]) await p.press('Add window', day);
  await p.press('Tuesday, end time');
  await p.turn('hours-wheels', clock(12));
  await p.done('hours-wheels');
  await p.press('Add window', 2);
  await p.press('Tuesday, end time', 1);
  await p.turn('hours-wheels', clock(17));
  await p.done('hours-wheels');
  await p.press('Save availability');
  const sent = JSON.parse(JSON.stringify(api.setAvailability.mock.calls.map(([id, body]) => [id, body])));
  expect(sent).toHaveLength(1);
  expect(sent[0][0]).toBe('coach-1');
  const nine = (day_of_week: number) => ({ day_of_week, start_minute: 540, end_minute: 1020 });
  expect(sent[0][1].windows).toEqual([nine(1), { day_of_week: 2, start_minute: 540, end_minute: 720 }, nine(3), nine(4), nine(5), { day_of_week: 2, start_minute: 780, end_minute: 1020 }]);
  const shown = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((day) => ['start', 'end'].map((f) => p.view.queryAllByRole('button', { name: `${day}, ${f} time` }).map((b) => (b.props.accessibilityValue as { text: string }).text)));
  const nineFive = [['9:00 AM'], ['5:00 PM']];
  expect(shown).toEqual([[[], []], nineFive, [['9:00 AM', '1:00 PM'], ['12:00 PM', '5:00 PM']], nineFive, nineFive, nineFive, [[], []]]);
  expect(p.view.queryAllByText('Saved.')).toHaveLength(1);
  writeSync(1, `LO-MEASURE taps for the week ${p.taps()}\n`);
  await cleanup();
  const off = await open(<CoachTimeOffScreen />);
  await off.press('Date');
  await off.turn('time-off-picker', new Date(2026, 11, 25, 12));
  await off.done('time-off-picker');
  await off.press('Add time off');
  expect(api.createAvailabilityOverride.mock.calls.map(([x]) => x)).toEqual([{ date: '2026-12-25', kind: 'holiday' }]);
  expect(off.view.queryAllByText('Time off added: Fri, Dec 25, full day off.')).toHaveLength(1);
  expect(off.view.queryAllByText('Fri, Dec 25, full day off')).toHaveLength(1);
  writeSync(1, `LO-MEASURE taps for Christmas ${off.taps()}\n`);
});

it('NIGHT: a session from 11 PM to 1 AM counts for a part of either day; the hour that comes twice on Nov 7', () => {
  const s = (start_at: string, end_at: string) => ({ start_at, end_at, status: 'scheduled' }) as CoachingSession;
  const night = [s('2026-12-25T04:00:00Z', '2026-12-25T06:00:00Z')];
  const count = (list: CoachingSession[], date: string, a: number | null, b: number | null) => stillStanding(list, { date, kind: a === null ? 'holiday' : 'block', start_minute: a, end_minute: b }, 'America/New_York', new Date('2026-12-01T00:00:00Z'));
  expect([count(night, '2026-12-25', 0, 60), count(night, '2026-12-25', 60, 120), count(night, '2026-12-24', 1380, 1440), count(night, '2026-12-24', 1320, 1380)]).toEqual([1, 0, 1, 0]);
  // 1:15 AM comes twice; both are inside 1 to 2 AM
  expect(count([s('2027-11-07T05:15:00Z', '2027-11-07T05:45:00Z'), s('2027-11-07T06:15:00Z', '2027-11-07T06:45:00Z')], '2027-11-07', 60, 120)).toBe(2);
});

it('UNREAD LIST: the list did not load; Christmas stands already: what a second Add does', async () => {
  offKept = [{ id: 'old', coach_id: 'coach-1', date: '2026-12-23T00:00:00.000Z', kind: 'holiday', start_minute: null, end_minute: null, note: null } as AvailabilityOverride];
  api.listMyAvailabilityOverrides.mockRejectedValue(refused);
  const p = await open(<CoachTimeOffScreen />);
  await p.press('Add time off');
  writeSync(1, `LO-MEASURE unread list, sent again: ${api.createAvailabilityOverride.mock.calls.length}\n`);
});

it('PART TWICE: the same part of a day pressed twice', async () => {
  const p = await open(<CoachTimeOffScreen />);
  await fireEvent(p.view.getByTestId('time-off-full-day'), 'valueChange', false);
  await p.press('Add time off');
  await p.press('Add time off');
  writeSync(1, `LO-MEASURE the same part of a day, sent: ${api.createAvailabilityOverride.mock.calls.length}; rows: ${p.view.queryAllByText('Wed, Dec 23, off 9:00 AM to 12:00 PM').length}\n`);
});

it.each([[375, 1], [390, 1], [375, 1.3], [320, 1]])('ZONE LINE: height at %i, text %d, before and after it is read', async (width, scale) => {
  const top = (all: Placed[]) => { const line = all.filter((x) => x.part.type === 'Text')[1]; return `${Math.round(line.height)} "${words(line.part)}"`; };
  for (const [name, phone] of [['same', 'America/New_York'], ['other', 'Australia/Sydney']]) {
    mockPhone = phone;
    let tell: (x: unknown) => void = () => undefined;
    api.getOpenSlots.mockImplementationOnce(() => new Promise((ok) => { tell = ok as typeof tell; }));
    const p = await open(hours, width, scale);
    const a = top(p.laid());
    await act(async () => tell({ coach_id: 'coach-1', timezone: 'America/New_York', generated_at: '', slots: [] }));
    await settle();
    writeSync(1, `LO-MEASURE zone line ${width} x ${scale}, ${name} zone: ${a} -> ${top(p.laid())}\n`);
    await cleanup();
  }
});

it.each([[375, 1], [390, 1], [320, 1], [375, 1.3], [320, 2]])('ROW: the widest hours at %i, text %d', async (width, scale) => {
  for (const [a, b] of [[655, 750], [770, 775], [600, 1320], [610, 1440]]) {
    hoursKept = [{ id: 'w', coach_id: 'coach-1', day_of_week: 1, start_minute: a, end_minute: b, session_type_id: null } as AvailabilityWindow];
    const p = await open(hours, width, scale);
    const at = (name: string) => p.laid().find((x) => x.part.props.accessibilityLabel === name)!;
    const [s, e, r] = [at('Monday, start time'), at('Monday, end time'), at('Remove window')];
    writeSync(1, `LO-MEASURE row ${width} x ${scale} ${a}-${b}: one line ${s.y === e.y && Math.abs(r.y + r.height / 2 - s.y - s.height / 2) < 1}; heights ${[s, e, r].map((x) => Math.round(x.height)).join('/')}; end of Remove ${Math.round(r.x + r.width)} of ${width - 24 - 16}\n`);
    expect([s, e, r].every((x) => x.height >= 44 && x.width >= 44 && x.x + x.width <= width - 40 + 0.5)).toBe(true);
    await cleanup();
  }
});
