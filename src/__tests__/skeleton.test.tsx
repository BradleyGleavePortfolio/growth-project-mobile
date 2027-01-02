/**
 * Tests for the Skeleton primitive and the SkeletonClientCard consumer.
 *
 * Strategy: source-level contract guards (cheap, CI-stable without native modules),
 * and the pulse itself drawn and read: which animation it starts, and that it ends.
 */

import React from 'react';
import { AccessibilityInfo, Animated, StyleSheet } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { Skeleton } from '../ui/skeletons/Skeleton';
import * as fs from 'fs';
import * as path from 'path';

jest.unmock('../ui/skeletons/Skeleton'); // jest.setup.js puts a plain View in its place

const ROOT = path.resolve(__dirname, '..', '..');

// ─── Source files under test ──────────────────────────────────────────────────

const SKELETON_SRC = fs.readFileSync(
  path.join(ROOT, 'src', 'ui', 'skeletons', 'Skeleton.tsx'),
  'utf8',
);

const CLIENT_CARD_SRC = fs.readFileSync(
  path.join(ROOT, 'src', 'ui', 'skeletons', 'SkeletonClientCard.tsx'),
  'utf8',
);

const INDEX_SRC = fs.readFileSync(
  path.join(ROOT, 'src', 'ui', 'skeletons', 'index.ts'),
  'utf8',
);

const CLIENTS_LIST_SRC = fs.readFileSync(
  path.join(ROOT, 'src', 'screens', 'coach', 'ClientsListScreen.tsx'),
  'utf8',
);

const COACH_HOME_SRC = fs.readFileSync(
  path.join(ROOT, 'src', 'screens', 'coach', 'CoachHomeScreen.tsx'),
  'utf8',
);

const CLIENT_DETAIL_SRC = fs.readFileSync(
  path.join(ROOT, 'src', 'screens', 'coach', 'ClientDetailScreen.tsx'),
  'utf8',
);

// ─── Skeleton primitive — contract guards ─────────────────────────────────────

describe('Skeleton primitive — source contracts', () => {
  it('pulses opacity between 0.4 and 1.0', () => {
    expect(SKELETON_SRC).toMatch(/0\.4/);
    expect(SKELETON_SRC).toMatch(/1\.0/);
  });

  it('accepts width, height, and optional borderRadius props', () => {
    expect(SKELETON_SRC).toMatch(/width/);
    expect(SKELETON_SRC).toMatch(/height/);
    expect(SKELETON_SRC).toMatch(/borderRadius/);
  });

  it('sets accessibilityElementsHidden so screen readers skip placeholders', () => {
    expect(SKELETON_SRC).toMatch(/accessibilityElementsHidden/);
  });

  it('uses theme token for background color, not a hardcoded hex', () => {
    // backgroundColor must reference a token, not a literal hex
    const bgLine = SKELETON_SRC.match(/backgroundColor:.*$/m)?.[0] ?? '';
    expect(bgLine).not.toMatch(/#[0-9A-Fa-f]{3,6}/);
    expect(bgLine).toMatch(/token/);
  });

  it('animation duration is 1500ms', () => {
    expect(SKELETON_SRC).toMatch(/1500/);
  });

  it('exports Skeleton as named export', () => {
    expect(SKELETON_SRC).toMatch(/export function Skeleton/);
  });
});

// ─── The pulse, drawn ────────────────────────────────────────────────────────

describe('Skeleton primitive — the pulse', () => {
  const opacityOf = (el: { props: { style: unknown } }) => (StyleSheet.flatten(el.props.style as never) as { opacity?: number }).opacity;
  afterEach(() => jest.restoreAllMocks());

  // The empty white app on Android: a Reanimated frame is a commit of the page, and one that lands after the loaded
  // content took the placeholder away writes to a view that is gone. The native driver skips such a view.
  it('runs on the native driver, never through Reanimated', async () => {
    const timing = jest.spyOn(Animated, 'timing');
    const ui = await render(<Skeleton width={200} height={16} testID="bar" />);
    await act(async () => {});
    expect(SKELETON_SRC).not.toMatch(/from 'react-native-reanimated'/);
    expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 1, useNativeDriver: true }));
    await ui.unmount();
  });

  it('goes from 0.4 to 1.0 and back to 0.4, 1500 ms each way, without end, and stops with the placeholder', async () => {
    const timing = jest.spyOn(Animated, 'timing');
    const stop = jest.fn(); const start = jest.fn();
    const loop = jest.spyOn(Animated, 'loop').mockReturnValue({ start, stop, reset: jest.fn() } as never);
    const ui = await render(<Skeleton width={200} height={16} testID="bar" />);
    await act(async () => {});
    expect(opacityOf(ui.getByTestId('bar', { includeHiddenElements: true }))).toBe(0.4);
    const { duration, easing } = timing.mock.calls[0][1] as { duration: number; easing: (t: number) => number };
    expect(duration).toBe(3000);
    expect([0, 0.25, 0.5, 0.75, 1].map((t) => Number(easing(t).toFixed(3)))).toEqual([0, 0.5, 1, 0.5, 0]);
    expect(loop.mock.calls[0][1]).toBeUndefined(); // no count: for as long as it stands
    expect(start).toHaveBeenCalledTimes(1);
    expect(stop).not.toHaveBeenCalled();
    await ui.unmount();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('stands still at 0.7 when the phone asks for less motion', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const stop = jest.fn();
    jest.spyOn(Animated, 'loop').mockReturnValue({ start: jest.fn(), stop, reset: jest.fn() } as never);
    const ui = await render(<Skeleton width={200} height={16} testID="bar" />);
    await act(async () => {});
    expect(stop).toHaveBeenCalledTimes(1);
    expect(opacityOf(ui.getByTestId('bar', { includeHiddenElements: true }))).toBe(0.7);
    await ui.unmount();
  });
});

