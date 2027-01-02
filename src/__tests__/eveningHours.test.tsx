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
import { formatTimeAgo } from '../screens/client/CommunityScreen';
import { formatUnlockAt } from '../screens/client/deliverables/dropRow';
import ActivityBars from '../screens/client/wearables/cards/ActivityBars';
import FitnessTrendCard from '../screens/client/wearables/cards/FitnessTrendCard';
import MetricDetailScreen from '../screens/client/wearables/MetricDetailScreen';
import { inboxRowTime } from '../screens/community/CoachCommunityInboxScreen';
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
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), setParams: jest.fn(), canGoBack: () => false }),
  useRoute: () => ({ params: { metric: 'RESTING_HEART_RATE_BPM', bucket: 'SLEEP_RECOVERY' } }),
}));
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
  // The trend below the bars, in the same file, says the same of the same day.
  const trend = await render(<FitnessTrendCard series={data.series[0] as never} metric="STEPS" tone="warm" reduceMotion />);
  expect(trend.getByText(steps)).toBeTruthy();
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

it.each([
  // An evening reading is of that evening, and one just after midnight of the new day, not of the day in Greenwich.
  [LA, [2027, 0, 31, 18, 0], [[[2027, 0, 30, 9], 60], [[2027, 0, 31, 9], 58], [[2027, 0, 31, 17], 56]], 'Down 5% from Jan 30 to Jan 31', 'Sun, Jan 31, 57 bpm'],
  [BERLIN, [2027, 1, 1, 0, 30], [[[2027, 0, 31, 9], 60], [[2027, 1, 1, 0], 57]], 'Down 5% from Jan 31 to Feb 1', 'Mon, Feb 1, 57 bpm'],
] as [string, number[], [number[], number][], string, string][])('%s %j: the days of the resting heart rate page are the phone\'s', async (zone, clock, reads, change, newest) => {
  setZone(zone);
  jest.setSystemTime(at(clock));
  const samples = reads.map(([when, value]) => ({ start_at: at(when).toISOString(), end_at: at(when).toISOString(), value, provider: 'APPLE_HEALTHKIT' }));
  const buckets = [...new Set(samples.map((s) => s.start_at.slice(0, 10)))].map((day) => {
    const of = samples.filter((s) => s.start_at.startsWith(day)).map((s) => s.value);
    return { bucket_start: `${day}T00:00:00.000Z`, bucket_end: '', agg: of.reduce((a, b) => a + b) / of.length, count: of.length };
  });
  mockFitness = { series: [{ metric: 'RESTING_HEART_RATE_BPM', unit: 'bpm', provider_used: 'APPLE_HEALTHKIT', sample_count: samples.length, samples, buckets }] };
  const page = await render(<QueryClientProvider client={new QueryClient()}><MetricDetailScreen /></QueryClientProvider>);
  expect(page.getByText(change)).toBeTruthy();
  expect(page.getAllByLabelText(/, \d+ bpm$/)[0].props.accessibilityLabel).toBe(newest);
});

// Days are counted by the calendar, not in spans of 24 hours: in the evening the day after tomorrow is less than 36 hours away.
it.each([
  [LA, [2027, 0, 29, 18, 0], [2027, 0, 31, 0], 'Unlocks in 2 days'],
  [LA, [2027, 0, 29, 23, 30], [2027, 0, 31, 9], 'Unlocks in 2 days'],
  [LA, [2027, 2, 12, 23, 30], [2027, 2, 14, 9], 'Unlocks in 2 days'],
  [LA, [2027, 0, 31, 1, 0], [2027, 1, 1, 13], 'Unlocks tomorrow'],
  [BERLIN, [2027, 1, 1, 0, 30], [2027, 1, 2, 13], 'Unlocks tomorrow'],
  [LA, [2027, 0, 30, 9, 0], [2027, 0, 30, 10], 'Unlocks in 1 hour'],
])('%s %j: a piece of the plan for %j', (zone, clock, opens, words) => {
  Reflect.deleteProperty(Intl, 'RelativeTimeFormat'); // PHONE-ONLY: a phone's engine has none
  setZone(zone);
  jest.setSystemTime(at(clock));
  expect(formatUnlockAt(at(opens).toISOString())).toBe(words);
});

it.each([
  [LA, [2027, 0, 29, 18], [2027, 0, 31, 9], '2d ago'],
  [LA, [2027, 0, 30, 17], [2027, 0, 31, 18], 'Yesterday'],
  [BERLIN, [2027, 0, 30, 23], [2027, 1, 1, 0, 30], '2d ago'],
])('%s: a win of %j, read %j', (zone, won, clock, words) => {
  setZone(zone);
  expect(formatTimeAgo(at(won).toISOString(), +at(clock))).toBe(words);
});

it('a message of this weekday a week ago has its date in the coach\'s list, never the word of today', () => {
  setZone(LA);
  expect(inboxRowTime(at([2027, 0, 24, 20]).toISOString(), at([2027, 0, 31, 18]))).toBe('Jan 24');
  expect(inboxRowTime(at([2027, 0, 25, 8]).toISOString(), at([2027, 0, 31, 18]))).toBe('Mon');
});
