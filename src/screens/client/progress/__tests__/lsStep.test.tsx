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
import LogWeightSheetV2 from '../LogWeightSheetV2';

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

const value = () => v.getByLabelText(POUNDS).props.value;
const notes = () => v.getByLabelText('Enter optional notes').props.value;

describe('LS: late and lost', () => {
  it('LS-2: a read that began before the change and answers after it does not bring the old number back', async () => {
    await open();
    const real = api.defaults.adapter as unknown as (c: InternalAxiosRequestConfig) => Promise<{ data: unknown }>;
    let n = 0;
    api.defaults.adapter = (async (c: InternalAxiosRequestConfig) => {
      if (String(c.method).toUpperCase() !== 'GET' || !String(c.url).startsWith('/weight')) return real(c);
      const mine = ++n;
      const answer = await real(c);
      const kept = JSON.parse(JSON.stringify(answer.data));
      await new Promise((r) => setTimeout(r, mine === 1 ? 6000 : 100));
      return { ...answer, data: kept };
    }) as never;
    await act(async () => mockPage.leave());
    await act(async () => mockPage.back()); // the read of the way back, slow
    await press(D22);
    await type(POUNDS, '146.4');
    await press('Save');
    await wait(500);
    const before = list()[1];
    await wait(8000);
    expect([before, list()[1]]).toEqual(['December 22, 146.4 pounds, After the gym', 'December 22, 146.4 pounds, After the gym']);
  });
  it('LS-3: both answers lost (the first save, then the removal), a send in between, Try again: it is gone from the server', async () => {
    await enqueueWaterWeight('u1', { kind: 'weight', log: { date: day(1), weight_lbs: 186.4, notes: 'After the gym' } }, 'k-b');
    await notifyPendingFoodLogs();
    await open();
    await press(D22);
    await press('Remove weigh-in');
    down = 'answer';
    await wait(8100);
    expect(line()).toMatch(/^That did not work/);
    down = 'no';
    await act(async () => { await syncFoodLogQueue(); });
    await wait(50);
    await press('Try again');
    await wait(100);
    expect([line(), list(), rows.map((r) => r.client_uuid ?? r.id)]).toEqual([null, [D23, D18], ['k-a', 'c']]);
  });
  it('LS-4: lost answer online, seen in the list, removed, logged again with the same number: it is on the page', async () => {
    await open();
    await press('Log weight');
    await type(POUNDS, '150.2');
    down = 'answer';
    await press('Save weight log entry');
    down = 'no';
    await press('Close log weight modal');
    await act(async () => mockPage.leave());
    await act(async () => mockPage.back());
    await wait(50);
    expect(list()[0]).toBe('December 23, 150.2 pounds');
    await press('December 23, 150.2 pounds');
    await press('Remove weigh-in');
    await wait(8100);
    await press('Log weight');
    await type(POUNDS, '150.2');
    await press('Save weight log entry');
    await wait(100);
    expect([list()[0], v.queryByText('Weigh-in saved') === null, rows.length]).toEqual(['December 23, 150.2 pounds', false, 4]);
  });
  it('LS-5: the live server refuses the day: the number goes with the next Save', async () => {
    Platform.OS = 'ios';
    await open();
    await press(D22);
    await type(POUNDS, '146.4');
    await press('Change the day');
    await act(async () => v.getByTestId('weigh-in-day').props.onValueChange({}, new Date(2026, 11, 21, 12)));
    await press('Done');
    const real = api.defaults.adapter as unknown as (c: InternalAxiosRequestConfig) => Promise<unknown>;
    api.defaults.adapter = (async (c: InternalAxiosRequestConfig) => { const b = c.data ? JSON.parse(String(c.data)) : {}; [down, refusal] = 'date' in b ? [400, ['property date should not exist']] : ['no', '']; return real(c); }) as never;
    await press('Save');
    await press('Save');
    expect([sent.map((s) => s.body), v.queryByText('Change weigh-in') === null]).toEqual([[{ weight_lbs: 146.4, date: '2026-12-21' }, { weight_lbs: 146.4 }], true]);
  });
  it('LS-6: a send under way with the old copy, removal pressed, page left: the removal goes after it and it is gone', async () => {
    await enqueueWaterWeight('u1', { kind: 'weight', log: { date: day(1), weight_lbs: 186.4, notes: 'After the gym' } }, 'k-b');
    await notifyPendingFoodLogs();
    await open();
    let go = () => undefined as void;
    gate = new Promise((r) => { go = r; });
    const sync = syncFoodLogQueue();
    await wait(20);
    await press(D22);
    await press('Remove weigh-in');
    await act(async () => mockPage.leave());
    await wait(100);
    const early = sent.map((s) => s.is);
    go(); gate = null;
    await act(async () => { await sync; });
    await wait(200);
    expect([early, sent.map((s) => s.is), rows.map((r) => r.id)]).toEqual([['POST /weight'], ['POST /weight', 'DELETE /weight/b'], ['a', 'c']]);
  });
  it('LS-7: a change while the old copy waits in the queue, then the queue is sent: one weigh-in, the new number', async () => {
    await enqueueWaterWeight('u1', { kind: 'weight', log: { date: day(1), weight_lbs: 186.4, notes: 'After the gym' } }, 'k-b');
    await notifyPendingFoodLogs();
    await open();
    await press(D22);
    await type(POUNDS, '146.4');
    await press('Save');
    await act(async () => { await syncFoodLogQueue(); });
    await wait(100);
    expect([list(), rows.map((r) => r.weight_lbs)]).toEqual([[D23, 'December 22, 146.4 pounds, After the gym', D18], [164.8, 146.4, 147.9]]);
  });
  it('LS-8: one is changed while another is held: the line says so', async () => {
    await open();
    await press(D22);
    await press('Remove weigh-in');
    await press(D18);
    await type(POUNDS, '160');
    await press('Save');
    const now = line();
    await wait(8100);
    expect([now, line()]).toEqual(['Weigh-in changed.', null]);
  });
  it('LS-9: page closed, then the removal fails: the client is told at the next opening', async () => {
    await open();
    await press(D22);
    await press('Remove weigh-in');
    down = 'signal';
    await act(async () => { await v.unmount(); });
    await wait(500);
    down = 'no';
    await open();
    expect([list().length, line()]).toEqual([3, expect.stringMatching(/^That did not work/)]);
  });
});

