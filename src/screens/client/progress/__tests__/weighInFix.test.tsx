/**
 * WEIGH-IN-FIX-M: a client changes a weigh-in or takes it away, with Undo. The real page, sheet, API client, phone queue and
 * store; only the server is a model (it knows a key, as the real one does), and the chart is what it is handed. The number in
 * a name is the point of the order it holds.
 */
import React from 'react';
import { AccessibilityInfo, Alert, AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';

const mockPage: { leave: () => void; back: () => void } = { leave: () => undefined, back: () => undefined };
let mockMember = 'u1';
let mockUnit = 'lb';
const mockChart = jest.fn();
jest.mock('../../../../config/featureFlags', () => ({ __esModule: true, featureFlags: { clientProgressV2: true, clientTimelineV2: true, offlineFoodInDay: true } }));
jest.mock('../../../../lib/userCache', () => ({ ...jest.requireActual('../../../../lib/userCache'), readUserCacheSync: () => ({ id: mockMember }) }));
jest.mock('../../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: async () => [] } }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', coach_id: 'c1', profile: { weight_unit: mockUnit } }) }));
jest.mock('../../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'c1', name: 'Kim Vance', timezone: null }] }) }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
  useFocusEffect: (enter: () => void | (() => void)) => require('react').useEffect(() => {
    let end = enter();
    mockPage.leave = () => { end?.(); end = undefined; };
    mockPage.back = () => { end = enter(); };
    return () => end?.();
  }, [enter]),
}));
jest.mock('../../wearables/components/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('../../../../components/progress/WeightTrendChartDark', () => (props: object) => { mockChart(props); return null; });
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: object) => require('react').createElement(require('react-native').View, props) }));

import api from '../../../../services/api';
import { enqueueWaterWeight, readWaterWeight } from '../../../../services/foodLogQueue';
import { notifyPendingFoodLogs, syncFoodLogQueue } from '../../../../services/foodLogSync';
import { holdSessionFence, sessionGeneration } from '../../../../services/sessionFence';
import { useClientStore } from '../../../../store/clientStore';
import ProgressV2 from '../ProgressV2';

// ── The server ──
type Row = { id: string; date: string; weight_lbs: number; notes?: string | null; client_uuid?: string };
let rows: Row[] = [];
let sent: { is: string; body: unknown }[] = [];
let down: 'no' | 'signal' | 'answer' | 400 | 500 = 'no'; // answer: the server does it, and the phone never hears
let gate: Promise<void> | null = null;
let refusal: string | string[] = ''; // of a 400: one sentence, or the list of the field check
const server = async (config: InternalAxiosRequestConfig) => {
  const [method, url] = [String(config.method).toUpperCase(), String(config.url)];
  const answer = (status: number, data: unknown = '') => {
    const response = { status, data, statusText: '', headers: {}, config };
    if (status >= 400) throw new AxiosError(`HTTP ${status}`, 'ERR', config, {}, response);
    return response;
  };
  const lost = () => new AxiosError('Network Error', 'ERR_NETWORK', config, {});
  // ONE-WEIGHT-M: the page asks for the readings of a device too; this client has none.
  if (url.startsWith('/v1/wearables/samples')) return answer(200, { version: 1, user_id: 'u1', bucket: 'HEALTH_FITNESS', window: { from: '', to: '' }, series: [], freshness: { providers: [] } });
  if (!url.startsWith('/weight')) return answer(200, []);
  const body = config.data ? JSON.parse(config.data) : undefined;
  if (method !== 'GET') { sent.push({ is: `${method} ${url}`, body }); await gate; }
  if (down === 'signal') throw lost();
  if (typeof down === 'number' && method !== 'GET') return answer(down, { message: refusal, error: 'Bad Request' });
  const at = rows.findIndex((r) => url === `/weight/${r.id}`);
  if (method === 'GET') return answer(200, { logs: rows.map((r) => ({ ...r, date: `${r.date}T00:00:00.000Z` })) });
  if (method === 'POST') {
    if (!rows.some((r) => r.client_uuid === body.client_uuid)) rows.push({ id: `s${rows.length + 100}`, notes: null, ...body });
    if (down === 'answer') throw lost();
    return answer(201, rows.find((r) => r.client_uuid === body.client_uuid));
  }
  if (at < 0) return answer(404, { message: 'Weigh-in not found.' });
  if (method === 'PATCH') Object.assign(rows[at], body); else rows.splice(at, 1);
  if (down === 'answer') throw lost();
  return answer(method === 'PATCH' ? 200 : 204, method === 'PATCH' ? rows[at] : '');
};