// ─── SkeletonClientCard — source contracts ────────────────────────────────────

describe('SkeletonClientCard — source contracts', () => {
  it('imports Skeleton primitive from ./Skeleton', () => {
    expect(CLIENT_CARD_SRC).toMatch(/import.*Skeleton.*from '\.\/Skeleton'/);
  });

  it('renders an avatar circle (borderRadius 999)', () => {
    expect(CLIENT_CARD_SRC).toMatch(/borderRadius.*999/);
  });

  it('renders at least 4 Skeleton blocks (avatar, name, email, status)', () => {
    const skeletonMatches = CLIENT_CARD_SRC.match(/<Skeleton /g) ?? [];
    expect(skeletonMatches.length).toBeGreaterThanOrEqual(4);
  });

  it('hides from accessibility tree', () => {
    expect(CLIENT_CARD_SRC).toMatch(/accessibilityElementsHidden/);
  });
});

// ─── Index barrel exports all 6 components ───────────────────────────────────

describe('skeletons/index.ts — barrel exports', () => {
  it('exports Skeleton', () => {
    expect(INDEX_SRC).toMatch(/export.*Skeleton/);
  });

  it('exports SkeletonClientCard', () => {
    expect(INDEX_SRC).toMatch(/export.*SkeletonClientCard/);
  });

  it('exports SkeletonWorkoutRow', () => {
    expect(INDEX_SRC).toMatch(/export.*SkeletonWorkoutRow/);
  });

  it('exports SkeletonStatTile', () => {
    expect(INDEX_SRC).toMatch(/export.*SkeletonStatTile/);
  });

  it('exports SkeletonProgressChart', () => {
    expect(INDEX_SRC).toMatch(/export.*SkeletonProgressChart/);
  });

  it('exports SkeletonProfileHeader', () => {
    expect(INDEX_SRC).toMatch(/export.*SkeletonProfileHeader/);
  });
});

// ─── Wired screens — source contracts ────────────────────────────────────────

describe('ClientsListScreen — skeleton wiring', () => {
  it('imports skeleton from ui/skeletons', () => {
    expect(CLIENTS_LIST_SRC).toMatch(/ui\/skeletons/);
  });

  it('renders SkeletonClientCard while loading', () => {
    expect(CLIENTS_LIST_SRC).toMatch(/SkeletonClientCard/);
  });

  it('renders multiple SkeletonClientCard instances via array map', () => {
    expect(CLIENTS_LIST_SRC).toMatch(/SkeletonClientCard/);
    expect(CLIENTS_LIST_SRC).toMatch(/\.map\(/);
  });

  it('no longer uses ActivityIndicator as the primary loading indicator', () => {
    expect(CLIENTS_LIST_SRC).not.toMatch(/ActivityIndicator/);
  });
});

describe('CoachHomeScreen — skeleton wiring', () => {
  it('imports skeleton from ui/skeletons', () => {
    expect(COACH_HOME_SRC).toMatch(/ui\/skeletons/);
  });

  it('renders SkeletonStatTile in the loading gate', () => {
    expect(COACH_HOME_SRC).toMatch(/SkeletonStatTile/);
  });

  it('loading gate no longer uses a full-screen ActivityIndicator spinner', () => {
    expect(COACH_HOME_SRC).not.toMatch(/<ActivityIndicator[^/]*size="large"/);
  });
});

describe('ClientDetailScreen — skeleton wiring', () => {
  it('imports skeleton from ui/skeletons', () => {
    expect(CLIENT_DETAIL_SRC).toMatch(/ui\/skeletons/);
  });

  it('renders SkeletonProfileHeader in the loading gate', () => {
    expect(CLIENT_DETAIL_SRC).toMatch(/SkeletonProfileHeader/);
  });

  it('renders SkeletonWorkoutRow in the loading gate', () => {
    expect(CLIENT_DETAIL_SRC).toMatch(/SkeletonWorkoutRow/);
  });
});
