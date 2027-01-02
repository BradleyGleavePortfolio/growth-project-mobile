/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * THIRTY-DAYS: the coach's row on Home, the list and one client's page. The server is a mock that answers as backend
 * src/coach/first-days.controller.ts does. Fictional people.
 */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import type { ClientFirstDays, FirstDays, FirstDaysRow as Row } from '../../../../api/firstDaysApi';
import { allThirty, firstDaysPage, GOAL, week } from '../../../../testSupport/firstDaysPages';

const mockNav = { navigate: jest.fn(), goBack: jest.fn(), addListener: jest.fn(() => () => undefined), getParent: jest.fn(), getState: jest.fn() };
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNav, useRoute: () => ({ params: { clientId: 'c1', clientName: 'Margaret Ellison' } }), useFocusEffect: jest.fn() }));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn() } }));
const mockOpenChat = jest.fn();
jest.mock('../../../../navigation/coachInbox', () => ({ openInboxChat: (...a: unknown[]) => mockOpenChat(...a) }));

import api from '../../../../services/api';
import { queryClient } from '../../../../services/queryClient';
import { FirstDaysRow } from '../../home-v11/FirstDaysRow';
import CoachFirstDaysScreen from '../CoachFirstDaysScreen';
import FirstDaysClientScreen from '../FirstDaysClientScreen';

const get = (api as unknown as { get: jest.Mock }).get;
const refusal = (status: number) => Object.assign(new Error('refused'), { response: { status } });
const show = async (ui: React.ReactElement) => {
  await render(ui);
  await act(async () => { await Promise.resolve(); });
};
const row = (id: string, name: string, day: number, over: Partial<Row> = {}): Row => ({
  client: { id, name }, day, done: false, from: '2027-01-04', to: '2027-02-02', workouts: { done: 3, due: 3, planned: 9 }, food: { days: 10, of: 11 }, scans: { first: true, second: false }, ...over,
});
const serveClient = (page: FirstDays | null, goal: string | null = 'fat_loss') =>
  get.mockResolvedValue({ data: { client: { id: 'c1', name: 'Margaret Ellison' }, first_days: page && { ...page, goal_at_sign_up: goal } } satisfies ClientFirstDays });
const all = { includeHiddenElements: true };

beforeEach(() => { jest.clearAllMocks(); queryClient.clear(); });
afterEach(async () => { await cleanup(); });

describe("the row on the coach's Home", () => {
  it('leads to the list, and Back leads Home again', async () => {
    get.mockResolvedValue({ data: { clients: [row('c2', 'Lena Fischer', 30, { done: true }), row('c1', 'Margaret Ellison', 12)] } });
    await show(<FirstDaysRow focused pulled={false} />);
    await fireEvent.press(await screen.findByLabelText('First 30 days, 2 clients, 1 done'));
    expect(mockNav.navigate).toHaveBeenCalledWith('ClientsStack', { screen: 'FirstDays', params: { from: 'home' }, initial: false });
  });

  it.each([['a server that does not know the address', () => Promise.reject(refusal(404))], ['nobody in them', () => Promise.resolve({ data: { clients: [] } })]])('is not there with %s', async (_name, answer) => {
    get.mockImplementation(answer);
    await show(<FirstDaysRow focused pulled={false} />);
    expect(get).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('home-row-first-days')).toBeNull();
  });
});

it('the list: who is done first, then who is on the way, and what is not shared', async () => {
  get.mockResolvedValue({ data: { clients: [row('c2', 'Lena Fischer', 30, { done: true, scans: { first: true, second: true } }), row('c3', 'Dana Brooks', 16, { workouts: { done: 2, due: 6, planned: 12 }, food: null, scans: { first: false, second: false } })] } });
  await show(<CoachFirstDaysScreen navigation={mockNav} route={{}} />);
  expect(await screen.findByText('2 clients, the furthest along first')).toBeTruthy();
  for (const words of ['30 days done', 'On their way', 'Both scans typed in', 'Food: not shared with you', 'No scan yet']) expect(screen.getByText(words)).toBeTruthy();
  await fireEvent.press(screen.getByTestId('first-days-row-c3'));
  expect(mockNav.navigate).toHaveBeenLastCalledWith('FirstDaysClient', { clientId: 'c3', clientName: 'Dana Brooks' });
});