// ── The page ──
type Page = Awaited<ReturnType<typeof render>>;
let v: Page;
let cache: QueryClient;
let stale: jest.SpyInstance;
let alert: jest.SpyInstance;
let spoken: jest.SpyInstance;
let away: (state: string) => void;
const wait = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const press = async (name: string) => { await act(async () => { fireEvent.press(v.getByRole('button', { name })); }); await wait(20); };
const type = async (label: string, text: string) => { await act(async () => { fireEvent.changeText(v.getByLabelText(label), text); }); };
const net = jest.requireMock('@react-native-community/netinfo') as { __setState: (s: object) => void; __reset: () => void };
const signal = async (on: boolean) => { down = on ? 'no' : 'signal'; await act(async () => { net.__setState({ isConnected: on, isInternetReachable: on }); }); await wait(20); };
const list = () => v.queryAllByTestId(/^weigh-in-(?!line|day|remove)/).map((r) => String(r.props.accessibilityLabel));
const graph = () => (mockChart.mock.calls.at(-1)?.[0] as { data: { y: number }[] }).data.map((d) => d.y);
type Node_ = { props: Record<string, unknown>; children: (Node_ | string)[] };
const words = (n: Node_): string[] => n.children.flatMap((c) => (typeof c === 'string' ? [c] : words(c)));
const line = () => { const n = v.queryByTestId('weigh-in-line'); return n && words(n as unknown as Node_).join(' '); };
const open = async () => {
  v = await render(<QueryClientProvider client={cache}><ProgressV2 /></QueryClientProvider>);
  await wait(50);
};
const day = (n: number) => new Date(Date.UTC(2026, 11, 23 - n)).toISOString().slice(0, 10);
const D22 = 'December 22, 186.4 pounds, After the gym';
const D18 = 'December 18, 164.8 pounds';
const D23 = 'December 23, 147.9 pounds';
const POUNDS = 'Weight in pounds';
const os = Platform.OS;

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 23, 9, 0), doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  await AsyncStorage.clear();
  net.__reset();
  [sent, down, gate, mockMember, mockUnit] = [[], 'no', null, 'u1', 'lb'];
  rows = [
    { id: 'a', date: day(5), weight_lbs: 164.8, notes: null, client_uuid: 'k-a' },
    { id: 'b', date: day(1), weight_lbs: 186.4, notes: 'After the gym', client_uuid: 'k-b' },
    { id: 'c', date: day(0), weight_lbs: 147.9, notes: null },
  ];
  api.defaults.adapter = server as never;
  useClientStore.getState().reset();
  mockChart.mockClear();
  cache = new QueryClient();
  stale = jest.spyOn(cache, 'invalidateQueries');
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  spoken = jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_e, to) => { away = to as never; return { remove: jest.fn() } as never; });
});
afterEach(async () => { await cleanup(); Platform.OS = os; jest.restoreAllMocks(); jest.useRealTimers(); });

describe('1: the list', () => {
  it('1: a row is one button that says its day, number and note; the newest first', async () => {
    await open();
    expect(list()).toEqual([D23, D22, D18]);
    expect(v.getByText('Tue, Dec 22')).toBeTruthy();
  });
  it('1: ten, then thirty more at a time; "Show older" goes when all are shown; an older year is named', async () => {
    rows = Array.from({ length: 45 }, (_, i) => ({ id: `r${i}`, date: day(i * 9), weight_lbs: 150 }));
    await open();
    const seen = [list().length];
    for (let i = 0; i < 2; i++) { await press('Show older'); seen.push(list().length); }
    expect([seen, v.queryByText('Show older'), list()[44]]).toEqual([[10, 40, 45], null, 'November 22, 2025, 150.0 pounds']);
  });
  it('1: 3,650 weigh-ins: ten are drawn, and the oldest is one of the graph', async () => {
    rows = Array.from({ length: 3650 }, (_, i) => ({ id: `r${i}`, date: day(i), weight_lbs: 150 })).reverse();
    await open();
    expect([list().length, graph().length]).toEqual([10, 3650]);
  });
  it('1: while the history is read two quiet rows stand there, and no empty sentence', async () => {
    let go = () => undefined as void;
    const server_ = api.defaults.adapter;
    api.defaults.adapter = (async (c: InternalAxiosRequestConfig) => { await new Promise<void>((r) => { go = r; }); return server(c); }) as never;
    await open();
    expect([v.queryByTestId('progress-recent') === null, v.queryByText(/^No weigh-ins yet/)]).toEqual([false, null]);
    go(); api.defaults.adapter = server_; await wait(50);
  });
});

