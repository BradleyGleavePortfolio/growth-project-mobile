/**
 * FIRST-WEEK-M, row 3: the plan page marks the days on which the calendar then holds a workout. The server puts each workout
 * of a ready program on the first session's day plus that workout's day_index.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { PlanRevealScreen } from '../RevealScreens';
import { lightTokens } from '../../../theme/tokens';
import { RESULT } from '../../../lib/consultation/__fixtures__/flowHarness';
import { planWeekdays } from '../../../lib/consultation/copy';
import type { Answers } from '../../../lib/consultation/types';

const mockTokens = lightTokens;
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => ({ semanticColors: mockTokens }) }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({ semanticColors: mockTokens }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { success: jest.fn(), softImpact: jest.fn(), selection: jest.fn() } }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));

const HIDDEN = { includeHiddenElements: true };
const MONDAY = new Date(2027, 0, 4, 9);
const plan = (key: string, days: number, first: string, more: Answers = {}) => render(
  <PlanRevealScreen result={{ ...RESULT, program: { ...RESULT.program, key, days_per_week: days } }} answers={{ C1: first, ...more } as Answers} ctx={{}} now={MONDAY}
    onBack={jest.fn()} onFinish={jest.fn()} />);

it('two days a week from Tuesday: two days are marked, Tuesday and Friday', async () => {
  const r = await plan('steady-foundations', 2, '2027-01-05');
  expect(r.getByTestId('plan-week-line').props.children).toMatch(/^2 days a week\./);
  // A marked day holds a dumbbell: the first session's, and one of the other six.
  expect(r.getByTestId('plan-first-day-ring', HIDDEN).children).toHaveLength(1);
  expect(r.getAllByTestId('plan-day', HIDDEN).map((day) => day.children.length)).toEqual([0, 0, 0, 1, 0, 0]);
  expect(r.getByTestId('plan-week-strip').props.accessibilityLabel).toBe('Suggested training days: Tuesday, Friday. First session: Tuesday');
});

it('a yes in the health questions: no first session is named before the physician has said yes, the training days stay (WALK-MENDS-M)', async () => {
  const today = 'Your first session is today.';
  expect((await plan('steady-foundations', 2, '2027-01-04')).getByText(today)).toBeTruthy();
  const r = await plan('steady-foundations', 2, '2027-01-04', { P1: 'yes' });
  expect(r.getByTestId('plan-physician-line')).toBeTruthy();
  expect([!!r.queryByText(today), !!r.queryByTestId('plan-first-day-ring', HIDDEN)]).toEqual([false, false]);
  expect(r.getByTestId('plan-week-strip').props.accessibilityLabel).toBe('Suggested training days: Monday, Thursday');
  expect(r.getAllByTestId('plan-day', HIDDEN).map((day) => day.children.length)).toEqual([1, 0, 0, 1, 0, 0, 0]);
});

// Day 0 is the first session's day. Every program and count the server can choose.
it.each([
  ['steady-foundations', 2, [0, 3]], ['steady-foundations', 3, [0, 3, 6]],
  ['considered-strength', 3, [0, 2, 4]], ['considered-strength', 4, [0, 2, 4, 6]],
  ['strength-and-balance', 4, [0, 1, 3, 4]], ['strength-and-balance', 5, [0, 1, 3, 4, 5]],
] as const)('%s, %i days: as many days as promised, on the days of the calendar, from any first day', (key, count, offsets) => {
  for (let first = 0; first < 7; first += 1) {
    const days = planWeekdays(key, count, first);
    expect(days).toEqual(offsets.map((d) => (first + d) % 7).sort());
    expect(days).toHaveLength(count);
  }
});

it('a program this app does not know: still as many days as promised, the first session among them', () => {
  for (let count = 1; count <= 7; count += 1) for (let first = 0; first < 7; first += 1) {
    const days = planWeekdays(undefined, count, first);
    expect(new Set(days).size).toBe(count);
    expect(days).toContain(first);
  }
  expect(planWeekdays('steady-foundations', 2, null)).toEqual([0, 3]);
});
