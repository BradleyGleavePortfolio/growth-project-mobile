/**
 * FIRST-WEEK-M: the calendar's week. Row 9: the seven days stand side by side at any text size, none off the page.
 * Row 19: a calendar that could not load says so without loading bars under it. Row 20: a ready program's workout has the
 * name that Home and Train give it. DEVICE-MENDS-M: the week says the month of the day that is picked.
 */
import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { cleanup, fireEvent, render } from '@testing-library/react-native';
import type { ClientWorkoutAssignmentWithPlan } from '../../../../api/workoutBuilderApi';
import type { ApiWorkoutSession } from '../../../../hooks/useApi';
import { addDays, getLocalWeekStart, getTodayString } from '../../../../utils/date';
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn() }), useFocusEffect: jest.fn(),
}));
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, clientHomeRings: true, clientTrainV2: true } };
});
jest.mock('../../../../services/api', () => ({ __esModule: true, default: {}, checkInsApi: {}, workoutApi: {} }));
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: { softImpact: jest.fn(), selection: jest.fn(), error: jest.fn() } }));
import { CalendarWeekPage, type CalendarWeekData } from '../CalendarWeekScreen';
import { WEEK_COPY as c } from '../calendarWeekCopy';

const today = getTodayString();
const NAME = 'Week 1 · Steady Foundations · Session A';
const base: CalendarWeekData = { coaches: [], sessions: [], workouts: [], checkIns: [], loading: false, failed: false, refreshing: false, offline: false, hasData: true, coachless: true };
const page = (data: Partial<CalendarWeekData> = {}) => render(
  <SafeAreaProvider initialMetrics={{ insets: { top: 24, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 360, height: 780 } }}>
    <CalendarWeekPage data={{ ...base, ...data }} onRefresh={jest.fn()} onSession={jest.fn()} onBook={jest.fn()} />
  </SafeAreaProvider>);
const window = (width: number, fontScale: number) => { const size = { width, height: 780, scale: 3, fontScale }; Dimensions.set({ window: size, screen: size }); return size; };
afterEach(async () => { await cleanup(); window(393, 1); });

it.each([320, 360, 393, 412].flatMap((width) => [1, 1.3, 2].map((f) => [width, f] as const)))('at %i wide and text of %f all seven days are on the page, side by side', async (width, fontScale) => {
  const size = window(width, fontScale);
  const v = await page();
  const all = onPhone([v.toJSON() as unknown as Part], size);
  const days = Array.from({ length: 7 }, (_, i) => all.find(({ part }) => part.props.testID === `week-day-${addDays(getLocalWeekStart(), i)}`)!);
  const inside = (part: Part): Part[] => [part, ...(part.children ?? []).flatMap((child) => (typeof child === 'string' ? [] : inside(child as Part)))];
  days.forEach((day, i) => {
    expect(day.x).toBeGreaterThanOrEqual(i ? days[i - 1].x + days[i - 1].width - 0.5 : 0);
    expect(day.x + day.width).toBeLessThanOrEqual(width);
    expect(day.height).toBeGreaterThanOrEqual(44);
    const words = all.filter(({ part }) => part.type === 'Text' && inside(day.part).includes(part));
    expect(words).toHaveLength(2);
    for (const one of words) expect([one.x >= day.x - 0.5, one.x + one.width <= day.x + day.width + 0.5]).toEqual([true, true]);
  });
});

it('the chosen day stands in a round circle at every text size', async () => {
  for (const f of [1, 1.3, 2]) {
    window(360, f);
    const v = await page();
    const circle = StyleSheet.flatten(v.getByTestId(`week-day-circle-${today}`).props.style) as { minWidth: number; minHeight: number; borderRadius: number };
    expect(circle.minWidth).toBe(circle.minHeight);
    expect(circle.minWidth).toBeLessThanOrEqual((360 - 48) / 7);
    expect(circle.borderRadius).toBe(circle.minWidth / 2);
    await v.unmount();
  }
});

it('a calendar that could not load says so, with no loading bars under it', async () => {
  const v = await page({ failed: true, loading: true, hasData: false });
  expect(v.getByText(c['C4-S-130'])).toBeTruthy();
  expect(v.queryByTestId('week-loading')).toBeNull();
  await v.rerender(<CalendarWeekPage data={{ ...base, loading: true, hasData: false }} onRefresh={jest.fn()} onSession={jest.fn()} onBook={jest.fn()} />);
  expect(v.getByTestId('week-loading')).toBeTruthy();
});

it('a ready program\'s workout, planned or saved, has the name that Home and Train give it', async () => {
  const workout = { id: 'w', scheduled_for: `${today}T12:00:00`, completed_at: null, workout_plan: { name: NAME }, snapshot: { plan_name: NAME } } as ClientWorkoutAssignmentWithPlan;
  const log = { id: 'l', user_id: 'me', date: `${today}T00:00:00.000Z`, workout_name: NAME.replace('A', 'B'), exercises: [], created_at: `${today}T18:00:00.000Z` } as unknown as ApiWorkoutSession;
  const own = { ...workout, id: 'own', workout_plan: { name: 'Legs · by Sam' }, snapshot: { plan_name: 'Legs · by Sam' } } as ClientWorkoutAssignmentWithPlan;
  const v = await page({ workouts: [workout, own], logs: [log] });
  expect(v.getByText('Session A')).toBeTruthy();
  expect(v.getByText('Legs · by Sam')).toBeTruthy();
  expect(v.getByTestId('week-workout-w').props.accessibilityLabel).toBe('Session A, Planned');
  expect(v.queryByText(/Steady Foundations/)).toBeNull();
});

it('over a week of two months stands the month of the picked day, not of its Monday', async () => {
  jest.useFakeTimers({ now: new Date(2027, 0, 2, 12), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
  try {
    const v = await page();
    expect(v.getByText('January 2027')).toBeTruthy();
    expect(v.queryByText('December 2026')).toBeNull();
    await fireEvent.press(v.getByTestId('week-day-2026-12-31'));
    expect(v.getByText('December 2026')).toBeTruthy();
    await fireEvent.press(v.getByTestId('week-day-2027-01-01'));
    expect(v.getByText('January 2027')).toBeTruthy();
  } finally { jest.useRealTimers(); }
});

it('the day headings stand in the app\'s letters on every phone: Android has no slanted file of them', async () => {
  const v = await page();
  const heading = StyleSheet.flatten(v.getByText(/ · Today$/).props.style) as { fontFamily: string; fontStyle?: string };
  expect([heading.fontFamily, heading.fontStyle]).toEqual(['CormorantGaramond_500Medium', undefined]);
});
