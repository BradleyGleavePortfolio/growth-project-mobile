/**
 * WEIGH-IN-FIX-M, fix round 1: Timeline and the report opened while a removed weigh-in is still held back for Undo. The real
 * navigator, pages and API client: a page that opens reads before Progress hears that it was left. The server is a model
 * that takes half a second for a removal, and nothing for a read.
 */
import React from 'react';
import { AccessibilityInfo } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';

jest.mock('../../../../config/featureFlags', () => ({ __esModule: true, featureFlags: { clientProgressV2: true, clientTimelineV2: true, offlineFoodInDay: true } }));
jest.mock('../../../../lib/userCache', () => ({ ...jest.requireActual('../../../../lib/userCache'), readUserCacheSync: () => ({ id: 'u1' }) }));
jest.mock('../../../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: async () => [] } }));
jest.mock('../../../../hooks/useCurrentUser', () => {
  const user = { id: 'u1', coach_id: 'c1', profile: { weight_unit: 'lb' } };
  return { useCurrentUser: () => user };
});
jest.mock('../../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'c1', name: 'Kim Vance', timezone: null }] }) }));
jest.mock('../../wearables/components/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('../../../../components/progress/WeightTrendChartDark', () => () => null);

import api from '../../../../services/api';
import { useClientStore } from '../../../../store/clientStore';
import ReportScreen from '../../ReportScreen';
import TimelinePage from '../../timeline/TimelinePage';
import ProgressV2 from '../ProgressV2';

type Row = { id: string; date: string; weight_lbs: number };
let rows: Row[] = [];
let asked: string[] = [];
let works = true;
let takes = 500;
const server = async (config: InternalAxiosRequestConfig) => {
  const [method, url] = [String(config.method).toUpperCase(), String(config.url)];
  const answer = (status: number, data: unknown) => ({ status, data, statusText: '', headers: {}, config });
  if (method === 'DELETE') {
    asked.push('removal');
    const ms = takes;
    await new Promise((r) => { setTimeout(r, ms); });
    asked.push('answer');
    if (!works) throw new AxiosError('HTTP 500', 'ERR', config, {}, answer(500, '') as never);
    rows = rows.filter((r) => url !== `/weight/${r.id}`);
    return answer(204, '');
  }
  if (url.startsWith('/weight/history')) { asked.push('history'); return answer(200, { logs: rows.map((r) => ({ ...r, date: `${r.date}T00:00:00.000Z` })) }); }
  if (url.startsWith('/me/timeline')) {
    asked.push('timeline');
    return answer(200, { nextCursor: null, total: rows.length, events: rows.map((r) => ({ id: r.id, lane: 'body', eventType: 'weight_logged', at: `${r.date}T00:00:00.000Z`,
      title: `Weighed in at ${r.weight_lbs} lb`, metadata: { weightLbs: r.weight_lbs, trendLbs: null } })) });
  }
  if (url.startsWith('/habits/summary')) return answer(200, { habits: [] });
  return answer(200, []);
};

const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef();
let v: Awaited<ReturnType<typeof render>>;
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const press = async (id: string) => { await act(async () => { fireEvent.press(v.getByTestId(id)); }); await wait(20); };
const open = async () => {
  v = await render(
    <QueryClientProvider client={new QueryClient()}>
      <NavigationContainer ref={nav}>
        <Stack.Navigator>
          <Stack.Screen name="Progress" component={ProgressV2} />
          <Stack.Screen name="Timeline" component={TimelinePage} />
          <Stack.Screen name="Report" component={ReportScreen as React.ComponentType} />
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await wait(50);
  asked = [];
};
/** The wrong one of last week: 197.4 where the day before it says 178. */
const removeIt = async () => { await press('weigh-in-w'); await press('weigh-in-remove'); };

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 23, 9, 0), doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  await AsyncStorage.clear();
  [works, takes, rows] = [true, 500, [{ id: 'v', date: '2026-12-15', weight_lbs: 178 }, { id: 'w', date: '2026-12-18', weight_lbs: 197.4 }]];
  api.defaults.adapter = server as never;
  useClientStore.getState().reset();
  jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
});
afterEach(async () => { await cleanup(); jest.restoreAllMocks(); jest.useRealTimers(); });

it.each([['progress-timeline', 'timeline'], ['progress-report', 'history']])('N1: %s with a removal that gets no answer for 30 seconds: the page has read within ten', async (row, read) => {
  await open();
  await removeIt();
  [takes, works] = [30000, false];
  await press(row);
  await wait(10000);
  const early = asked.includes(read);
  await wait(21000);
  expect([early, asked.includes(read), asked.filter((a) => a === 'removal').length]).toEqual([true, true, 1]);
});
it('N2: back from Timeline while the removal is still under way, then it fails: Progress says so, the row is there, sent once', async () => {
  await open();
  await removeIt();
  [takes, works] = [3000, false];
  await press('progress-timeline');
  await wait(500);
  await act(async () => { nav.current?.goBack(); });
  await wait(4000);
  expect([asked.filter((a) => a === 'removal').length, v.queryByText('That did not work. The weigh-in is still there.') === null, v.queryByTestId('weigh-in-w') === null]).toEqual([1, false, false]);
});
it('N3: Timeline, back, a second removal, Timeline again: each removal once, and each read after it', async () => {
  await open();
  await removeIt();
  await press('progress-timeline');
  await wait(1000);
  await act(async () => { nav.current?.goBack(); });
  await wait(1000);
  asked = [];
  await press('weigh-in-v');
  await press('weigh-in-remove');
  await press('progress-timeline');
  await wait(1000);
  expect([asked.filter((a) => a !== 'history'), rows.length]).toEqual([['removal', 'answer', 'timeline'], 0]);
});
