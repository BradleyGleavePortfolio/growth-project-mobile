/**
 * ONB-SWEEP U4 (agent 135): the consultation wheel (birth year, height,
 * weight). On Android it keeps its own drag inside the scrolling page
 * (nestedScrollEnabled). A flick settles where its momentum ends, not at
 * the row under the finger on release; a still release settles at once.
 */
import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { turnWheel } from '../../../testSupport/turnWheel';
import { Wheel } from '../components';
import { lightTokens } from '../../../theme/tokens';

const mockTokens = lightTokens;
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => ({ semanticColors: mockTokens }) }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({ semanticColors: mockTokens }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));

const YEARS = Array.from({ length: 60 }, (_, i) => 1950 + i);
const ROW = 44;
const at = (row: number, extra: Record<string, unknown> = {}) => ({
  nativeEvent: { contentOffset: { x: 0, y: row * ROW }, ...extra },
});

async function mount(value: number | null = 1990) {
  const change = jest.fn();
  const r = await render(<Wheel label="Birth year" values={YEARS} value={value} anchor={1990} onChange={change} testID="wheel" />);
  return { r, change, scroll: r.getByTestId('wheel-scroll', { includeHiddenElements: true }) };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

// The rows are hidden from screen readers (the frame is the adjustable control).
it('keeps its drag inside the page on Android', async () => {
  const { scroll } = await mount();
  expect(scroll.props.nestedScrollEnabled).toBe(true);
});

it('a flick is not stopped at the release row: it settles on momentum end', async () => {
  const { scroll, change } = await mount();
  await fireEvent(scroll, 'scrollBeginDrag', at(40));
  // Released at 1993 with velocity (Android: no target offset).
  await fireEvent(scroll, 'scrollEndDrag', at(43, { velocity: { x: 0, y: -2.4 } }));
  expect(change).not.toHaveBeenCalled();
  await fireEvent(scroll, 'momentumScrollEnd', at(52));
  expect(change.mock.calls).toEqual([[2002]]);
});

it('an iOS flick heading to another row waits for momentum end too', async () => {
  const { scroll, change } = await mount();
  await fireEvent(scroll, 'scrollBeginDrag', at(40));
  await fireEvent(scroll, 'scrollEndDrag', at(43, { velocity: { x: 0, y: 1.8 }, targetContentOffset: { x: 0, y: 50 * ROW } }));
  expect(change).not.toHaveBeenCalled();
  await fireEvent(scroll, 'momentumScrollEnd', at(50));
  expect(change.mock.calls).toEqual([[2000]]);
});

it('a still release (no velocity, or already at its snap row) settles at once', async () => {
  const { scroll, change } = await mount();
  await fireEvent(scroll, 'scrollBeginDrag', at(40));
  await fireEvent(scroll, 'scrollEndDrag', at(42, { velocity: { x: 0, y: 0 } }));
  await fireEvent(scroll, 'scrollEndDrag', at(44));
  await fireEvent(scroll, 'scrollEndDrag', at(45, { velocity: { x: 0, y: 0.3 }, targetContentOffset: { x: 0, y: 45 * ROW } }));
  expect(change.mock.calls).toEqual([[1992], [1994], [1995]]);
});

// An iPhone says the end of a scroll also when the app itself moved the wheel, or when a page comes back with its wheels at the
// top (React Native, RCTScrollViewComponentView.mm: scrollToOffset). Nobody chose a value then.
it('takes no value from a scroll that no finger made', async () => {
  const fresh = await mount(null);
  await fireEvent(fresh.scroll, 'momentumScrollEnd', at(0));
  await fireEvent(fresh.scroll, 'momentumScrollEnd', at(40));
  expect(fresh.change).not.toHaveBeenCalled();
  const chosen = await mount();
  await fireEvent(chosen.scroll, 'momentumScrollEnd', at(0));
  expect(chosen.change).not.toHaveBeenCalled();
});

it('after a turn has come to rest, the next end of a scroll counts only for a new finger', async () => {
  const { scroll, change } = await mount();
  await turnWheel(fireEvent, scroll, 52 * ROW);
  await fireEvent(scroll, 'momentumScrollEnd', at(0));
  expect(change.mock.calls).toEqual([[2002]]);
  await turnWheel(fireEvent, scroll, 45 * ROW);
  expect(change.mock.calls).toEqual([[2002], [1995]]);
});

it('a finger that takes hold again before the first turn has ended still picks where it lets go', async () => {
  const { scroll, change } = await mount();
  await fireEvent(scroll, 'scrollBeginDrag', at(40));
  await fireEvent(scroll, 'scrollEndDrag', at(43, { velocity: { x: 0, y: 1.8 } }));
  await fireEvent(scroll, 'scrollBeginDrag', at(48));
  await fireEvent(scroll, 'momentumScrollEnd', at(48));
  await fireEvent(scroll, 'scrollEndDrag', at(50, { velocity: { x: 0, y: 0 } }));
  expect(change.mock.calls.at(-1)).toEqual([2000]);
});

it('a nudge that ends where the wheel stood picks that row when nothing was chosen; a spoken step picks too', async () => {
  const nudged = await mount(null);
  await turnWheel(fireEvent, nudged.scroll, 40 * ROW);
  expect(nudged.change.mock.calls).toEqual([[1990]]);
  const spoken = await mount(null);
  await fireEvent(spoken.r.getByTestId('wheel'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  expect(spoken.change.mock.calls).toEqual([[1991]]);
});

// Fix round 1: the row that rests in the band may be the right one. A tap on it chooses it, and nobody has to turn away and back.
describe('nothing chosen yet', () => {
  const HIDDEN = { includeHiddenElements: true };
  const os = Platform.OS;
  afterEach(() => { Platform.OS = os; });
  it('a tap on the row in the band chooses it; a tap on another row does not', async () => {
    const { r, change } = await mount(null);
    await fireEvent.press(r.getByText('1991', HIDDEN));
    expect(change).not.toHaveBeenCalled();
    await fireEvent.press(r.getByText('1990', HIDDEN));
    expect(change.mock.calls).toEqual([[1990]]);
  });
  it('a double tap of a screen reader chooses it, as an iPhone and as Android say it', async () => {
    Platform.OS = 'ios';
    const iPhone = await mount(null);
    expect(iPhone.r.getByTestId('wheel').props.accessibilityActions).toEqual([{ name: 'increment' }, { name: 'decrement' }]);
    await fireEvent(iPhone.r.getByTestId('wheel'), 'accessibilityTap');
    expect(iPhone.change.mock.calls).toEqual([[1990]]);
    await iPhone.r.unmount();
    Platform.OS = 'android';
    const android = await mount(null);
    expect(android.r.getByTestId('wheel').props.accessibilityActions).toContainEqual({ name: 'activate' });
    await fireEvent(android.r.getByTestId('wheel'), 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
    expect(android.change.mock.calls).toEqual([[1990]]);
  });
});

it('once a row is chosen, a tap changes nothing and a screen reader is offered none', async () => {
  const { r, change } = await mount(1990);
  await fireEvent.press(r.getByText('1990', { includeHiddenElements: true }));
  const frame = r.getByTestId('wheel');
  expect([change.mock.calls, frame.props.onAccessibilityTap, frame.props.accessibilityActions]).toEqual([[], undefined, [{ name: 'increment' }, { name: 'decrement' }]]);
});