describe('2 to 5: change one', () => {
  it('2: the sheet of Log weight with the weigh-in in it; opened from Log weight it is as it was', async () => {
    await open();
    await press(D22);
    for (const words of ['Change weigh-in', 'Yesterday, December 22', 'Kim sees weigh-ins.', 'Remove weigh-in']) expect(v.getByText(words)).toBeTruthy();
    expect([v.getByLabelText(POUNDS).props.value, v.getByLabelText('Enter optional notes').props.value]).toEqual(['186.4', 'After the gym']);
    await press('Close');
    await press('Log weight');
    for (const words of ['Today, December 23', 'Save']) expect(v.getByText(words)).toBeTruthy();
    expect([v.queryByText('Remove weigh-in'), v.queryByText('Change weigh-in'), v.getByLabelText('Enter optional notes').props.value]).toEqual([null, null, '']);
  });
  it('3: the number alone; the band says what it was as soon as it differs; the words out of the limits are those of today', async () => {
    await open();
    await press(D18);
    expect(v.queryByText('It was 164.8 lb')).toBeNull(); // there, but hidden
    await type(POUNDS, '20');
    await press('Save');
    expect(alert).toHaveBeenLastCalledWith('Weight not saved', 'Enter a weight between 40 and 1,500 lb.');
    await type(POUNDS, '146,8');
    expect(v.getByText('It was 164.8 lb')).toBeTruthy();
    await press('Save');
    expect(sent).toEqual([{ is: 'PATCH /weight/a', body: { weight_lbs: 146.8 } }]);
  });
  it('3: a client in kilograms who mends the note does not move the number; an emptied note is null; 500 letters go', async () => {
    mockUnit = 'kg';
    await open();
    await press('December 22, 84.5 kilograms, After the gym');
    await type('Enter optional notes', 'n'.repeat(500));
    await press('Save');
    await press(`December 22, 84.5 kilograms, ${'n'.repeat(500)}`);
    await type('Enter optional notes', ' ');
    await press('Save');
    expect(sent.map((s) => s.body)).toEqual([{ notes: 'n'.repeat(500) }, { notes: null }]);
    await press('December 22, 84.5 kilograms');
    await press('0.1 kg more');
    await press('Save');
    expect(sent[2].body).toEqual({ weight_lbs: 186.51 });
  });
  it('3: nothing changed: Save closes the sheet and sends nothing', async () => {
    await open();
    await press(D22);
    await press('Save');
    expect([sent, v.queryByText('Change weigh-in'), line()]).toEqual([[], null, null]);
  });
  it('4: the day alone: the calendar stands in the place of the rest, from 3649 days back to today; Done brings all back', async () => {
    Platform.OS = 'ios';
    await open();
    await press(D18);
    await type('Enter optional notes', 'typed');
    await press('Change the day');
    const asked = v.getByTestId('weigh-in-day').props;
    const ymd = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()];
    expect([asked.mode, ymd(asked.value), ymd(asked.minimumDate), ymd(asked.maximumDate)]).toEqual(['date', [2026, 12, 18], [2016, 12, 26], [2026, 12, 23]]);
    expect(['Save', 'Remove weigh-in', 'Kim sees weigh-ins.', 'Change'].map((w) => v.queryByText(w))).toEqual([null, null, null, null]);
    await act(async () => asked.onValueChange({}, new Date(2026, 11, 22, 12)));
    await press('Done');
    expect([v.getByTestId('weigh-in-day-words').children, v.getByLabelText('Enter optional notes').props.value]).toEqual([['Yesterday, December 22'], 'typed']);
    await type('Enter optional notes', '');
    await press('Save');
    expect(sent).toEqual([{ is: 'PATCH /weight/a', body: { date: '2026-12-22' } }]);
    await press('December 22, 164.8 pounds');
    await press('Change the day');
    await press('Close');
    await press('Log weight'); // the calendar does not stand open in the next sheet
    expect([v.queryByTestId('weigh-in-day'), v.getByLabelText(POUNDS) === null]).toEqual([null, false]);
  });
  it('4: today chosen at 11:59 PM and saved at 0:01 is still that day', async () => {
    jest.setSystemTime(new Date(2026, 11, 23, 23, 59));
    Platform.OS = 'ios';
    await open();
    await press(D18);
    await press('Change the day');
    await act(async () => v.getByTestId('weigh-in-day').props.onValueChange({}, new Date(2026, 11, 23, 12)));
    await press('Done');
    expect(v.getByText('Today, December 23')).toBeTruthy();
    jest.setSystemTime(new Date(2026, 11, 24, 0, 1));
    await type('Enter optional notes', 'x');
    expect(v.getByText('Yesterday, December 23')).toBeTruthy();
    await press('Save');
    expect(sent[0].body).toEqual({ date: '2026-12-23', notes: 'x' });
  });
  it('5, 12: the sheet waits for the answer, then all of the page shows it, the line says so, and Home reads again', async () => {
    await open();
    await press(D22);
    await type(POUNDS, '146.4');
    let go = () => undefined as void;
    gate = new Promise((r) => { go = r; });
    await press('Save');
    await press('Close');
    expect([v.queryByText('Change weigh-in') === null, line(), stale.mock.calls.length]).toEqual([false, null, 0]);
    go();
    await wait(50);
    expect([v.queryByText('Change weigh-in'), line(), list()[1], graph()]).toEqual([null, 'Weigh-in changed.', 'December 22, 146.4 pounds, After the gym', [164.8, 146.4, 147.9]]);
    expect(stale).toHaveBeenCalledWith({ queryKey: ['weight', 'history'] });
    await wait(8000);
    expect(line()).toBeNull();
  });
});

