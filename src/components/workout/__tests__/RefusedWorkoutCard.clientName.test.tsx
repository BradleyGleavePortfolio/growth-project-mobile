/**
 * CLIENT-NAME-M (t1, t3): the refused-workout card names the client's coach from GET /scheduling/my-coaches ("Tell
 * {coach}", the sheet's why line). The server can save a coach's email address as the name (a Google or Apple sign-up
 * with no name). An address is never drawn: the card keeps its own no-name words, "your coach". A real name is
 * unchanged. Mounted with the mocks of RefusedWorkoutCard.test.tsx. Made-up addresses on a reserved example domain.
 */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import type { RefusedWorkout } from '../../../offline/sync/sync-engine';

const mockList = jest.fn(async (..._a: unknown[]): Promise<RefusedWorkout[]> => []);
jest.mock('../../../offline/sync/sync-engine', () => {
  const { EventEmitter } = jest.requireActual('events');
  return {
    listRefusedWorkouts: (...a: unknown[]) => mockList(...a),
    sendRefusedWorkoutAgain: jest.fn(),
    removeRefusedWorkout: jest.fn(),
    deadLetterEvents: new EventEmitter(),
    workoutSyncEvents: new EventEmitter(),
  };
});
let mockCoachName = 'Sam Rivera';
jest.mock('../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'c1', coach_id: 'k1' }) }));
jest.mock('../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ coach_id: 'k1', name: mockCoachName }] }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }) }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { error: jest.fn(), success: jest.fn() } }));
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    useNavigation: () => ({ navigate: jest.fn(), getParent: () => ({ navigate: jest.fn() }) }),
    useFocusEffect: (cb: () => void) => ReactLib.useEffect(() => { cb(); }, [cb]),
  };
});

import RefusedWorkoutCard from '../RefusedWorkoutCard';

const ADDRESS = 'coach.sam@example.org';
const RELAY = 'x7k2q9@privaterelay.example.org';
const ITEM: RefusedWorkout = {
  id: 'a',
  body: {
    date: '2026-12-20', workout_name: 'Upper body B', workout_type: 'strength', duration_minutes: 48, notes: '',
    exercises: [{ exercise_name: 'Row', sets_completed: 2, reps_per_set: [8, 6], weight_per_set: [135, 135] }],
  },
  refusal: { status: 400, code: 'WORKOUT_INVALID', said: 'property surprise should not exist', nextStep: 'Send it again.' },
};
async function show(name: string) {
  mockCoachName = name;
  mockList.mockResolvedValue([ITEM]);
  const view = await render(<RefusedWorkoutCard />);
  await act(async () => { for (let i = 0; i < 4; i++) await Promise.resolve(); });
  return view;
}

beforeEach(() => jest.clearAllMocks());

describe('t1: the refused-workout card never names a coach address', () => {
  it.each([ADDRESS, RELAY])('a coach saved as "%s" is "your coach"', async (name) => {
    const view = await show(name);
    expect(view.getByText('Tell your coach')).toBeTruthy();
    expect(JSON.stringify(view.toJSON())).not.toMatch(/@|coach\.sam|x7k2q9/);
  });
});

describe('t3: a real coach name is unchanged', () => {
  it('"Tell Sam"', async () => {
    const view = await show('Sam Rivera');
    expect(view.getByText('Tell Sam')).toBeTruthy();
  });
});