describe('one client', () => {
  it('on the way: the newest week first, and a message to them', async () => {
    serveClient(firstDaysPage());
    await show(<FirstDaysClientScreen />);
    expect(await screen.findByText('Day 12. Goal from the sign-up: lose body fat')).toBeTruthy();
    expect(screen.getAllByTestId(/^first-days-week-/).map((w) => w.props.testID)).toEqual(['first-days-week-2', 'first-days-week-1']);
    for (const words of ['Week 2, so far', 'Jan 11 to 14', 'Workouts: 1 of 1. Today: Session B.', 'Food: 6 of 7 days, nothing on Sunday', '38.2% body fat, 104 lb lean mass\nTyped in by Margaret.']) expect(screen.getByText(words)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Message Margaret'));
    expect(mockOpenChat).toHaveBeenCalledWith(mockNav, 'c1', 'Margaret Ellison');
  });

  it('all 30 days: the numbers, no verdict, and the decision is the coach’s', async () => {
    serveClient(allThirty());
    await show(<FirstDaysClientScreen />);
    expect(await screen.findByText('All 30 days, January 4 to February 2')).toBeTruthy();
    expect(screen.getByText('The app only counts what was logged and typed in. What follows from it is your decision.')).toBeTruthy();
    expect(screen.getByLabelText('Calories 1,780, Protein 128, Carbs 182, Fat 60')).toBeTruthy();
    expect(screen.getAllByText(/Workouts: 2 of 2, food: 6 of 7 days, nothing on Sunday/, all)).toHaveLength(1);
    expect(screen.getByText('Goal')).toBeTruthy();
    expect(screen.queryByText(/qualif|eligib|goal met|owed|you must/i, all)).toBeNull();
    await fireEvent.press(screen.getByTestId('first-days-package'));
    expect(mockNav.navigate).toHaveBeenLastCalledWith('PackageWords', { name: 'Twelve weeks', words: 'Your workouts, meals and check-ins.\n\nRefunds: ask me within 7 days.', coach: true });
    await fireEvent.press(screen.getByTestId('first-days-payments'));
    expect(mockNav.navigate).toHaveBeenLastCalledWith('ClientPayments', { clientId: 'c1', clientName: 'Margaret Ellison' });
  });

  it('a goal changed on the way: each week stands beside its own', async () => {
    serveClient(allThirty({ weeks: [week(1, { goal: { ...GOAL, calories: 2000 } }), week(2)] }));
    await show(<FirstDaysClientScreen />);
    expect(await screen.findByText('Goal on day 30')).toBeTruthy();
    expect(screen.getAllByText('Goal that week')).toHaveLength(1);
    expect(screen.getByLabelText('Calories 2,000, Protein 133, Carbs 190, Fat 61')).toBeTruthy();
  });

  it('what is not shared is said, and no scan is guessed at', async () => {
    serveClient(firstDaysPage({ shares: { workouts: true, food: false, weight: false }, food: null, scans: null, weeks: [week(1, { food: null })] }));
    await show(<FirstDaysClientScreen />);
    expect(await screen.findByText('Food: Margaret does not share it with you')).toBeTruthy();
    expect(screen.getByText('Margaret does not share weigh-ins with you, so no body scan shows here.')).toBeTruthy();
    expect(screen.queryByTestId('first-days-first-scan')).toBeNull();
  });

  it('a client who is not this coach’s any more: nothing of the page is shown', async () => {
    serveClient(firstDaysPage());
    await show(<FirstDaysClientScreen />);
    await screen.findByText('Week 1');
    get.mockRejectedValue(refusal(404));
    await act(async () => { void queryClient.invalidateQueries({ queryKey: ['coach', 'first-days', 'c1'] }); await Promise.resolve(); });
    expect(await screen.findByText('This page is not open to you for Margaret Ellison now.')).toBeTruthy();
    expect(screen.queryByText('Week 1')).toBeNull();
  });
});
