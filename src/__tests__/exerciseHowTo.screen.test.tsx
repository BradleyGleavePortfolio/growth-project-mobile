/**
 * STORE-CAPTURE-3-M (DECISION 7949564261 on growth-project-mobile#1121, point 1): v1 has no exercise videos, so the sign
 * on an exercise of a live workout promises none. It opens the exercise's page, and that page says "No demonstration
 * available" only when it has no steps to read. An exercise that does have a video keeps its play control there.
 */
import React from 'react';
import { AxiosHeaders } from 'axios';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { fireEvent, render, within } from '@testing-library/react-native';
import Colors from '../constants/colors';
import { lightTokens as sc } from '../theme/tokens';
import { exerciseCatalogApi } from '../api/exerciseCatalog';
import ExerciseDetailScreen from '../screens/client/ExerciseDetailScreen';
import { ExerciseCard } from '../screens/client/active-workout/ExerciseCard';
import { makeStyles } from '../screens/client/active-workout/styles';
import type { WorkoutStackParamList } from '../navigation/ClientNavigator';
import type { ThemeColors } from '../theme/ThemeProvider';
import type { ExerciseDetail } from '../types/exerciseCatalog';

jest.mock('@expo/vector-icons', () => {
  const { createElement } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return { Ionicons: (props: { name: string }) => createElement(View, { ...props, testID: `icon-${props.name}` }) };
});
jest.mock('../screens/client/wearables/components/useReduceMotion', () => ({ useReduceMotion: () => true }));
jest.mock('../api/exerciseCatalog', () => ({ exerciseCatalogApi: { getDetail: jest.fn() } }));
jest.mock('../api/exerciseHistoryApi', () => ({ exerciseHistoryApi: { get: () => new Promise(() => undefined) } }));
jest.mock('expo-video', () => ({
  useVideoPlayer: () => ({ addListener: () => ({ remove: jest.fn() }), play: jest.fn() }), VideoView: 'VideoView',
}));

const colors: ThemeColors = {
  ...Colors, dark: Colors.textPrimary, white: Colors.textOnPrimary, gold: Colors.warning, orange: Colors.error,
};
const NO_DEMO = 'No demonstration available for this exercise.';

it('the sign on an exercise is the information sign, a button spoken "How to do Bench press", and it promises no video', async () => {
  const exercise = { exerciseId: 'bench', exerciseName: 'Bench press', sets: [{ weight: 135, reps: 8, completed: false }], restSec: 90 };
  const open = jest.fn();
  const view = await render(<ExerciseCard exercise={exercise} exIdx={0} active onUpdateSet={jest.fn()}
    onToggleSetComplete={jest.fn()} onAddSet={jest.fn()} onRemoveExercise={jest.fn()} onOpenExerciseDetail={open}
    colors={colors} styles={makeStyles(colors)} />);
  const sign = view.getByRole('button', { name: 'How to do Bench press' });
  // The size and the color the play sign had, and its place: first in the row, before Remove.
  expect(within(sign).getByTestId('icon-information-circle-outline').props).toMatchObject({ size: 24, color: sc.textMuted });
  const row = view.getAllByRole('button').map((b) => b.props.accessibilityLabel as string | undefined);
  expect(row.indexOf('How to do Bench press')).toBe(row.indexOf('Remove Bench press') - 1);
  await fireEvent.press(sign);
  expect(open).toHaveBeenCalledWith(exercise);
  expect(view.queryByLabelText(/video/i)).toBeNull();
  expect(view.queryByTestId(/^icon-play/)).toBeNull();
});

const Stack = createNativeStackNavigator<WorkoutStackParamList>();
const LISTED: ExerciseDetail = {
  id: 'seed:push-001', slug: 'seed:push-001', name: 'Barbell Bench Press', category: 'chest', primaryMuscle: 'pectorals',
  secondaryMuscles: ['triceps'], equipment: ['barbell'], difficulty: 'intermediate',
  instructions: ['Lie flat on a bench.', 'Press back up.'], playbackUrl: null, gifUrl: null,
};
async function page(detail: ExerciseDetail) {
  jest.mocked(exerciseCatalogApi.getDetail).mockResolvedValue({
    data: detail, status: 200, statusText: 'OK', headers: {}, config: { headers: new AxiosHeaders() },
  });
  const view = await render(<NavigationContainer><Stack.Navigator>
    <Stack.Screen name="ExerciseDetail" component={ExerciseDetailScreen} initialParams={{ idOrSlug: detail.id }} />
  </Stack.Navigator></NavigationContainer>);
  await view.findByTestId('exercise-detail-screen');
  return view;
}

it('an exercise from our own list, with steps and no video: the muscles, the equipment and the steps, and no line about a demonstration', async () => {
  const view = await page(LISTED);
  for (const text of ['MUSCLES', 'pectorals', 'EQUIPMENT', 'barbell', 'HOW TO', 'Lie flat on a bench.', 'Press back up.']) {
    expect(view.getByText(text)).toBeTruthy();
  }
  expect(view.queryByText(/demonstration/i)).toBeNull();
  expect(view.queryByTestId('exercise-detail-no-video')).toBeNull(); // nor the empty room the line stood in
});

it.each([
  ['nothing else to show', { ...LISTED, category: '', primaryMuscle: '', secondaryMuscles: [], equipment: [], instructions: [] }],
  ['muscles and equipment but no steps', { ...LISTED, instructions: [] }],
])('an exercise with %s keeps the line', async (_what, detail) => {
  expect((await page(detail)).getByText(NO_DEMO)).toBeTruthy();
});

it('an exercise with a video keeps its player and its play control, beside its steps', async () => {
  const view = await page({ ...LISTED, playbackUrl: 'https://stream.test.local/bench.m3u8' });
  expect(view.getByTestId('exercise-detail-player')).toBeTruthy();
  expect(await view.findByRole('button', { name: 'Play demonstration' })).toBeTruthy();
  expect(view.getByText('Lie flat on a bench.')).toBeTruthy();
  expect(view.queryByText(NO_DEMO)).toBeNull();
});
