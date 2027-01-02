/**
 * PHONE-FINDS-M: a phone with its animations switched off. A page hears of it a moment after it is drawn, when its fade has
 * begun. The phone then leaves the stopped fade where it was and takes no later value for it, so the weight chart was not
 * there and the bars of Steps stood half faded, for good. Here the fade stops where it began, as on such a phone.
 */
import React from 'react';
import { AccessibilityInfo, Animated, StyleSheet } from 'react-native';
import { act, render } from '@testing-library/react-native';
import WeightTrendChartDark from '../WeightTrendChartDark';
import { WEIGHT_DAY as D } from '../weightTrend';
import WeekStepBars from '../../../screens/client/wearables/cards/WeekStepBars';
import { useReduceMotion } from '../../../screens/client/wearables/components/useReduceMotion';
import WorkoutFinishSummary from '../../../screens/client/active-workout/WorkoutFinishSummary';

jest.mock('../../../hooks/useWorkoutBuilder', () => ({ useMyWorkoutAssignments: () => ({ data: undefined }) }));
jest.mock('../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: undefined }) }));
jest.mock('../../StatusBarBand', () => ({ useStatusBarBand: () => undefined }));

type Node = { props: { style?: unknown }; parent: Node | null };
/** How much of a part is to be seen: its own opacity and that of everything around it. */
const seen = (node: Node | null): number => (node ? Number((StyleSheet.flatten(node.props.style as object) as { opacity?: number } | undefined)?.opacity ?? 1) * seen(node.parent) : 1);

let answer: (off: boolean) => void;
beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  jest.spyOn(Animated, 'timing').mockImplementation((value) => ({
    start: () => undefined, reset: () => undefined, stop: () => { (value as Animated.Value).setValue = () => undefined; },
  }) as unknown as Animated.CompositeAnimation);
});
afterEach(() => jest.restoreAllMocks());

const WEIGHTS = [{ x: D, y: 170 }, { x: 2 * D, y: 169 }, { x: 6 * D, y: 168 }];
const DAYS = [8000, 9100, 4300].map((total, i) => ({ date: new Date(2026, 11, 20 + i), total }));
const Steps = () => <WeekStepBars days={DAYS} goal={8000} reduceMotion={useReduceMotion()} />;
const SUMMARY = { exercises: 1, sets: 3, volume: 900, records: [] };
const SEND_PAGE = {
  assignmentId: 'a', today: '2026-12-22', minutes: 12, sets: 3, volume: 900, lines: [], effort: null, note: '', status: 'open' as const, sentKey: null,
  onEffort: jest.fn(), onNote: jest.fn(), onSend: jest.fn(), onTryAgain: jest.fn(), onBack: jest.fn(),
};

it.each<[string, React.ReactElement, string]>([
  ['the weight chart', <WeightTrendChartDark key="w" data={WEIGHTS} through={6 * D} />, 'weight-latest'],
  ['the bars of Steps', <Steps key="s" />, 'week-step-today'],
  ['the summary of a workout', <WorkoutFinishSummary key="f" summary={SUMMARY} styles={{} as never} historyState="loaded" elapsed="12:00" />, 'workout-finish-summary'],
])('%s stands there whole once the phone says that animations are off', async (_what, page, part) => {
  const view = await render(page);
  const drawn = () => view.getByTestId(part, { includeHiddenElements: true }) as unknown as Node;
  expect(seen(drawn())).toBe(0); // the fade has begun
  await act(async () => { answer(true); });
  expect(seen(drawn())).toBe(1);
});

it.each<[string, React.ReactElement, string]>([
  ['the weight chart', <WeightTrendChartDark key="w" data={WEIGHTS} through={6 * D} />, 'weight-latest'],
  ['the bars of Steps', <Steps key="s" />, 'week-step-today'],
  ['the summary of a workout', <WorkoutFinishSummary key="f" summary={SUMMARY} styles={{} as never} historyState="loaded" elapsed="12:00" />, 'workout-finish-summary'],
  ['the summary with Send', <WorkoutFinishSummary key="c" summary={SUMMARY} styles={{} as never} historyState="loaded" elapsed="12:00" c5={SEND_PAGE} />, 'send-to-coach'],
])('%s is drawn anew for it: a view that has faded keeps on the phone what the fade gave it', async (_what, page, part) => {
  const view = await render(page);
  const faded = view.getByTestId(part, { includeHiddenElements: true });
  await act(async () => { answer(true); });
  expect(view.getByTestId(part, { includeHiddenElements: true }) === faded).toBe(false);
});
