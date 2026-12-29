/**
 * LO seat, growth-project-mobile#1348 round 1, finding B1: what a client types in Log weight is overwritten by the last weigh-in
 * when Progress reads the history again: eight seconds after a removal, on the way back to the page, right after a change.
 * The model of the server, the page and the phone queue are those of weighInFix.test.tsx.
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
import { useClientStore } from '../../../../store/clientStore';
import ProgressV2 from '../ProgressV2';

// ── The server ──
type Row = { id: string; date: string; weight_lbs: number; notes?: string | null; client_uuid?: string };
let rows: Row[] = [];
let sent: { is: string; body: unknown }[] = [];
let down: 'no' | 'signal' | 'answer' | 400 | 500 = 'no'; // answer: the server does it, and the phone never hears
let gate: Promise<void> | null = null;
const refusal: string | string[] = ''; // of a 400: one sentence, or the list of the field check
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
const wait = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const press = async (name: string) => { await act(async () => { fireEvent.press(v.getByRole('button', { name })); }); await wait(20); };
const type = async (label: string, text: string) => { await act(async () => { fireEvent.changeText(v.getByLabelText(label), text); }); };
const net = jest.requireMock('@react-native-community/netinfo') as { __reset: () => void };
const open = async () => {
  v = await render(<QueryClientProvider client={cache}><ProgressV2 /></QueryClientProvider>);
  await wait(50);
};
const day = (n: number) => new Date(Date.UTC(2026, 11, 23 - n)).toISOString().slice(0, 10);
const D22 = 'December 22, 186.4 pounds, After the gym';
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
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }) as never);
});
afterEach(async () => { await cleanup(); Platform.OS = os; jest.restoreAllMocks(); jest.useRealTimers(); });

describe('LO seat: what a client types in Log weight stays', () => {
  it('LO1: a weigh-in removed, then the right one typed in Log weight: the number and the note stay when the eight seconds end', async () => {
    await open();
    await press(D23);
    await press('Remove weigh-in');
    await wait(2000);
    await press('Log weight');
    await type(POUNDS, '149.2');
    await type('Enter optional notes', 'Before breakfast');
    await wait(8100);
    expect(sent.map((s) => s.is)).toEqual(['DELETE /weight/c']);
    expect([v.getByLabelText(POUNDS).props.value, v.getByLabelText('Enter optional notes').props.value]).toEqual(['149.2', 'Before breakfast']);
  });
  it('LO2: the same, and Save is pressed after the eight seconds: what was typed is what is sent', async () => {
    await open();
    await press(D23);
    await press('Remove weigh-in');
    await wait(2000);
    await press('Log weight');
    await type(POUNDS, '149.2');
    await wait(8100);
    await press('Save weight log entry');
    expect(sent.at(-1)).toMatchObject({ is: 'POST /weight', body: { weight_lbs: 149.2 } });
  });
  it('LO3: back from Timeline, Log weight opened and typed before the history has answered: the number stays', async () => {
    await open();
    await act(async () => mockPage.leave());
    await wait(3000);
    const now_ = api.defaults.adapter;
    api.defaults.adapter = (async (c: InternalAxiosRequestConfig) => { await new Promise((r) => { setTimeout(r, 3000); }); return server(c); }) as never;
    await act(async () => mockPage.back());
    await wait(500);
    await press('Log weight');
    await type(POUNDS, '149.2');
    await wait(4000);
    api.defaults.adapter = now_;
    expect(v.getByLabelText(POUNDS).props.value).toBe('149.2');
  });
  it('LO4: "Weigh-in changed.", then Log weight typed while the page reads again: the number stays', async () => {
    await open();
    await press(D22);
    await type(POUNDS, '146.4');
    const now_ = api.defaults.adapter;
    api.defaults.adapter = (async (c: InternalAxiosRequestConfig) => { if (c.method === 'get') await new Promise((r) => { setTimeout(r, 3000); }); return server(c); }) as never;
    await press('Save');
    await press('Log weight');
    await type(POUNDS, '149.2');
    await wait(4000);
    api.defaults.adapter = now_;
    expect(v.getByLabelText(POUNDS).props.value).toBe('149.2');
  });
  it('LO5: the removal fails while the right number is typed: it stays', async () => {
    await open();
    await press(D23);
    await press('Remove weigh-in');
    await wait(2000);
    await press('Log weight');
    await type(POUNDS, '149.2');
    down = 500;
    await wait(8100);
    down = 'no';
    expect(v.getByLabelText(POUNDS).props.value).toBe('149.2');
  });
});
