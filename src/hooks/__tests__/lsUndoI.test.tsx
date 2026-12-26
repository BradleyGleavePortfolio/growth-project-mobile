/**
 * COACH-HOURS-PICK-M, first commit: what the two reviews of the first Calendar (CALENDAR-FIRST-M-2) left. A saved appointment
 * type stands at once and makes no kept list look fresh, and an answer that is no list is a failed read, never a page
 * that falls over. The real hooks and the real client; only the network is a stand-in.
 */
jest.mock('../../api/schedulingApi', () => jest.requireActual('../../api/schedulingApiLsI'));
import { act, cleanup, renderHook } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';

jest.mock('../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() } }));
import api from '../../services/api';
import { schedulingApi, type SessionType } from '../../api/schedulingApi';
import { useCoachAppointmentTypes } from '../useCalendar';
import { useCreateSessionType } from '../useScheduling';

const net = api as unknown as Record<'get' | 'post', jest.Mock>;
const type = (id: string) => ({ id, coach_id: 'coach-1', name: id, duration_minutes: 30, is_welcome: false, archived_at: null }) as SessionType;
const KEY = ['scheduling', 'sessionTypes', 'coach-1', 'all'];
let qc: QueryClient;
beforeEach(() => { jest.clearAllMocks(); qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } }); net.post.mockResolvedValue({ data: type('new') }); });
afterEach(async () => { await cleanup(); qc.clear(); });
const settle = () => act(async () => { for (let i = 0; i < 20; i++) await new Promise((done) => setTimeout(done, 0)); });
const open = async () => {
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  const page = await renderHook(() => ({ list: useCoachAppointmentTypes('coach-1'), add: useCreateSessionType() }), { wrapper });
  await settle();
  return { ids: () => page.result.current.list.data?.map((t) => t.id), save: async () => { await act(async () => { page.result.current.add.mutate({ name: 'new', duration_minutes: 30 }); }); await settle(); } };
};

it('C2: a type saved while the first read of the list still runs stands at once: the older answer never lands over it', async () => {
  let old: (answer: { data: SessionType[] }) => void = () => undefined;
  net.get.mockImplementationOnce(() => new Promise((done) => { old = done; })).mockResolvedValue({ data: [type('new')] });
  const page = await open();
  await page.save();
  expect(page.ids()).toEqual(['new']);
  await act(async () => old({ data: [] }));
  await settle();
  expect(page.ids()).toEqual(['new']);
});

it('C3: the saved type stands in a kept list, and that list is as old as it was', async () => {
  const kept = Date.now() - 86_400_000;
  qc.setQueryData(KEY, [type('old')], { updatedAt: kept });
  net.get.mockRejectedValue(new Error('no signal'));
  const page = await open();
  await page.save();
  expect([page.ids(), qc.getQueryState(KEY)?.dataUpdatedAt]).toEqual([['old', 'new'], kept]);
});

it('N3: where no list was ever read, a saved type makes none: a list of one would hide the others', async () => {
  net.get.mockRejectedValue(new Error('no signal'));
  const page = await open();
  await page.save();
  expect([page.ids(), qc.getQueryData(KEY)]).toEqual([undefined, undefined]);
});

describe('N1: an answer that is no list, as the sign-in page of a network, is a failed read', () => {
  it.each<[string, () => Promise<unknown>]>([
    ['the weekly hours', () => schedulingApi.getAvailability('coach-1')], ['the appointment types', () => schedulingApi.listSessionTypes('coach-1')],
    ['every appointment type', () => schedulingApi.listSessionTypes('coach-1', { includeArchived: true })], ['the booking options', () => schedulingApi.getMyBookingOptions()], ['the days off', () => schedulingApi.listMyAvailabilityOverrides({ from: '2026-12-23', to: '2027-06-21' })],
  ])('%s', async (_name, read) => {
    for (const data of ['<html>Sign in to this network</html>', {}, null, undefined]) {
      net.get.mockResolvedValue({ data });
      await expect(read()).rejects.toThrow('held no data');
    }
  });
  it('and a save of the hours that was answered so is not called saved', async () => {
    net.post.mockResolvedValue({ data: '<html>' });
    await expect(schedulingApi.setAvailability('coach-1', { windows: [] })).rejects.toThrow('held no data');
  });
});