describe('6: remove, with Undo', () => {
  it('6: it is gone at once and nothing is sent; Undo brings it back and nothing ever is; Undo in the last tenth of a second', async () => {
    await open();
    await press(D22);
    await press('Remove weigh-in');
    expect([line(), list(), graph(), sent]).toEqual(['Weigh-in removed. Undo', [D23, D18], [164.8, 147.9], []]);
    await wait(7900);
    await press('Undo');
    await wait(20000);
    expect([line(), list(), sent, rows.length]).toEqual([null, [D23, D22, D18], [], 3]);
  });
  it('6, 12: after eight seconds it is sent, once, also when the page draws itself anew in between; Home reads again', async () => {
    await open();
    await press(D22);
    await press('Remove weigh-in');
    await wait(5000);
    await act(async () => { fireEvent.press(v.getByLabelText('Week')); });
    await wait(2800);
    expect(sent).toEqual([]);
    await wait(400);
    expect([sent, line(), list()]).toEqual([[{ is: 'DELETE /weight/b', body: undefined }], null, [D23, D18]]);
    expect(stale).toHaveBeenCalledWith({ queryKey: ['weight', 'history'] });
  });
  it.each<[string, () => void]>([
    ['the page is left', () => mockPage.leave()],
    ['the page is closed', () => { void v.unmount(); }],
    ['the app goes to the background', () => away('background')],
  ])('6: it is sent when %s, once', async (_name, go) => {
    await open();
    await press(D22);
    await press('Remove weigh-in');
    await act(async () => away('inactive')); // a phone call in between
    expect(sent).toEqual([]);
    await act(async () => go());
    for (const ms of [500, 20000]) { // at once, long before the eight seconds, and not a second time after them
      await wait(ms);
      expect(sent.map((s) => s.is)).toEqual(['DELETE /weight/b']);
    }
  });
  it('6: a second one sends the first, and has eight seconds of its own', async () => {
    await open();
    await press(D22);
    await press('Remove weigh-in');
    await wait(6000);
    await press(D18);
    await press('Remove weigh-in');
    expect(sent.map((s) => s.is)).toEqual(['DELETE /weight/b']);
    await wait(7000);
    expect([line(), sent.length]).toEqual(['Weigh-in removed. Undo', 1]);
    await wait(1500);
    expect([sent.map((s) => s.is), list()]).toEqual([['DELETE /weight/b', 'DELETE /weight/a'], [D23]]);
  });
  it('6: with VoiceOver on the eight seconds do not run; leaving sends it', async () => {
    spoken.mockResolvedValue(true);
    await open();
    await press(D22);
    await press('Remove weigh-in');
    await wait(60000);
    expect([line(), sent]).toEqual(['Weigh-in removed. Undo', []]);
    await act(async () => mockPage.leave());
    expect(sent.length).toBe(1);
  });
  it('6: the only weigh-in removed: the page says what it says without one; the middle one of three on a day goes alone', async () => {
    rows = [1, 2, 3].map((n) => ({ id: `d${n}`, date: day(0), weight_lbs: 150 + n }));
    await open();
    for (const [n, left] of [[2, [153, 151]], [3, [151]], [1, []]] as const) {
      await press(`December 23, 15${n}.0 pounds`);
      await press('Remove weigh-in');
      expect(list()).toEqual(left.map((l) => `December 23, ${l}.0 pounds`));
    }
    expect(v.getByText('No weigh-ins yet. The first one sets the starting point.')).toBeTruthy();
  });
});

