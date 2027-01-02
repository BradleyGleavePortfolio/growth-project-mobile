/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * THIRTY-DAYS: Home's card, the client's page, the scan and the package's own words. The pages are the real ones, the server is a
 * mock that answers as backend src/coach/first-days.service.ts does. Fictional numbers.
 */
import React from 'react';
import { Alert } from 'react-native';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { allThirty, firstDaysPage, week } from '../../../../testSupport/firstDaysPages';

const mockNav = { navigate: jest.fn(), goBack: jest.fn() };
let mockParams: object = {};
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNav, useRoute: () => ({ params: mockParams }), useFocusEffect: jest.fn() }));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), put: jest.fn(), delete: jest.fn() }, fastingApi: { getHistory: jest.fn() } }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', coach_id: 'k1' }) }));

import api, { fastingApi } from '../../../../services/api';
import { queryClient } from '../../../../services/queryClient';
import { useClientStore } from '../../../../store/clientStore';
import type { FirstDays } from '../../../../api/firstDaysApi';
import FirstDaysCard from '../../../../components/home/rings/FirstDaysCard';
import FirstDaysScreen from '../FirstDaysScreen';
import FirstDaysScanScreen from '../FirstDaysScanScreen';
import PackageWordsScreen from '../PackageWordsScreen';

const server = api as unknown as { get: jest.Mock; put: jest.Mock; delete: jest.Mock };
const fasts = fastingApi.getHistory as jest.Mock;
const loadDayData = jest.fn(async () => undefined);
const refusal = (status: number, message?: string) => Object.assign(new Error('refused'), { response: { status, data: { message } } });
const serve = (page: FirstDays | null | Error) => server.get.mockImplementation(async (url: string) => {
  if (url === '/v1/clients/me/coach') return { data: { name: 'Sam Carter' } };
  if (page instanceof Error) throw page;
  return { data: { first_days: page } };
});
const show = async (ui: React.ReactElement) => {
  await render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
  await act(async () => { await Promise.resolve(); });
};
const day = (now: string) => jest.useFakeTimers({ now: new Date(now), doNotFake: ['setImmediate', 'queueMicrotask', 'nextTick'] });
/** Every word of the page, seen or spoken. */
const allWords = () => {
  const said: string[] = [];
  const walk = (node: unknown): void => {
    if (typeof node === 'string') said.push(node);
    else if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === 'object') {
      const { props, children } = node as { props?: { accessibilityLabel?: string; accessibilityHint?: string }; children?: unknown };
      said.push(props?.accessibilityLabel ?? '', props?.accessibilityHint ?? '');
      walk(children);
    }
  };
  walk(screen.toJSON());
  return said.join(' | ');
};
/** The big number beside a line is spoken with the line, and hidden as itself. */
const seen = (words: string) => screen.getByText(words, { includeHiddenElements: true });

beforeEach(() => {
  day('2027-01-15T14:00:00Z'); // 9 in the morning
  jest.clearAllMocks();
  queryClient.clear();
  fasts.mockResolvedValue({ data: [] });
  useClientStore.setState({ foodLogs: [], selectedDate: '2027-01-15', hasLoadedDay: true, loadDayData });
});
afterEach(async () => { await cleanup(); jest.useRealTimers(); });

describe("Home's card", () => {
  it('says the day and what was done, and opens the page', async () => {
    serve(firstDaysPage());
    await show(<FirstDaysCard pulled={false} />);
    await fireEvent.press(await screen.findByLabelText('First 30 days. Day 12, 3 workouts, 10 days of food'));
    expect(mockNav.navigate).toHaveBeenCalledWith('FirstDays');
  });

  it('a page of yesterday is not today: with no connection there is no card, and the page says so', async () => {
    queryClient.setQueryData(['first-days', 'u1'], firstDaysPage({ day: 11 }), { updatedAt: Date.parse('2027-01-14T20:00:00Z') });
    serve(refusal(500));
    await show(<FirstDaysCard pulled={false} />);
    expect(screen.queryByTestId('home-first-days')).toBeNull();
    await cleanup();
    await show(<FirstDaysScreen />);
    await act(async () => { await jest.advanceTimersByTimeAsync(20_000); });
    expect(screen.getByTestId('first-days-error')).toBeTruthy();
    expect(screen.queryByText('Day 11')).toBeNull();
  });

  it.each([['a server that does not know the address', refusal(404)], ['a package without the switch', null]])('is not there with %s', async (_name, answer) => {
    serve(answer);
    await show(<FirstDaysCard pulled={false} />);
    expect(server.get).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('home-first-days')).toBeNull();
  });
});

