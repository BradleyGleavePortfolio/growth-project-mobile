jest.mock('../WorkoutScreen', () => jest.requireActual('../WorkoutScreen.muticoncoached'));
/**
 * B-COACHLESS-135 (B22/B29, CLIENT-POLISH-134 proposed item 7): the Train
 * header never sends a client to a guidelines page with nothing behind it.
 * STORE-ROWS-M (#203-E221): no page lets a coach write guidelines, so that page
 * is empty for every client and the icon is gone for all of them, coach or not.
 */
import React from 'react';
import { AppState } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import type { CurrentUser } from '../../../hooks/useCurrentUser';

jest.mock('../../../config/featureFlags', () => ({ featureFlags: { romanChat: false, clientTutorial: false } }));

let mockUser: CurrentUser = { id: 'c1', email: 'c1@example.test', role: 'client' };
let mockCached: CurrentUser | null = null;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../lib/userCache', () => ({
  ...jest.requireActual('../../../lib/userCache'),
  readUserCacheSync: () => mockCached,
}));

let mockRouteParams: { justCompletedId?: string } = {};
const mockNavigate = jest.fn();
const mockNavigation = { navigate: mockNavigate, setParams: jest.fn(), getParent: () => ({ navigate: mockNavigate }) };
jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    NavigationContext: require('react').createContext(undefined),
    useNavigation: () => mockNavigation,
    useRoute: () => ({ params: mockRouteParams }),
    useFocusEffect: (cb: () => undefined | (() => void)) => {
      ReactLib.useEffect(() => {
        const cleanup = cb();
        return typeof cleanup === 'function' ? cleanup : undefined;
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
    },
  };
});
jest.mock('../../../services/api', () => ({
  workoutApi: {
    getRoutines: jest.fn(async () => ({ data: [] })),
    getAll: jest.fn(async () => ({ data: [] })),
    getVolume: jest.fn(async () => ({ data: [] })),
    deleteWorkout: jest.fn(async () => ({})),
  },
}));
jest.mock('../../../hooks/useWorkoutBuilder', () => ({
  useMyWorkoutAssignments: () => ({ data: [], refetch: async () => ({}) }),
}));
jest.mock('../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: jest.fn(async () => null) }));
jest.mock('../../../offline', () => ({
  countQueuedWorkouts: jest.fn(async () => 0),
  pushQueuedWorkouts: async () => undefined,
  workoutSyncEvents: { on: () => undefined, off: () => undefined },
  listRefusedWorkouts: async () => [],
  deadLetterEvents: { on: () => undefined, off: () => undefined },
}));
jest.mock('../../../components/workout/WorkoutSyncCards', () => () => null);
jest.mock('../../../components/tutorial/PlanExplanationCard', () => () => null);
jest.mock('../../../components/FadeInView', () => ({ children }: { children: React.ReactNode }) => children);

import WorkoutScreen from '../WorkoutScreen';
import { workoutApi } from '../../../services/api';

const mockFlags = jest.requireMock('../../../config/featureFlags').featureFlags as { romanChat: boolean };

const SOLO: CurrentUser = { id: 'c1', email: 'c1@example.test', role: 'client' };
const COACHED: CurrentUser = { ...SOLO, coach_id: 'coach-1' };

async function mount() {
  const view = await render(<WorkoutScreen />);
  await waitFor(() => expect(view.getByText('Quick workout')).toBeTruthy());
  return view;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
  mockUser = SOLO;
  mockCached = null;
  mockRouteParams = {};
  mockFlags.romanChat = false;
});

describe('Train header: no Coach guidelines icon, with a coach or without (B22/B29, STORE-ROWS-M)', () => {
  it('a client with no coach sees no Coach guidelines button; Exercise library and Quick workout stay', async () => {
    const view = await mount();
    expect(view.queryByLabelText('Coach guidelines')).toBeNull();
    expect(view.queryByTestId('workout-coach-guidelines')).toBeNull();
    await fireEvent.press(view.getByLabelText('Exercise library'));
    expect(mockNavigate).toHaveBeenLastCalledWith('ExerciseLibrary');
    await fireEvent.press(view.getByLabelText('Quick workout'));
    expect(mockNavigate).toHaveBeenLastCalledWith('ActiveWorkout', { routineName: 'Quick Workout', exercises: '[]' });
    expect(mockNavigate).not.toHaveBeenCalledWith('CoachGuidelines');
  });

  it.each<[string, CurrentUser, CurrentUser | null]>([
    ['a client with a coach', COACHED, null],
    ['a client who just joined a coach with a code (cache mirror patched)', SOLO, COACHED],
    ['a client whose cache mirror says there is no coach', COACHED, SOLO],
  ])('%s sees no Coach guidelines either; the Exercise library is the one icon of the header', async (_who, user, cached) => {
    mockUser = user;
    mockCached = cached;
    const view = await mount();
    expect(view.queryByLabelText('Coach guidelines')).toBeNull();
    expect(view.queryByTestId('workout-coach-guidelines')).toBeNull();
    await fireEvent.press(view.getByLabelText('Exercise library'));
    expect(mockNavigate).toHaveBeenLastCalledWith('ExerciseLibrary');
  });
});

describe('Roman stays locked for a client with no coach (139-15)', () => {
  const STUDENT: CurrentUser = { ...SOLO, role: 'student' };
  let completion = 0;
  async function finishAndOpen() {
    mockFlags.romanChat = true;
    mockRouteParams = { justCompletedId: `w-${(completion += 1)}` };
    const view = await mount();
    await waitFor(() => expect(mockNavigation.setParams).toHaveBeenCalled());
    return view;
  }

  it('a just-finished workout shows no Roman card', async () => {
    mockUser = STUDENT;
    const view = await finishAndOpen();
    expect(view.queryByTestId('roman-workout-card')).toBeNull();
  });

  it('a coached client still gets the Roman card', async () => {
    mockUser = { ...STUDENT, coach_id: 'coach-1' };
    const view = await finishAndOpen();
    expect(await view.findByTestId('roman-workout-card')).toBeTruthy();
  });

  it('a load failure keeps its words and retry, without Roman\'s face', async () => {
    mockUser = STUDENT;
    const getRoutines = workoutApi.getRoutines as jest.Mock;
    getRoutines.mockRejectedValue(new Error('offline'));
    try {
      const view = await render(<WorkoutScreen />);
      await waitFor(() => expect(view.getByTestId('workout-load-error')).toBeTruthy());
      expect(view.getByText('Your routines and history did not load. Check the connection, then try again.')).toBeTruthy();
      expect(view.queryByTestId('workout-load-error-avatar')).toBeNull();
    } finally {
      getRoutines.mockImplementation(async () => ({ data: [] }));
    }
  });
});
