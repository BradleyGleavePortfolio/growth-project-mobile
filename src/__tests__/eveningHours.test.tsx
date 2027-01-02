/**
 * @jest-environment ./src/__tests__/helpers/profileDateZones.cjs
 *
 * EVENING-M: after 4 pm on the Pacific coast it is tomorrow in UTC. What a person sees stays on the phone's own day, in the
 * evening, after midnight, on the last day of a month, on the day the clocks change, and east of Greenwich.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import HomeTiles from '../components/home/rings/HomeTiles';
import ActivityBars from '../screens/client/wearables/cards/ActivityBars';
import { isNewThisWeek } from '../utils/coach/clientLookup';
import { peekJoinedLine } from '../utils/coach/clientPeek';
import { joinedLine, type RosterClient } from '../utils/coach/clientRoster';

declare const setZone: (zone: string) => void;

let mockFitness: unknown;
jest.mock('../hooks/useWearableSamples', () => ({ useWearableSamples: () => ({ data: mockFitness, isSuccess: true, refetch: jest.fn() }) }));
jest.mock('../hooks/useApi', () => ({
  useHabits: () => ({ data: [], refetch: jest.fn() }),
  useHabitLogs: () => ({ data: [], refetch: jest.fn() }),
}));
jest.mock('../hooks/useRefreshOnOpen', () => ({ useRefreshOnOpen: jest.fn() }));
jest.mock('../hooks/useSettings', () => ({ useSettings: () => ({ settings: { unit: 'lbs', waterGoalOz: 64 }, loaded: true }) }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1' }) }));
jest.mock('../components/home/rings/useLatestFast', () => ({ useLatestFast: () => ({ rows: [], refetch: jest.fn() }) }));
jest.mock('../screens/client/progress/weightReads', () => ({
  useOneWeightAtHome: () => ({ line: [], whole: true, typed: undefined, askTyped: jest.fn(), again: jest.fn() }),
}));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('../theme/ThemeProvider', () => {
  const tokens = jest.requireActual('../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', colors: tokens.colors, semanticColors: tokens.lightTokens }) };
});

const HOUR = 3_600_000;
type Walk = [at: Date, steps: number];
/** As the server answers: the hours the phone sent, and their sums by the UTC day they begin on. */
const stepsOf = (walks: Walk[]) => {
  const sums = new Map<string, number>();
  for (const [at, n] of walks) sums.set(at.toISOString().slice(0, 10), (sums.get(at.toISOString().slice(0, 10)) ?? 0) + n);
  return { series: [{
    metric: 'STEPS', unit: 'count', provider_used: 'APPLE_HEALTHKIT', sample_count: walks.length,
    samples: walks.map(([at, value]) => ({ start_at: at.toISOString(), end_at: new Date(+at + HOUR).toISOString(), value, provider: 'APPLE_HEALTHKIT' })),
    buckets: [...sums].map(([day, agg]) => ({ bucket_start: `${day}T00:00:00.000Z`, bucket_end: `${day}T23:59:59.999Z`, agg, count: 1 })),
  }] };
};

const LA = 'America/Los_Angeles';
const BERLIN = 'Europe/Berlin';
// [the zone, the phone's clock, the walks by that clock, the steps of today, the day they are of]
const CLOCKS: [string, number[], [number[], number][], string, string][] = [
  [LA, [2027, 0, 31, 18, 0], [[[2027, 0, 30, 20], 900], [[2027, 0, 31, 9], 3000], [[2027, 0, 31, 17], 1200]], '4,200', 'Sun, Jan 31'],
  [LA, [2027, 2, 14, 23, 30], [[[2027, 2, 13, 20], 900], [[2027, 2, 14, 9], 3000], [[2027, 2, 14, 22], 1200]], '4,200', 'Sun, Mar 14'],
  [LA, [2027, 1, 1, 1, 0], [[[2027, 0, 31, 20], 900], [[2027, 1, 1, 0], 150]], '150', 'Mon, Feb 1'],
  [BERLIN, [2027, 1, 1, 0, 30], [[[2027, 0, 31, 20], 900], [[2027, 1, 1, 0], 150]], '150', 'Mon, Feb 1'],
];

beforeEach(() => jest.useFakeTimers({ advanceTimers: true }));
afterEach(() => jest.useRealTimers());

const at = (parts: number[]) => new Date(...(parts as [number, number, number, number]));

it.each(CLOCKS)('%s %j: the steps of a day are those of the phone\'s day, on Home and in the coach\'s file', async (zone, clock, walks, steps, day) => {
  setZone(zone);
  jest.setSystemTime(at(clock));
  const data = stepsOf(walks.map(([when, n]): Walk => [at(when), n]));
  mockFitness = data;
  const home = await render(
    <QueryClientProvider client={new QueryClient()}>
      <HomeTiles day={{ ready: true, simple: false, waterOz: 0 }} checkIn={null} refreshing={false} noSource={false}
        sleep={{ value: '—', small: '', sub: '', progress: null, source: 'unknown' as const }} />
    </QueryClientProvider>,
  );
  expect(home.getByLabelText(new RegExp(`^Steps, ${steps},`))).toBeTruthy();
  await home.unmount();
  const coach = await render(<ActivityBars data={data as never} />);
  expect(coach.getByText(`${steps} steps`)).toBeTruthy();
  expect(coach.getByText(day)).toBeTruthy();
});

it.each([
  [LA, [2027, 0, 31, 18, 0], 'Jan 31', [2027, 1, 7, 9]],
  [LA, [2027, 2, 14, 23, 30], 'Mar 14', [2027, 2, 21, 9]],
  [BERLIN, [2027, 1, 1, 0, 30], 'Feb 1', [2027, 1, 8, 9]],
])('%s %j: a client joined on the day the coach\'s phone had then, and is new for seven days from it', (zone, joined, day, weekLater) => {
  setZone(zone);
  const client = { id: 'c', status: 'active', createdAt: at(joined).toISOString() } as RosterClient;
  expect(joinedLine(client)).toBe(`Joined ${day}`);
  expect(peekJoinedLine(client)).toBe(`Active, joined ${day}`);
  expect(isNewThisWeek(client, new Date(+at(weekLater) - 24 * HOUR))).toBe(true);
  expect(isNewThisWeek(client, at(weekLater))).toBe(false);
});
