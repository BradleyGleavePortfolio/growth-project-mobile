/**
 * @jest-environment ./src/__tests__/helpers/profileDateZones.cjs
 *
 * SMALL-TRUTHS-5-M, point 1: the day a payout lands is the bank's day wherever the coach is. Stripe names that day as
 * midnight UTC and the server passes it on so ("2026-10-16T00:00:00.000Z"), which in the Americas is still the evening
 * before. The words of Home, and the real Money page, in five time zones.
 */
import React from 'react';
import { act, render, screen } from '@testing-library/react-native';

const mockGet = jest.fn();
jest.mock('../services/api', () => ({ __esModule: true, default: { get: (url: string) => mockGet(url), post: jest.fn() } }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../hooks/useAIBudget', () => ({ useAIBudget: () => ({ data: undefined, error: null, isFetching: false, refetch: async () => undefined }) }));
jest.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }) }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, getState: () => ({ index: 1, routes: [] }), getParent: () => undefined }),
  useIsFocused: () => true,
  useFocusEffect: (run: () => void) => jest.requireActual('react').useEffect(() => run(), [run]),
}));

import { featureFlags } from '../config/featureFlags';
import MoneyScreen from '../screens/coach/money/MoneyScreen';
import { payoutWords } from '../screens/coach/command-center/coachHomeCopy';

const setZone = (globalThis as unknown as { setZone: (zone: string) => void }).setZone;
const ZONES = ['Pacific/Honolulu', 'America/Los_Angeles', 'America/New_York', 'Europe/London', 'Pacific/Auckland'];
const says = (arrivalDate: string | null, now: Date) => payoutWords(
  { id: 'po', amountCents: 9480, currency: 'usd', status: 'in_transit', rawStatus: 'in_transit', arrivalDate, createdAt: null, failureMessage: null } as Parameters<typeof payoutWords>[0], now);
/** The day as the server sends it. */
const day = (iso: string) => `${iso}T00:00:00.000Z`;
const FRIDAY = day('2026-10-16');
afterEach(() => setZone('UTC'));

describe.each(ZONES)('%s', (zone) => {
  beforeEach(() => setZone(zone));

  it.each<[string, [date: number, hour: number, minute: number], string]>([
    ['one minute into the day', [16, 0, 1], 'lands today'], ['one minute before its end', [16, 23, 59], 'lands today'],
    ['the first minute of the day before', [15, 0, 1], 'lands tomorrow'], ['the last minute of the day before', [15, 23, 59], 'lands tomorrow'],
    ['two days before', [14, 12, 0], 'lands Friday'], ['a week before', [9, 12, 0], 'lands Oct 16'],
  ])('Home, %s: the words are true for the day of the coach', (_when, now, words) => {
    expect(says(FRIDAY, new Date(2026, 9, ...now))).toBe(words);
  });

  it('Home: the first and the last day of a month and of the year', () => {
    const now = new Date(2026, 9, 5, 12);
    expect(['2026-10-31', '2026-11-01', '2026-12-31', '2027-01-01'].map((iso) => says(day(iso), now))).toEqual(['lands Oct 31', 'lands Nov 1', 'lands Dec 31', 'lands Jan 1']);
  });

  it('Home: a value with a time of day stays a moment, in the day of the phone; none is on its way', () => {
    const noon = new Date(2026, 9, 1, 12);
    const moment = new Date(2026, 9, 20, 12, 30);
    expect([says(moment.toISOString(), noon), says(null, noon), says('soon', noon)]).toEqual(['lands Oct 20', 'on its way', 'on its way']);
  });

  it('Money: the next payout, the rows, what is spoken and the line on the last one name the day of the bank', async () => {
    const flag = jest.replaceProperty(featureFlags, 'romanChat', true);
    const po = (id: string, amount: number, status: string, arrival: string) => ({ id, amount, currency: 'usd', status, arrival_date: day(arrival), created_at: day('2026-09-28'), description: null });
    mockGet.mockImplementation(async (url: string) => {
      if (url === '/coach/connect/payouts') return { data: [po('a', 94.8, 'in_transit', '2026-11-01'), po('b', 50, 'paid', '2026-10-01')] };
      if (url === '/coach/connect/status') return { data: { account_id: 'acct_1', state: 'active', charges_enabled: true, payouts_enabled: true } };
      throw Object.assign(new Error('Request failed'), { response: { status: 404, data: {} } });
    });
    await render(<MoneyScreen />);
    await act(async () => undefined);
    expect(await screen.findByText('Expected in your bank on Nov 1')).toBeTruthy();
    expect(screen.getByLabelText('$94.80, On the way to your bank, Nov 1')).toBeTruthy();
    expect(screen.getByLabelText('$50.00, In your bank, Oct 1')).toBeTruthy();
    expect([screen.getAllByText('Nov 1').length, screen.getAllByText('Oct 1').length]).toEqual([1, 1]);
    expect(screen.getByText('Your last payout of $50.00 was sent on Oct 1.')).toBeTruthy();
    flag.restore();
  });
});
