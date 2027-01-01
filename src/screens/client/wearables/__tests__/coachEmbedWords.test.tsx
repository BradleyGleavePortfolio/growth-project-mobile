/** LAST-MENDS-6: a coach who opens a client's Fitness reads about the client; on the client's own page the words stay. */
import React from 'react';
import { render, screen } from '@testing-library/react-native';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
jest.mock('../components/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
// Only active energy came in, so the four cards under the bars are empty.
let mockHeartRead = true;
jest.mock('../../../../hooks/useWearableSamples', () => ({
  useWearableSamples: ({ bucket }: { bucket: string }) => ({
    data: bucket === 'SLEEP_RECOVERY' && !mockHeartRead ? undefined : {
      bucket, window: { from: '2026-09-01T00:00:00.000Z', to: '2026-10-01T00:00:00.000Z' }, freshness: [],
      series: bucket === 'SLEEP_RECOVERY' ? [] : [{ metric: 'ACTIVE_ENERGY_KCAL', unit: 'kcal', provider_used: 'APPLE_HEALTHKIT', sample_count: 1,
        samples: [{ start_at: '2026-09-20T00:00:00.000Z', end_at: '2026-09-20T00:00:00.000Z', value: 210, provider: 'APPLE_HEALTHKIT' }] }],
    },
    isLoading: false, isError: false, isRefetching: false, refetch: jest.fn(),
  }),
}));

import HealthFitnessScreen from '../HealthFitnessScreen';

it('the coach reads what has not come in from the client, and no "your"', async () => {
  await render(<HealthFitnessScreen clientId="client-fixture" />);
  for (const what of ['resting heart rate', 'workouts', 'weight or body fat', 'steps']) {
    expect(screen.getByText(`No ${what} from a health app in the last 30 days`)).toBeTruthy();
  }
  expect(screen.queryByText(/\byour?\b/i)).toBeNull();
});

it('no resting heart rate is not said before its own read has answered', async () => {
  mockHeartRead = false;
  await render(<HealthFitnessScreen clientId="client-fixture" />);
  mockHeartRead = true;
  expect(screen.queryByText(/No resting heart rate/)).toBeNull();
  expect(screen.getAllByText('—')).toHaveLength(3); // steps and exercise minutes in the bars, and the Heart card
  expect(screen.queryByText(/\byour?\b/i)).toBeNull();
  expect(screen.getByText('No workouts from a health app in the last 30 days')).toBeTruthy();
});

it('the client reads the own words as before', async () => {
  await render(<HealthFitnessScreen />);
  expect(screen.getByText(/Logged sessions from your tracker/)).toBeTruthy();
  expect(screen.queryByText(/from a health app/)).toBeNull();
});
