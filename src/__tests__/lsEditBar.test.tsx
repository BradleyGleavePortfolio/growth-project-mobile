/** LS round 1 attack on the bar of Edit workout (WORKOUT-C-2-M). */
import React from 'react';
import { Dimensions } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part } from '../testSupport/phoneScreen';
import WorkoutHistoryEditScreen from '../screens/client/WorkoutHistoryEditScreen';

const mockWorkout = {
  id: 'saved-workout', workout_name: 'Push A', notes: '',
  exercises: [{ exercise_name: 'Bench Press', muscle_group: 'chest', sets_completed: 1, weight_per_set: [135], reps_per_set: [8] }],
};
jest.mock('@react-navigation/native', () => ({
  useRoute: () => ({ params: { workout: JSON.stringify(mockWorkout) } }),
  useNavigation: () => ({ goBack: jest.fn() }),
}));
jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));
jest.mock('../theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: jest.requireActual('../theme/tokens').lightTokens,
    semanticColors: jest.requireActual('../theme/tokens').lightTokens }),
}));
jest.mock('../services/api', () => ({ __esModule: true, default: { put: () => new Promise(() => undefined) } }));


/** Just before the title turns under, and just after, at each width; and while it saves. */
const CASES = [320, 344, 345, 360, 375, 390, 393, 402, 412, 430, 440, 768].flatMap((width) => {
  const turn = (width - 104) / 240;
  return [0.82, 1, turn - 0.002, turn + 0.002, 1.3, 2, 3.1].filter((t) => t >= 0.8 && t <= 3.2).map((text) => [width, Math.round(text * 1000) / 1000] as const);
});
it('LS: the bar of Edit workout: no word is cut, on two lines or on another, at any width and text size', async () => {
  const wrong: string[] = [];
  for (const [width, fontScale] of CASES) {
    const size = { width, height: 667, scale: 3, fontScale };
    Dimensions.set({ window: size, screen: size });
    const view = await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height: 667 }, insets: { top: 20, bottom: 0, left: 0, right: 0 } }}><WorkoutHistoryEditScreen /></SafeAreaProvider>);
    const find = (n: Part): Part | undefined => (n.props.testID === 'workout-history-edit-top' ? n : n.children?.flatMap((c) => (typeof c === 'string' ? [] : find(c) ?? []))[0]);
    const all = onPhone([find(view.toJSON() as unknown as Part)!], size);
    const words = all.filter(({ part }) => part.type === 'Text');
    const save = all.find(({ part }) => part.props.accessibilityLabel === 'Save workout changes')!;
    const say = (what: string) => wrong.push(`${width} at ${fontScale}: ${what}`);
    if (words.length !== 3) say('words missing');
    for (const w of words) {
      if (w.x < 23.5 || w.x + w.width > width - 23.5) say(`${w.part.children} out of the page`);
      if (w.height > 16 * fontScale * 1.7) say(`${w.part.children} on two lines`);
      for (const o of words) if (o !== w && !(o.x >= w.x + w.width || w.x >= o.x + o.width || o.y >= w.y + w.height || w.y >= o.y + o.height)) say(`${w.part.children} on ${o.part.children}`);
    }
    if (save.x + save.width > width - 23.5) say('Save out of the page');
    await act(async () => { fireEvent.press(view.getByLabelText('Save workout changes')); });
    await view.unmount();
  }
  expect(wrong).toEqual([]);
}, 240000);