describe('7: when it does not work', () => {
  it.each([['signal' as const], ['answer' as const], [500 as const]])('7: a change with %s: the sheet stays with everything typed and says so; the next press goes', async (how) => {
    await open();
    await press(D22);
    await type(POUNDS, '146.4');
    down = how;
    await press('Save');
    expect([v.getByRole('alert').children, v.getByLabelText(POUNDS).props.value]).toEqual([['That did not save. Check your connection, then try again.'], '146.4']);
    down = 'no';
    await press('Save');
    expect([v.queryByText('Change weigh-in'), rows[1].weight_lbs]).toEqual([null, 146.4]);
  });
  it.each<[string, string | string[], string, string, object]>([
    ['a sentence for a person stands as it is', 'A weigh-in cannot lie in the future.', 'A weigh-in cannot lie in the future.', 'Yesterday, December 22', { weight_lbs: 146.4 }],
    ['one of a list, once', ['A weigh-in cannot be older than ten years.', 'A weigh-in cannot be older than ten years.'], 'A weigh-in cannot be older than ten years.', 'Yesterday, December 22', { weight_lbs: 146.4 }],
    ['a server that takes no day yet', ['property date should not exist'], 'The day cannot be changed yet. The number and the note can.', 'Yesterday, December 22', { weight_lbs: 146.4 }],
    ['its check of a field is not shown, and what the sentence does not name stays', ['date must be a day that exists, in the form YYYY-MM-DD'], 'That did not save. Check your connection, then try again.', 'Monday, December 21', { weight_lbs: 146.4, date: '2026-12-21' }],
  ])('7: a day the server does not take: %s; the number stays, the day goes back, and the next Save sends the number', async (_name, said, shown, after, next) => {
    Platform.OS = 'ios';
    await open();
    await press(D22);
    await type(POUNDS, '146.4');
    await press('Change the day');
    await act(async () => v.getByTestId('weigh-in-day').props.onValueChange({}, new Date(2026, 11, 21, 12)));
    await press('Done');
    [down, refusal] = [400, said];
    await press('Save');
    expect([sent[0].body, v.getByRole('alert').children, v.getByLabelText(POUNDS).props.value, v.getByTestId('weigh-in-day-words').children])
      .toEqual([{ weight_lbs: 146.4, date: '2026-12-21' }, [shown], '146.4', [after]]);
    down = 'no';
    await press('Save');
    expect([sent[1].body, v.queryByText('Change weigh-in'), line()]).toEqual([next, null, 'Weigh-in changed.']);
  });
  it('7: no signal before the press: the sheet says so, Save and Remove wait', async () => {
    await open();
    await press(D22);
    await type(POUNDS, '146.4');
    await signal(false);
    expect(v.getByText('No connection. A change needs one.')).toBeTruthy();
    await press('Save');
    await press('Remove weigh-in');
    expect([sent, line(), v.getByLabelText(POUNDS).props.value]).toEqual([[], null, '146.4']);
  });
  it('7: a removal that fails: the weigh-in stands in its place, the line says so, "Try again" sends it', async () => {
    await open();
    await press(D22);
    await press('Remove weigh-in');
    down = 500;
    await wait(8100);
    expect([line(), list()]).toEqual(['That did not work. The weigh-in is still there. Try again', [D23, D22, D18]]);
    down = 'no';
    await press('Try again');
    expect([line(), list(), rows.length]).toEqual([null, [D23, D18], 2]);
  });
  it('7: a removal that fails on another page says so when the client is back', async () => {
    await open();
    await press(D22);
    await press('Remove weigh-in');
    down = 500;
    await act(async () => mockPage.leave());
    await wait(20000);
    down = 'no';
    await act(async () => mockPage.back());
    await wait(20);
    expect(line()).toMatch(/^That did not work/);
  });
  it('7: removed on a second phone: a change says so and the row goes; a removal is a removal, without a word', async () => {
    await open();
    rows = rows.filter((r) => r.id === 'c');
    await press(D22);
    await type(POUNDS, '146.4');
    await press('Save');
    expect([line(), v.queryByText('Change weigh-in'), list()]).toEqual(['This weigh-in was removed already.', null, [D23]]);
  });
  it('7: a 404 after a removal is a removal; so is one whose answer was lost, at "Try again"', async () => {
    await open();
    await press(D22);
    await press('Remove weigh-in');
    down = 'answer';
    await wait(8100);
    expect(line()).toMatch(/^That did not work/);
    down = 'no';
    await press('Try again');
    expect([sent.length, line(), list()]).toEqual([2, null, [D23, D18]]);
  });
});

