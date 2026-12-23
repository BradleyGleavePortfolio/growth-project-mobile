/** Scratch of review seat LS, round 2: with nothing passed the hook tells the phone what main's hook tells it, in any order of events. */
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, Platform, ScrollView, TextInput } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { useFieldInView as now } from '../keepInView';
import { useFieldInView as before } from '../keepInViewMain';

jest.setTimeout(600000);
const realOS = Platform.OS;
let draws = 0;
const page = (hook: typeof before) => function Page() { draws += 1; const f = hook(); return <ScrollView testID="page" {...f}><TextInput testID="box" /></ScrollView>; };
type Step = ['layout' | 'show' | 'hide' | 'focus' | 'grow' | 'scroll' | 'box' | 'none', number, number];
const seeded = (s: number) => () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
async function run(hook: typeof before, os: string, steps: Step[], reduced: boolean) {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduced);
  const told: string[] = [];
  let box: { top: number; height: number } | null = { top: 600, height: 64 };
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((to) => { told.push(JSON.stringify(to)); });
  jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockImplementation(() => (box ? { measureLayout: (_t: unknown, d: (x: number, y: number, w: number, h: number) => void) => d(24, box!.top, 342, box!.height) } : null) as never);
  const listen = jest.spyOn(DeviceEventEmitter, 'addListener');
  draws = 0;
  const P = page(hook);
  const view = await render(<P />);
  const at = view.getByTestId('page');
  const props = Object.keys(at.props).filter((k) => /^on|scrollEvent/.test(k)).sort().join();
  for (const [what, a, b] of steps) {
    if (what === 'layout') await fireEvent(at, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: a } } });
    if (what === 'show' || what === 'hide') await act(async () => { DeviceEventEmitter.emit(what === 'show' ? 'keyboardDidShow' : 'keyboardDidHide', { endCoordinates: { screenX: 0, screenY: a, width: 390, height: 300 }, duration: 0, easing: 'keyboard' }); });
    if (what === 'focus') await fireEvent(view.getByTestId('box'), 'focus', { nativeEvent: {} });
    if (what === 'grow') { if (box) box.height += b / 10; await fireEvent(at, 'contentSizeChange', 390, 2000 + a); }
    if (what === 'scroll') await fireEvent(at, 'scroll', { nativeEvent: { contentOffset: { x: 0, y: a } } });
    if (what === 'box') box = { top: a * 1.5, height: 20 + b };
    if (what === 'none') box = null;
  }
  const out = { told, draws, props, listeners: listen.mock.calls.length };
  await view.unmount();
  await act(async () => { DeviceEventEmitter.emit('keyboardDidHide'); });
  jest.restoreAllMocks();
  return out;
}
afterEach(() => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }));
it.each(['ios', 'android'])('%s: 150 random runs of 25 events, the same words to the phone, the same draws', async (os) => {
  const KINDS: Step[0][] = ['layout', 'layout', 'show', 'show', 'hide', 'focus', 'focus', 'grow', 'grow', 'scroll', 'scroll', 'box', 'box', 'none'];
  let told = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const r = seeded(seed * 7919);
    const steps: Step[] = Array.from({ length: 25 }, () => [KINDS[Math.floor(r() * KINDS.length)], Math.floor(r() * 900), Math.floor(r() * 500)]);
    const [a, b] = [await run(before, os, steps, seed % 2 === 0), await run(now as typeof before, os, steps, seed % 2 === 0)];
    expect(b).toEqual(a);
    told += a.told.length;
  }
  process.stdout.write(`LS| SAME ${os}: ${told} scrolls told, all the same\n`);
  if (os === 'ios') expect(told).toBeGreaterThan(100); else expect(told).toBe(0);
});
