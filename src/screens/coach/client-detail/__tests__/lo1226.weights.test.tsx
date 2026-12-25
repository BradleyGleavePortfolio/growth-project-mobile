/** LO 1226: two weigh-ins on one day, through the real reader of the file: Progress, and the week's weight. */
import React from 'react';
import { act, render, renderHook } from '@testing-library/react-native';

const mockSummary = jest.fn();
const mockTimeline = jest.fn();
jest.mock('../../../../services/api', () => ({ __esModule: true, default: {}, coachApi: { getClientSummary: (...a: unknown[]) => mockSummary(...a), getClientTimeline: (...a: unknown[]) => mockTimeline(...a) } }));
jest.mock('../../../../services/commandCenterApi', () => ({ commandCenterApi: {} }));
jest.mock('../../../../store/coachStore', () => ({ useCoachStore: { getState: () => ({ clients: [{ id: 'c1', status: 'active' }], loadClients: async () => undefined }) } }));

import { useClientDetailData } from '../useClientDetailData';
import { ProgressTab } from '../ProgressTab';
import { getTodayString } from '../../../../utils/date';

const today = `${getTodayString()}T00:00:00.000Z`;
const morning = { id: 'm', weight_lbs: 128, date: today, logged_at: '2026-12-24T07:00:00.000Z' };
const evening = { id: 'e', weight_lbs: 182, date: today, logged_at: '2026-12-24T19:00:00.000Z' };
const said = (part: { children?: unknown[] | null } | string | null): string => (typeof part === 'string' ? part : (part?.children ?? []).map((c) => said(c as never)).join('|'));

it.each([['later', [evening, morning]], ['earlier', [morning, evening]]])('Progress, the %s one first in the answer: Latest is 182 and the list has it on top; First is it alone when there is no older day', async (_first, day) => {
  mockSummary.mockResolvedValue({ data: { client_name: 'Sam', profile: null, today: {}, weight_logs: day } });
  const { result } = await renderHook(() => useClientDetailData('c1', {} as never));
  await act(async () => { await result.current.loadData(); });
  const view = await render(<ProgressTab weightLogs={result.current.weightLogs} colors={{} as never} styles={{} as never} />);
  expect(said(view.toJSON() as never)).toMatch(/128\|First\|182\|Latest\|.*54\.0.*\|182\|.*\|128\|/s);
});

it('an answer without logged_at keeps the order of the server and does not fail', async () => {
  mockSummary.mockResolvedValue({ data: { client_name: 'Sam', profile: null, today: {}, weight_logs: [{ ...evening, logged_at: undefined }, { ...morning, logged_at: undefined }] } });
  const { result } = await renderHook(() => useClientDetailData('c1', {} as never));
  await act(async () => { await result.current.loadData(); });
  expect(result.current.weightLogs.map((w) => w.weight)).toEqual([182, 128]);
});

it('FOLLOW-UP PROBE: the weekly summary, the earlier one first in the answer: the weight of the week is the later one', async () => {
  mockTimeline.mockResolvedValue({ data: { meals: [], workouts: [], weights: [morning, evening] } });
  const { result } = await renderHook(() => useClientDetailData('c1', {} as never));
  await act(async () => { await result.current.loadWeeklySummaries(7); });
  expect(result.current.weekSummaries.map((w) => w.latestWeight)).toEqual([182]);
});
