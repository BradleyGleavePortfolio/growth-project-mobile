/**
 * LO-LINE-NOW-M-1 on growth-project-mobile#1327: a finger on Now, as a phone lays the page out. The rule of
 * LOGGER-PREVIOUS-M (growth-project-mobile#1300): only the words of last time give its numbers, the empty rest of their line
 * gives nothing. Red at 2e9133e8 until it is mended.
 */
import React from 'react';
import { Dimensions, Platform } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../../../testSupport/phoneScreen';
import type { LineDraw } from '../LinePage';
import type { LineEngine } from '../lineModel';
import { ems, sizes } from '../lineRules';
import { LineNow } from '../LineNow';

jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_500Medium_Italic: 1, useFonts: () => [true] }));

const PHONES = [[390, 844, 47, 34, 1], [393, 852, 59, 34, 1], [412, 915, 24, 24, 1], [360, 780, 24, 24, 1.3], [375, 667, 20, 0, 1], [320, 568, 20, 0, 1]] as const;
const nothing = () => undefined;
const CLIP: LineDraw = { kind: 'clip', draw: () => null };
const engine = {
  exercises: [{ exerciseId: 'squat', exerciseName: 'Goblet Squat', sets: [0, 1, 2].map((i) => ({ weight: 35, reps: 10, completed: i < 1 })) }],
  ready: true, needsWeight: () => false, bodyWeight: {}, enter: nothing, toggle: nothing,
  history: [{ exercises: [{ exercise_name: 'Goblet Squat', sets_completed: 3, weight_per_set: [30, 30, 30], reps_per_set: [10, 10, 10] }] }],
} as unknown as LineEngine;
beforeEach(() => { jest.replaceProperty(Platform, 'OS', 'ios'); });
afterEach(() => jest.restoreAllMocks());

it.each(PHONES)('B2: %s x %s (%s, %s) at text size %s: a finger beside the words "Last time 30 lb" gives nothing', async (width, height, top, bottom, fontScale) => {
  const window = { width, height, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
  const insets = { top, bottom, left: 0, right: 0 };
  for (const clip of [CLIP, null]) {
    await render(
      <SafeAreaProvider initialMetrics={{ insets, frame: { x: 0, y: 0, width, height } }}>
        <LineNow engine={engine} at={{ exercise: 0, set: 1 }} onDone={nothing} onMore={nothing} zeros={{ of: () => [], keep: nothing }} clip={clip} />
      </SafeAreaProvider>,
    );
    const page: Placed[] = onPhone([screen.toJSON() as unknown as Part].flat(), { width, height, fontScale, insets });
    const line = page.find((one) => one.part.props.testID === 'line-last')!;
    const { left = 0, right = 0 } = (line.part.props.hitSlop ?? {}) as { left?: number; right?: number };
    const words = ems('Last time 30\u00a0lb', 'inter') * sizes(width, height, fontScale).label;
    expect({ clip: !!clip, beside: Math.max(0, Math.round(left + line.width + right - words - 16)) }).toEqual({ clip: !!clip, beside: 0 });
    await screen.unmount();
  }
});