describe('the page', () => {
  it('day 12: counts, one next step, and the days as dots', async () => {
    serve(firstDaysPage());
    await show(<FirstDaysScreen />);
    await screen.findByText('Day 12');
    for (const words of ['18 to go', '3 of 3', 'All done so far. 9 are planned in your 30 days.', '10 of 11', 'No food added for Sunday, January 10.', 'Week 2, so far', 'First one: January 5.', 'Next one: February 2 or later.', 'Read what it says about refunds. Sam decides.'])
      expect(seen(words)).toBeTruthy();
    expect([screen.getAllByTestId('day-dot-over').length, screen.getAllByTestId('day-dot-today').length, screen.getAllByTestId('day-dot-ahead').length]).toEqual([11, 1, 18]);
    await fireEvent.press(screen.getByLabelText("Start today's workout, Session B"));
    expect(mockNav.navigate).toHaveBeenLastCalledWith('WorkoutAssignmentDetail', { assignmentId: 'a1' });
  });

  it('"Add food for that day" opens Food on that day', async () => {
    serve(firstDaysPage());
    await show(<FirstDaysScreen />);
    await fireEvent.press(await screen.findByTestId('first-days-add-food'));
    expect(loadDayData).toHaveBeenCalledWith('u1', '2027-01-10');
    expect(mockNav.navigate).toHaveBeenLastCalledWith('Log', { screen: 'FoodDay', pop: true });
  });

  it('with the workout done the step is the next meal; while a fast runs it is the coach', async () => {
    const done = { today_workout: { id: 'a1', name: 'Session B', done: true } };
    serve(firstDaysPage(done));
    await show(<FirstDaysScreen />);
    await fireEvent.press(await screen.findByLabelText('Log breakfast'));
    expect(mockNav.navigate).toHaveBeenLastCalledWith('Log', { screen: 'FoodDay', pop: true, params: { meal: 'breakfast' } });
    await cleanup();
    fasts.mockResolvedValue({ data: [{ id: 'f', start_time: '2027-01-15T02:00:00Z', end_time: null, protocol: '16:8' }] });
    await show(<FirstDaysScreen />);
    expect(await screen.findByLabelText('Message Sam')).toBeTruthy();
    expect(screen.queryByLabelText('Log breakfast')).toBeNull();
  });

  it('every week is one tap away', async () => {
    serve(firstDaysPage());
    await show(<FirstDaysScreen />);
    await fireEvent.press(await screen.findByTestId('first-days-every'));
    expect(screen.getByLabelText('Week 1, 1,780 calories, 128 g of protein')).toBeTruthy();
    expect(screen.getByLabelText('Your goal, 1,844 calories, 133 g of protein')).toBeTruthy();
  });

  it('all 30 days: both scans side by side, and the coach to talk to', async () => {
    serve(allThirty());
    await show(<FirstDaysScreen />);
    await screen.findByText('All 30 days');
    for (const words of ['January 4 to February 2', 'Sam sees these numbers too. Talk them over.', '8 of 9', '28 of 30']) expect(seen(words)).toBeTruthy();
    expect(screen.getByLabelText('Body fat, %: 38.2, then 37.1, 1.1 less')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Change the scan of February 2'));
    expect(mockNav.navigate).toHaveBeenLastCalledWith('FirstDaysScan', { which: 'second' });
    await fireEvent.press(screen.getByLabelText('Message Sam'));
    expect(mockNav.navigate).toHaveBeenLastCalledWith('Messages');
  });

  it('never says that the coach sees what is not shared', async () => {
    serve(allThirty({ shares: { workouts: true, food: false, weight: true } }));
    await show(<FirstDaysScreen />);
    expect(await screen.findByText('Talk them over.')).toBeTruthy();
    expect(allWords()).not.toContain('sees these');
  });

  it.each([['day 12', firstDaysPage()], ['all 30 days, a scan that is not better', allThirty()], ['day 1', firstDaysPage({ day: 1, weeks: [week(1, { days: 0, food: { days: 0, of: 0, empty_days: [], average: null } })], food: { days: 0, of: 0 }, workouts: { done: 0, due: 0, planned: 9 }, scans: null })]])('%s: no promise and no verdict', async (_name, page) => {
    serve(page);
    await show(<FirstDaysScreen />);
    await screen.findByTestId('first-days-plan');
    expect(allWords()).not.toMatch(/qualif|eligib|guarantee|money back|you get|you earned|goal met|on track|failed|missed|!/i);
  });

  it('refunds are named only where the coach wrote of them', async () => {
    serve(firstDaysPage({ package: { id: 'p1', name: 'Twelve weeks', description: 'Workouts every week.', purchase_id: 'b1' } }));
    await show(<FirstDaysScreen />);
    await fireEvent.press(await screen.findByLabelText('Your plan. Read what it says.'));
    expect(allWords()).not.toMatch(/refund/i);
    expect(mockNav.navigate).toHaveBeenLastCalledWith('PackageWords', { name: 'Twelve weeks', words: 'Workouts every week.' });
  });

  it('no connection: it says so and tries again', async () => {
    serve(refusal(500));
    await show(<FirstDaysScreen />);
    await act(async () => { await jest.advanceTimersByTimeAsync(20_000); });
    expect(screen.getByText('Your first 30 days did not load. Check the connection and try again.')).toBeTruthy();
    serve(firstDaysPage());
    await fireEvent.press(screen.getByTestId('first-days-error-retry'));
    expect(await screen.findByText('Day 12')).toBeTruthy();
  });
});

describe('the scan', () => {
  const noScan = { first: null, second: null, second_from: '2027-02-02' };
  const open = async (page: FirstDays, which = 'first') => {
    mockParams = { which };
    serve(page);
    await show(<FirstDaysScanScreen />);
    await screen.findByTestId('scan-save');
  };

  it('sends the day and the numbers as typed, once, and nothing else', async () => {
    await open(firstDaysPage({ scans: noScan }));
    await fireEvent.changeText(screen.getByTestId('scan-fat'), '38,2');
    let answer: (r: object) => void = () => undefined;
    server.put.mockReturnValue(new Promise((done) => { answer = done; }));
    await fireEvent.press(screen.getByTestId('scan-save'));
    await fireEvent.press(screen.getByTestId('scan-save'));
    await act(async () => { answer({ data: { first_days: firstDaysPage() } }); });
    expect(server.put.mock.calls).toEqual([['/first-days/scans/first', { day: '2027-01-15', body_fat_pct: 38.2, lean_mass_lb: null }]]);
    expect(mockNav.goBack).toHaveBeenCalledTimes(1);
    // The page it goes back to has the new numbers already.
    expect(queryClient.getQueryData<FirstDays>(['first-days', 'u1'])?.scans?.first?.day).toBe('2027-01-05');
  });

  it('a number that no sheet says is not sent; what the server refuses is said', async () => {
    await open(firstDaysPage({ scans: noScan }));
    await fireEvent.changeText(screen.getByTestId('scan-fat'), '382');
    await fireEvent.press(screen.getByTestId('scan-save'));
    expect(screen.getByText('Body fat is a number from 2 to 75.')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('scan-fat'), '38.2');
    await fireEvent.changeText(screen.getByTestId('scan-lean'), '4');
    await fireEvent.press(screen.getByTestId('scan-save'));
    expect(screen.getByText('Lean mass is a number from 40 to 500 pounds.')).toBeTruthy();
    expect(server.put).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId('scan-lean'), '104');
    server.put.mockRejectedValue(refusal(400, 'The first scan belongs to the start of the 30 days.'));
    await fireEvent.press(screen.getByTestId('scan-save'));
    expect(await screen.findByText('The first scan belongs to the start of the 30 days.')).toBeTruthy();
    expect(mockNav.goBack).not.toHaveBeenCalled();
  });

  it('says who sees the numbers as it is; no scan yet leads to the coach', async () => {
    await open(firstDaysPage({ scans: noScan }));
    expect(screen.getByTestId('scan-kept')).toHaveTextContent('Only the day and these numbers are saved. The scan itself stays with you. Sam sees the numbers. You can change them later.');
    await fireEvent.press(screen.getByTestId('scan-none'));
    expect(mockNav.navigate).toHaveBeenLastCalledWith('Messages');
    await cleanup();
    queryClient.clear();
    await open(firstDaysPage({ scans: noScan, shares: { workouts: true, food: true, weight: false } }));
    expect(screen.getByTestId('scan-kept')).not.toHaveTextContent(/sees/);
  });

  it('one that is there is changed, or taken out after a question', async () => {
    await open(firstDaysPage());
    expect([screen.getByTestId('scan-fat').props.value, screen.getByTestId('scan-lean').props.value]).toEqual(['38.2', '104']);
    expect(screen.getByText('Tuesday, January 5')).toBeTruthy();
    const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await fireEvent.press(screen.getByTestId('scan-remove'));
    expect(server.delete).not.toHaveBeenCalled();
    server.delete.mockResolvedValue({ data: { first_days: firstDaysPage({ scans: noScan }) } });
    await act(async () => { ask.mock.calls[0][2]?.[1].onPress?.(); });
    expect(server.delete).toHaveBeenCalledWith('/first-days/scans/first');
  });
});

it("the package's own words stand as they were written", async () => {
  mockParams = { name: 'Twelve weeks', words: 'Workouts.\n\nRefunds: ask me within 7 days.' };
  await show(<PackageWordsScreen />);
  expect(screen.getByText('Workouts.\n\nRefunds: ask me within 7 days.')).toBeTruthy();
});
