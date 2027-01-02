/**
 * STILL-BARS-M: on Android the loading bars stand still, because React Native 0.85 can end the whole app there (an empty white
 * page) when React takes a view away while Reanimated still moves it. Still means: Reanimated never hears of the view.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Animated as RNAnimated, Platform, StyleSheet } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { Skeleton } from '../../skeletons';
import { SkeletonCard, SkeletonCircle, SkeletonLine } from '../../../components/SkeletonLoader';

jest.unmock('../../skeletons/Skeleton'); // jest.setup.js puts an empty stand-in in its place
const mockCalls: string[] = [];
jest.mock('react-native-reanimated', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  const said = (name: string, give: (...a: unknown[]) => unknown) => (...a: unknown[]) => { mockCalls.push(name); return give(...a); };
  return {
    __esModule: true,
    default: { View: (p: object) => { mockCalls.push('Animated.View'); return ReactLib.createElement(View, p); } },
    Easing: { inOut: (x: unknown) => x, sin: 'sin' },
    useSharedValue: said('useSharedValue', (v) => ReactLib.useRef({ value: v }).current),
    useAnimatedStyle: said('useAnimatedStyle', (f) => (f as () => object)()),
    withRepeat: said('withRepeat', (v) => v),
    withTiming: said('withTiming', (v) => v),
  };
});
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ tokens: { colors: { cream: 'cream' }, radius: { md: 2 } }, colors: { background: 'bone' } }),
}));

const SRC = path.resolve(__dirname, '..', '..', '..');
const on = (os: 'ios' | 'android') => jest.replaceProperty(Platform, 'OS', os);
const settle = () => act(async () => { await Promise.resolve(); });

beforeEach(() => { mockCalls.length = 0; });
afterEach(() => { jest.restoreAllMocks(); });

describe('a loading bar', () => {
  it('on Android is a plain View at the steady 0.7 of Reduce Motion, and Reanimated never hears of it', async () => {
    on('android');
    const { getByTestId } = await render(<Skeleton width="72%" height={14} borderRadius={3} testID="bar" />);
    await settle();
    const bar = getByTestId('bar', { includeHiddenElements: true });
    expect(StyleSheet.flatten(bar.props.style)).toEqual({ overflow: 'hidden', opacity: 0.7, width: '72%', height: 14, borderRadius: 3, backgroundColor: 'cream' });
    expect(bar.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(mockCalls).toEqual([]);
  });

  it('on the iPhone keeps its pulse', async () => {
    on('ios');
    await render(<Skeleton width={200} height={16} testID="bar" />);
    await settle();
    expect(mockCalls).toEqual(expect.arrayContaining(['Animated.View', 'useSharedValue', 'useAnimatedStyle', 'withRepeat']));
  });
});

describe("the older loading bars (React Native's own Animated)", () => {
  const three = <><SkeletonLine /><SkeletonCircle /><SkeletonCard /></>;
  it('start no endless loop on Android', async () => {
    on('android');
    const loop = jest.spyOn(RNAnimated, 'loop');
    await render(three);
    expect(loop).not.toHaveBeenCalled();
  });
  it('keep theirs on the iPhone', async () => {
    on('ios');
    const loop = jest.spyOn(RNAnimated, 'loop');
    await render(three);
    expect(loop).toHaveBeenCalledTimes(3);
  });
});

describe('the guard', () => {
  /** The only files that may run an endless Reanimated pulse: each asks holdStill() first, and has its own test on Android. */
  const ALLOWED = ['screens/client/ClientPathCopilotScreen.tsx', 'ui/skeletons/Skeleton.tsx'];
  const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : files(p);
    return /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : [];
  });
  const code = (p: string) => fs.readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');

  it('no other file runs an endless Reanimated animation, and those that do stand still on Android', () => {
    const endless = files(SRC).filter((p) => /\b(withRepeat|animationIterationCount)\b/.test(code(p)));
    expect(endless.map((p) => path.relative(SRC, p).split(path.sep).join('/')).sort()).toEqual(ALLOWED);
    for (const p of endless) expect(code(p)).toMatch(/\bholdStill\(\)/);
  });
});
