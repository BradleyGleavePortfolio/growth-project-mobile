/**
 * @jest-environment ./src/__tests__/helpers/lsWorkoutPacific187.cjs
 *
 * B-LS-WORKOUT-3: a scheduled calendar day is not an instant to move west
 * across midnight. Render the real Home dial from its real production mapper.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import HomeDial from '../components/home/rings/HomeDial';
import { movementsDial } from '../components/home/rings/movements';

jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({
  semanticColors: jest.requireActual('../theme/tokens').lightTokens,
}) }));

it.each([
  { scenario: 'an open Monday ISO calendar date', scheduled_for: '2026-10-26T00:00:00.000Z', completed_at: null, today: '2026-10-26', expected: '0 of 1' },
  { scenario: 'a completed Monday ISO calendar date', scheduled_for: '2026-10-26T00:00:00.000Z', completed_at: '2026-10-26T18:00:00.000Z', today: '2026-10-26', expected: '1 of 1' },
  { scenario: 'a date-only Monday control', scheduled_for: '2026-10-26', completed_at: null, today: '2026-10-26', expected: '0 of 1' },
  { scenario: 'a midweek ISO calendar date control', scheduled_for: '2026-10-28T00:00:00.000Z', completed_at: '2026-10-28T18:00:00.000Z', today: '2026-10-28', expected: '1 of 1' },
])('B-LS-WORKOUT-3 keeps $scenario on its own day on the client Home west of UTC', async ({ scheduled_for, completed_at, today, expected }) => {
  expect(new Date(scheduled_for).getTimezoneOffset()).toBe(420);
  const rows = { snapshot_source: true, exercises: [{ exercise_external_id: 'bench-press', order: 1, sets: 3, reps_or_duration_seconds: 8 }] };
  const dial = movementsDial({ today, assignments: [{ ...rows, id: 'a', scheduled_for, completed_at }] as never, history: [], active: null, unsent: [] });
  const view = await render(<HomeDial label="Movements" view={dial} onPress={jest.fn()}
    accessibilityLabel={`Movements, ${dial.value} done. Opens Train`} testID="home-dial-movements" />);
  expect(view.getByText(expected)).toBeTruthy();
});