describe('8 to 11: what waits on the phone, right after logging, one answer at a time', () => {
  const kept = { kind: 'weight' as const, log: { date: day(1), weight_lbs: 186.4, notes: 'After the gym' } };
  it('8: one that waits on this phone has no arrow and no press', async () => {
    await enqueueWaterWeight('u1', { kind: 'weight', log: { date: day(0), weight_lbs: 150 } }, 'k-new');
    await notifyPendingFoodLogs();
    await open();
    expect([list(), v.getByText(/^150\.0\s*lb$/) === null]).toEqual([[D23, D22, D18], false]);
  });
  it('9: a lost answer left a copy in the queue: removed, signal back, sent, read: it is gone', async () => {
    await enqueueWaterWeight('u1', kept, 'k-b');
    await notifyPendingFoodLogs();
    await open();
    await press(D22);
    await press('Remove weigh-in');
    await wait(8100);
    expect(await readWaterWeight()).toEqual({ queue: [], sent: [] });
    await act(async () => { await syncFoodLogQueue(); });
    await wait(50);
    expect([rows.map((r) => r.id), list()]).toEqual([['a', 'c'], [D23, D18]]);
  });
  it('9: a send that begins while the removal is under way waits, and brings nothing back', async () => {
    await enqueueWaterWeight('u1', kept, 'k-b');
    await open();
    await press(D22);
    await press('Remove weigh-in');
    let go = () => undefined as void;
    gate = new Promise((r) => { go = r; });
    await wait(8100);
    const sync = syncFoodLogQueue();
    await wait(50);
    go();
    await act(async () => { await sync; });
    await wait(50);
    expect([rows.map((r) => r.id), sent.map((s) => s.is)]).toEqual([['a', 'c'], ['DELETE /weight/b']]);
  });
  it('10, 5: right after logging, "Change" opens that very weigh-in; the saved moment ends when it is changed, and when it is removed', async () => {
    await open();
    for (const how of ['change', 'remove']) {
      await press('Log weight');
      await type(POUNDS, '147.9'); // the number and the day of another one
      await press('Save weight log entry');
      expect(v.getByText('Weigh-in saved')).toBeTruthy();
      await act(async () => { fireEvent.press(v.getByTestId('progress-saved-change')); });
      if (how === 'change') { await type(POUNDS, '149'); await press('Save'); } else await press('Remove weigh-in');
      expect(v.queryByText('Weigh-in saved')).toBeNull();
      await wait(8100);
    }
    expect(sent.map((s) => s.is)).toEqual(['POST /weight', 'PATCH /weight/s103', 'POST /weight', 'DELETE /weight/s104']);
  });
  it('11: ten quick presses are one request, on Save and on Remove', async () => {
    await open();
    await press(D22);
    await type(POUNDS, '146.4');
    const ten = (id: string) => act(async () => { const { onPress, onClick } = v.getByTestId(id).props; for (let i = 0; i < 10; i++) (onClick ?? onPress)({ stopPropagation: () => undefined, nativeEvent: {} }); });
    await ten('log-weight-save');
    await wait(50);
    await press(D18);
    await ten('weigh-in-remove');
    await wait(8100);
    expect(sent.map((s) => s.is)).toEqual(['PATCH /weight/b', 'DELETE /weight/a']);
  });
  it('11: a removal held when another account signs in is never sent for it', async () => {
    await open();
    await press(D22);
    await press('Remove weigh-in');
    holdSessionFence(sessionGeneration())?.release(true);
    mockMember = 'u2';
    await act(async () => { await v.unmount(); });
    await wait(9000);
    expect([sent, rows.length]).toEqual([[], 3]);
  });
  it('13: up and down read alike, and no word judges', async () => {
    await open();
    await press(D18);
    expect(words(v.container as unknown as Node_).join(' ')).not.toMatch(/\b(delete|wrong|error|bad|gain|loss)\b/i);
  });
});

