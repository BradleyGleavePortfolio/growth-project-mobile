/**
 * LS-LINE-NOW-M-1, round 1 of growth-project-mobile#1327, B3: the rule of #1300, which these pages take over: only the words
 * of "Last time" take last time's numbers, not the empty part of the line beside them. Red at 2e9133e8.
 */
import React from 'react';
import { Dimensions, StyleSheet, type TextStyle } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part } from '../../../../../testSupport/phoneScreen';
import type { LineEngine } from '../lineModel';
import { ems } from '../lineRules';
import { LineNow } from '../LineNow';

jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_500Medium_Italic: 1, useFonts: () => [true] }));
const nothing = () => undefined;
const sets = [0, 1, 2].map((i) => ({ weight: 35, reps: 10, completed: i === 0 }));
const engine = {
  exercises: [{ exerciseId: 'squat', exerciseName: 'Goblet Squat', sets }], needsWeight: () => false, bodyWeight: {}, enter: nothing,
  history: [{ exercises: [{ exercise_name: 'Goblet Squat', sets_completed: 3, weight_per_set: [30, 30, 30], reps_per_set: [10, 10, 10] }] }],
} as unknown as LineEngine;

it.each([[393, 852, 59, 34, 1], [412, 915, 24, 24, 1], [360, 780, 24, 24, 1.3]])('%s x %s (%s, %s), text %s: a finger on the empty part changes nothing', async (width, height, top, bottom, fontScale) => {
  const window = { width, height, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
  await render(
    <SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
      <LineNow engine={engine} at={{ exercise: 0, set: 1 }} onDone={nothing} onMore={nothing} zeros={{ of: () => [], keep: nothing }} />
    </SafeAreaProvider>,
  );
  const json = screen.toJSON() as unknown as Part | Part[];
  const page = onPhone(Array.isArray(json) ? json : [json], { width, height, fontScale, insets: { top, bottom, left: 0, right: 0 } });
  const button = page.find(({ part }) => part.props.testID === 'line-last')!;
  const { part: text } = page[page.indexOf(button) + 1];
  const letters = ems('Last time 30\u00a0lb', 'inter') * StyleSheet.flatten(text.props.style as TextStyle).fontSize!;
  expect(Math.round(button.width)).toBeLessThanOrEqual(Math.ceil(letters) + 8);
});
