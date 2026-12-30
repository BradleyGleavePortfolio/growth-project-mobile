/**
 * LS-FIRST-WEEK-1-M: a wheel that nobody touched stays unpicked at large text (FIXAGE2 R6: only a date the client chose is
 * ever saved), and it rests in the row it is snapped to.
 *
 * `iPhone` is React Native 0.85.3's own rule (RCTScrollViewComponentView.mm): a new `contentOffset` prop moves the view
 * without a word (updateProps); scrollTo without animation does nothing when the view stands there already, else it moves it
 * and says onMomentumScrollEnd (scrollToOffset, _handleFinishedScrolling). UIScrollView keeps an offset in whole pixels.
 */
import React from 'react';
import { Dimensions, ScrollView } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';

jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() }, profileApi: { update: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
import AgeCheckScreen from '../AgeCheckScreen';

const HIDDEN = { includeHiddenElements: true };
const PIXELS = 3;
const whole = (y: number) => Math.round(y * PIXELS) / PIXELS;
type View = { props: { contentOffset?: { y: number }; onMomentumScrollEnd?: (e: unknown) => void } };
const stands = new Map<View, { prop: number; at: number }>();
const said: (() => void)[] = [];
function iPhone(this: View, to: { y: number }) {
  const prop = this.props.contentOffset?.y ?? 0;
  const was = stands.get(this);
  const at = was && was.prop === prop ? was.at : whole(prop);
  if (at === to.y) { stands.set(this, { prop, at }); return; }
  stands.set(this, { prop, at: whole(to.y) });
  said.push(() => this.props.onMomentumScrollEnd?.({ nativeEvent: { contentOffset: { x: 0, y: whole(to.y) } } }));
}
const window = (width: number, fontScale: number) => { const size = { width, height: 852, scale: PIXELS, fontScale }; Dimensions.set({ window: size, screen: size }); };

beforeEach(() => { stands.clear(); said.length = 0; jest.spyOn(ScrollView.prototype as never, 'scrollTo' as never).mockImplementation(iPhone as never); });
afterEach(() => { jest.restoreAllMocks(); window(393, 1); });

/** The birthday page on an iPhone: drawn, laid out, and what the phone says of it heard. */
async function page(width: number, fontScale: number) {
  window(width, fontScale);
  const r = await render(<AgeCheckScreen onConfirmed={jest.fn()} />);
  const card = width - 48 - 18 - 24;
  const parts = fontScale > 1 ? [2, 0.65, 1] : [1.6, 0.8, 1];
  const sum = parts[0] + parts[1] + parts[2];
  const ids = ['wheel-dob-month', 'wheel-dob-day', 'wheel-dob-year'];
  for (const [i, id] of ids.entries()) {
    await act(async () => { fireEvent(r.getByTestId(id), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: (card * parts[i]) / sum, height: 220 } } }); });
  }
  for (let one = said.shift(); one; one = said.shift()) { const tell = one; await act(async () => { tell(); }); }
  return { r, chosen: () => ids.map((id) => r.getByTestId(id).props.accessibilityValue?.text ?? null) };
}

// iOS: default, xLarge, xxLarge, xxxLarge, and the first two of the larger sizes.
it.each([375, 393, 402, 440].flatMap((w) => [1, 1.118, 1.235, 1.353, 1.786, 2.143].map((f) => [w, f] as const)))(
  'iPhone, %i wide, text of %f: nobody touched a wheel, so no month, day or year is chosen and Continue waits', async (width, fontScale) => {
    const { r, chosen } = await page(width, fontScale);
    expect({ chosen: chosen(), continueWaits: r.getByTestId('consult-continue').props.accessibilityState?.disabled }).toEqual({ chosen: [null, null, null], continueWaits: true });
  });

it('Samsung, 360 wide, 3 pixels a point: the snap (cut to whole pixels by ReactScrollViewManager.kt) is the row', async () => {
  window(360, 1.3);
  const { r } = await page(360, 1.3);
  const row = r.getByTestId('wheel-dob-year-scroll', HIDDEN).props.snapToInterval as number;
  expect(Math.trunc(Math.fround(row) * PIXELS)).toBeCloseTo(row * PIXELS, 5);
});
