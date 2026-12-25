/** LS: Habits and check-in open in Home and in You at once: the real page twice, over the app's own hooks. */
import React from 'react';
import { AccessibilityInfo, Alert } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockHabits = [{ id: 'h1', name: 'Walk', target_value: 1, unit: 'times', logs: [] as { completed: boolean; date: string }[] }];
let mockLogs: { habit_id: string; completed: boolean; value: number }[] = [];
let mockRow: Record<string, unknown> | null = null;
const mockPosted: Record<string, unknown>[] = [];
const mockLogged: Record<string, unknown>[] = [];
jest.mock('../../../services/api', () => ({
  habitsApi: {
    getAll: jest.fn(async () => ({ data: mockHabits })), getLogs: jest.fn(async () => ({ data: mockLogs })),
    logHabit: jest.fn(async (id: string, body: { completed: boolean; value: number }) => { mockLogged.push(body); mockLogs = [{ habit_id: id, completed: body.completed, value: body.value }]; return { data: {} }; }), create: jest.fn(), delete: jest.fn(),
  },
  checkInsApi: {
    list: jest.fn(async () => ({ data: mockRow ? [mockRow] : [] })),
    save: jest.fn(async (body: Record<string, unknown>) => { mockPosted.push(JSON.parse(JSON.stringify(body))); mockRow = { ...(mockRow ?? {}), ...JSON.parse(JSON.stringify(body)) }; return { data: mockRow }; }),
  },
}));
jest.mock('../../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, status: 'active', checking: false, confirmedActive: true, refreshEntitlement: jest.fn(), openPlans: jest.fn() }),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1', role: 'student', firstName: 'Jordan', coach_id: 'coach-1' }) }));
jest.mock('../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [], isLoading: false }) }));
jest.mock('../../../config/featureFlags', () => ({ featureFlags: { habitsRing: false, romanChat: false } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
import HabitsScreen from '../HabitsScreen';
const LINE = "worth noting";
const all = { includeHiddenElements: true };
let client: QueryClient;
beforeEach(() => {
  mockLogs = []; mockRow = null; mockPosted.length = 0; mockLogged.length = 0;
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
});
afterEach(() => { client.clear(); jest.restoreAllMocks(); });
const two = (tab: 'habits' | 'checkin') => render(<QueryClientProvider client={client}><HabitsScreen initialTab={tab} /><HabitsScreen initialTab={tab} /></QueryClientProvider>);

it('F1 half a line typed in Home; a check-in saved in You: the half line stands, and saving it keeps what You saved', async () => {
  const v = await two('checkin');
  await waitFor(() => expect(v.getAllByTestId('checkin-save')).toHaveLength(2));
  const line = (i: number) => v.getAllByLabelText(/worth noting/i, all)[i];
  await fireEvent.changeText(line(0), 'Slept bad');
  expect(line(1).props.value).toBe('');
  await fireEvent.changeText(line(1), 'Long day');
  await act(async () => { fireEvent.press(v.getAllByTestId('checkin-save')[1]); });
  await waitFor(() => expect(mockPosted).toHaveLength(1));
  expect([0, 1].map((i) => line(i).props.value)).toEqual(['Slept bad', 'Long day']);
  await act(async () => { fireEvent.press(v.getAllByTestId('checkin-save')[0]); });
  await waitFor(() => expect(mockPosted).toHaveLength(2));
  await waitFor(() => expect([0, 1].map((i) => line(i).props.value)).toEqual(['Slept bad', 'Slept bad']));
});
it('F2 a habit ticked in You reads as done in Home, and a tap there takes it back, never a second tick', async () => {
  const v = await two('habits');
  await waitFor(() => expect(v.getAllByText('Walk')).toHaveLength(2));
  await act(async () => { fireEvent.press(v.getAllByText('Walk')[1]); });
  await waitFor(() => expect(v.getAllByTestId('habits-summary').map((t) => t.props.children)).toEqual(['Done for today.', 'Done for today.']));
  await act(async () => { fireEvent.press(v.getAllByText('Walk')[0]); });
  await waitFor(() => expect(mockLogged.map((l) => l.completed)).toEqual([true, false]));
});