describe('LS step', () => {
  const slow = (ms: number) => { const real = api.defaults.adapter as unknown as (c: InternalAxiosRequestConfig) => Promise<unknown>;
    api.defaults.adapter = (async (c: InternalAxiosRequestConfig) => { if (String(c.method).toUpperCase() === 'GET') await new Promise((r) => setTimeout(r, ms)); return real(c); }) as never; };
  const again = async (props: object = {}) => { await v.rerender(<QueryClientProvider client={cache}><ProgressV2 {...props} /></QueryClientProvider>); await wait(20); };
  it('S1: a link opens Log weight before the first read has answered: typed stays; untouched it is filled', async () => {
    slow(3000);
    for (const typed of [true, false]) {
      v = await render(<QueryClientProvider client={cache}><ProgressV2 logWeightAt={typed ? 1 : 2} /></QueryClientProvider>);
      await wait(200);
      if (typed) await type(POUNDS, '149.2');
      await wait(4000);
      expect(value()).toBe(typed ? '149.2' : '147.9');
      await cleanup();
    }
  });
  it('S2: closed with something typed and opened again while a slow read is under way: filled anew, follows until touched, then stays', async () => {
    await open();
    await press(D23);
    await press('Remove weigh-in');
    await press('Log weight');
    await type(POUNDS, '155');
    await type('Enter optional notes', 'x');
    await press('Close log weight modal');
    slow(3000);
    down = 500;
    await press('Log weight');
    expect([value(), notes()]).toEqual(['186.4', '']);
    await wait(8100); // the removal fails: Dec 23 is the last one again
    expect(value()).toBe('147.9');
    down = 'no';
    await type(POUNDS, '149.2');
    await act(async () => mockPage.leave());
    await act(async () => mockPage.back());
    rows.push({ id: 'z', date: day(0), weight_lbs: 151 });
    await wait(4000);
    expect([value(), list()[0]]).toEqual(['149.2', 'December 23, 151.0 pounds']);
  });
  it('S3: a change typed in pounds, the account turns to kilograms, the page reads again: pounds are sent, only the number', async () => {
    await open();
    await press(D22);
    await type(POUNDS, '146.4');
    mockUnit = 'kg';
    await again();
    await act(async () => mockPage.leave());
    await act(async () => mockPage.back());
    await wait(100);
    expect([value(), v.queryByText('It was 186.4 lb') === null]).toEqual(['146.4', false]);
    await press('Save');
    expect(sent).toEqual([{ is: 'PATCH /weight/b', body: { weight_lbs: 146.4 } }]);
  });
  it('S4: only the day changed and refused: the old day is back, the next Save sends nothing and closes', async () => {
    Platform.OS = 'ios';
    mockUnit = 'kg';
    await open();
    await press('December 22, 84.5 kilograms, After the gym');
    await press('Change the day');
    await act(async () => v.getByTestId('weigh-in-day').props.onValueChange({}, new Date(2026, 11, 21, 12)));
    await press('Done');
    [down, refusal] = [400, ['property date should not exist']];
    await press('Save');
    expect([v.getByTestId('weigh-in-day-words').children, v.getByLabelText('Weight in kilograms').props.value]).toEqual([['Yesterday, December 22'], '84.5']);
    down = 'no';
    await press('Save');
    expect([sent.length, v.queryByText('Change weigh-in') === null, line()]).toEqual([1, true, null]);
  });
  it('S5: a word the keyboard puts right while the sheet slides away does not keep the old text for the next opening', async () => {
    const at = (visible: boolean, weight: number) => <LogWeightSheetV2 visible={visible} unit="lb" today={day(0)} coachName="Kim" onClose={jest.fn()} onSaved={jest.fn()}
      lastLog={{ id: `l${weight}`, userId: 'u1', coachId: '', date: day(1), weight, unit: 'lbs', createdAt: '' }} />;
    v = await render(at(true, 147.9));
    await type(POUNDS, '164');
    await type('Enter optional notes', 'Mornng');
    const late = v.getByLabelText('Enter optional notes').props.onChangeText as (t: string) => void;
    await v.rerender(at(false, 147.9));
    await act(async () => late('Morning')); // iOS keeps the fields until the slide is over
    await v.rerender(at(true, 151));
    expect([value(), notes()]).toEqual(['151.0', '']);
  });
});