describe('fix round 1: what the client has touched in Log weight stays', () => {
  const inSheet = () => [v.getByLabelText(POUNDS).props.value, v.getByLabelText('Enter optional notes').props.value];
  /** Dec 23 is on its way out, so Log weight offers Dec 22; the removal fails, and Dec 23 is the last one again. */
  const removedThenLog = async () => { await open(); await press(D23); await press('Remove weigh-in'); await press('Log weight'); down = 500; };
  it('until it is touched it offers the last weigh-in, also when the page has read a newer one', async () => {
    await removedThenLog();
    expect(inSheet()).toEqual(['186.4', '']);
    await wait(8100);
    expect(inSheet()).toEqual(['147.9', '']);
  });
  it.each<[string, () => Promise<unknown>, string[]]>([
    ['a step', () => press('0.1 lb more'), ['186.5', '']],
    ['the note alone', () => type('Enter optional notes', 'Morning'), ['186.4', 'Morning']],
    ['an emptied number', () => type(POUNDS, ''), ['', '']],
    ['a finger in the number', () => act(async () => { fireEvent(v.getByLabelText(POUNDS), 'focus'); }), ['186.4', '']],
    ['a finger in the note', () => act(async () => { fireEvent(v.getByLabelText('Enter optional notes'), 'focus'); }), ['186.4', '']],
    ['a Save that failed', () => press('Save weight log entry'), ['186.4', '']],
  ])('%s: the number and the note stay when the history changes', async (_name, touch, stays) => {
    await removedThenLog();
    await touch();
    await wait(8100);
    expect(line()).toMatch(/^That did not work/);
    expect(inSheet()).toEqual(stays);
  });
  it('the app goes to the background and comes back: the removal is sent, the page reads, the number stays; the next sheet is filled anew', async () => {
    await open();
    await press(D23);
    await press('Remove weigh-in');
    await press('Log weight');
    await type(POUNDS, '149.2');
    await act(async () => away('background'));
    await act(async () => away('active'));
    await wait(500);
    expect([sent.map((s) => s.is), inSheet()]).toEqual([['DELETE /weight/c'], ['149.2', '']]);
    await press('Close log weight modal');
    await press('Log weight');
    expect(inSheet()).toEqual(['186.4', '']);
  });
  it('another sheet in its place (a link to Log weight while one is changed) is filled anew', async () => {
    await open();
    await press(D22);
    await type(POUNDS, '146.4');
    await v.rerender(<QueryClientProvider client={cache}><ProgressV2 logWeightAt={1} /></QueryClientProvider>);
    await wait(20);
    expect([v.queryByText('Change weigh-in'), inSheet()]).toEqual([null, ['147.9', '']]);
  });
  it('the unit of the account turns to kilograms: what was typed in pounds is saved in pounds; untouched it turns with it', async () => {
    await open();
    const turn = async (to: string) => { mockUnit = to; await v.rerender(<QueryClientProvider client={cache}><ProgressV2 /></QueryClientProvider>); await wait(20); };
    await press('Log weight');
    await turn('kg');
    expect(v.getByLabelText('Weight in kilograms').props.value).toBe('67.1');
    await turn('lb');
    await type(POUNDS, '149.2');
    await turn('kg');
    expect(inSheet()).toEqual(['149.2', '']);
    await press('Save weight log entry');
    expect(sent).toMatchObject([{ is: 'POST /weight', body: { weight_lbs: 149.2 } }]);
    await turn('lb');
    Platform.OS = 'ios';
    await press(D18);
    await press('Change the day'); // the day alone is touched
    await act(async () => v.getByTestId('weigh-in-day').props.onValueChange({}, new Date(2026, 11, 21, 12)));
    await press('Done');
    await turn('kg');
    expect([v.getByTestId('weigh-in-day-words').children, inSheet()[0]]).toEqual([['Monday, December 21'], '164.8']);
  });
});
