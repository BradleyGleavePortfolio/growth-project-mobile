/**
 * PAYPAGES-C-M fix round 2. Your plan is paused, Email support on a phone without a mail app: the page moves up to the
 * answer only by what is missing, so what stood below the answer (Sign out, which asks nothing) never comes to rest
 * where the finger is, at any place the pressed row can stand, the strip of the home bar included. The numbers are the
 * ones of the built page. With a mail app nothing opens and nothing moves. Twelve points stand between the answer and
 * Sign out, so a second tap that lands a little lower does not meet it either, on an iPhone and on an Android phone.
 */
import React from 'react';
import { Alert, Linking, ScrollView, StyleSheet, type ViewStyle } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

let mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('../../../components/StatusBarBand', () => ({ useStatusBarBand: jest.fn(), useStatusBarBandWhile: jest.fn() }));
jest.mock('../../../theme/ThemeProvider', () => {
  const tokens = jest.requireActual('../../../theme/tokens').default;
  return { useTheme: () => ({ colors: {}, semanticColors: tokens.lightTokens, tokens, colorScheme: 'light' }) };
});

import { DunningLockoutScreen } from '../DunningLockoutScreen';
import type { ClientDunningStatus } from '../dunningApi';

type Node = { props: Record<string, unknown>; parent: Node | null };
const placed = (n: unknown): Node => {
  let p = n as Node | null;
  while (p && typeof p.props.onLayout !== 'function') p = p.parent;
  return p as Node;
};
const STATUS = {
  enabled: true, state: 'locked', kind: 'payment', reason: null, purchase_id: 'p1', amount_cents: 14900, currency: 'usd', failed_at: '2026-10-02T15:00:00Z',
  lockout_at: null, locked_at: '2026-10-12T15:00:00Z', day: 12, coach_name: 'Sam', card_last4: '4242', card_brand: 'visa',
} as unknown as ClientDunningStatus;
const noop = jest.fn();

/** Places in the page, from its top: the rows, one row's height, the row of Email support, the answer's height, the length. */
interface Phone { width: number; height: number; bar: number; text: number; from: number; rows: number; row: number; support: number; answer: number; long: number }
const PHONES: [string, Phone][] = [
  ['360 by 640', { width: 360, height: 640, bar: 24, text: 1, from: 136, rows: 336, row: 56, support: 655, answer: 152, long: 983 }],
  ['375 by 667', { width: 375, height: 667, bar: 0, text: 1, from: 132, rows: 336, row: 56, support: 655, answer: 152, long: 975 }],
  ['390 by 844', { width: 390, height: 844, bar: 34, text: 1, from: 159, rows: 336, row: 56, support: 655, answer: 152, long: 993 }],
  ['360 by 640, text at 130 percent', { width: 360, height: 640, bar: 24, text: 1.3, from: 149, rows: 484, row: 58, support: 851, answer: 202, long: 1265 }],
  ['320 by 568, text at 145 percent, with a reference to send', { width: 320, height: 568, bar: 0, text: 1.45, from: 184, rows: 702, row: 61, support: 1125, answer: 362, long: 1703 }],
];

const REFERENCE = '7b1c2d3e-4f50-4a61-9b72-8c93d0e4f5a6';
/** Presses Email support with the row at `rowAt` on the phone; `again`: what it opened stands there already; `grows`: its words get longer after it opened;
 *  `status`: an Android phone, where React Native counts a place in the window from under a status bar this high; `less`: its window is given shorter. */
async function pressAt(p: Phone, rowAt: number, { again = false, mailApp = false, grows = 0, status = 0, less = 0 } = {}) {
  mockWindow = { width: p.width, height: p.height - less, scale: 3, fontScale: p.text };
  jest.spyOn(Linking, 'openURL').mockImplementation(async () => { if (!mailApp) throw new Error('no mail app'); return true; });
  const start = p.support - (rowAt - p.from);
  let offset = start;
  let tall = p.answer;
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((o) => { offset = Math.max(0, Math.min((o as { y: number }).y, p.long - (p.height - p.from))); });
  const native = jest.requireActual('@react-native/jest-preset/jest/MockNativeMethods').default as { measureInWindow: jest.Mock };
  native.measureInWindow.mockImplementation(function measure(this: { props?: object } | undefined, cb: (...a: number[]) => void) {
    if (this?.props && 'contentContainerStyle' in this.props) cb(0, p.from - status, p.width, p.height - p.from);
    else cb(24, p.from + p.support + p.row - offset - status, p.width - 48, tall);
  });
  const s = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 24, bottom: p.bar, left: 0, right: 0 }}>
      <DunningLockoutScreen status={STATUS} loadError={null} refreshing={false} onRefresh={noop} onUpdateCard={noop} onEndPlan={noop} onMessageCoach={noop}
        onOpenDataExport={noop} onOpenDeleteAccount={noop} onSignOut={noop} supportReference={p.answer > 300 ? REFERENCE : null} />
    </SafeAreaInsetsContext.Provider>,
  );
  const layout = (n: unknown, y: number, height: number) => fireEvent(n as never, 'layout', { nativeEvent: { layout: { x: 0, y, width: p.width - 48, height } } });
  await layout(placed(s.getByTestId('dunning-lockout-support')), p.rows, 431);
  let opened = false;
  let room: unknown = null;
  let below = 0; // the empty room between the answer and Sign out
  for (const _press of again ? [1, 2] : [1]) {
    offset = start;
    await fireEvent.press(s.getByTestId('dunning-lockout-support'));
    const answer = s.queryByTestId('dunning-lockout-support-fallback');
    opened = !!answer;
    for (tall of answer ? (grows ? [p.answer - grows, p.answer] : [p.answer]) : []) await layout(placed(answer), p.support + p.row - p.rows, tall);
  }
  if (opened) {
    // The second tap can meet the answer's own "Copy address": its words get shorter then, its room does not.
    const style = () => StyleSheet.flatten(placed(s.getByTestId('dunning-lockout-support-fallback')).props.style as ViewStyle | undefined);
    below = Number(style()?.marginBottom ?? 0);
    await fireEvent.press(s.getByTestId('dunning-lockout-support-fallback-copy'));
    expect(s.getByText(/^Address copied/)).toBeTruthy();
    room = style()?.minHeight;
    expect(Number(style()?.marginBottom ?? 0)).toBe(below);
  }
  await s.unmount();
  const at = (y: number) => p.from + y - offset;
  return { opened, room, moved: offset - start, answerTop: at(p.support + p.row), answerEnd: at(p.support + p.row + p.answer), signOut: at(p.support + p.row + p.answer) + below };
}

describe.each(PHONES)('Email support on the paused page at %s', (_name, p) => {
  /** Every place of the row, from its first points at the lower edge up to as far as the page scrolls. */
  const places = (long: number) => {
    const last = p.from + Math.max(12 - p.row, p.support - (long - (p.height - p.from)));
    return Array.from({ length: Math.floor((p.height - 12 - last) / 20) + 1 }, (_, i) => p.height - 12 - i * 20);
  };

  it.each([['pressed once', false], ['pressed again under the open answer', true]] as const)(
    '%s: no other row comes to rest where the finger is, and the answer is in sight', async (_what, again) => {
      const all = places(again ? p.long : p.long - p.answer);
      expect(all.length).toBeGreaterThan(5);
      for (const rowAt of all) {
        const r = await pressAt(p, rowAt, { again });
        const lowest = Math.min(rowAt + p.row, p.height); // the lowest point of the row a finger can press
        expect({ rowAt, under: r.answerEnd < lowest ? 'Sign out' : r.moved < 0 ? 'Delete my account' : null }).toEqual({ rowAt, under: null });
        const missing = rowAt + p.row + p.answer - (p.height - p.bar);
        expect(r.moved).toBeLessThanOrEqual(Math.max(0, missing)); // only what is missing, nothing when it is in sight
        // Whole over the strip of the home bar, or as far into it as the pressed row stood; one too tall for that shows its start.
        if (r.answerTop - p.from > 120) expect(r.answerEnd).toBeLessThanOrEqual(Math.max(p.height - p.bar, lowest));
      }
    });

  it.each([
    ['an iPhone', {}],
    ['Android, a status bar of 24 points', { status: 24 }],
    ['Android, a status bar of 36 points', { status: 36 }],
    ['Android, a status bar of 48 points', { status: 48 }],
    ['Android 14 and older, the window given without its bars', { status: 36, less: 36 + p.bar }],
  ])('%s: a second tap up to 8 points lower does not meet Sign out, and the answer ends over the home bar', async (_what, phone) => {
    const strip = [2, 10, 18, 26].map((over) => p.height - over - p.row); // the row ends that far over the edge of the glass
    for (const rowAt of [...strip, ...places(p.long - p.answer)]) {
      const r = await pressAt(p, rowAt, phone);
      const lowest = Math.min(rowAt + p.row, p.height);
      const second = Math.min(lowest + 8, p.height - 1);
      expect({ rowAt, second, under: r.signOut <= second ? 'Sign out' : null }).toEqual({ rowAt, second, under: null });
      expect(r.signOut - r.answerEnd).toBe(12);
      if (r.answerTop - p.from > 120) expect(r.answerEnd).toBeLessThanOrEqual(Math.max(p.height - p.bar, lowest));
      expect(r.moved).toBeLessThanOrEqual(Math.max(0, rowAt + p.row + p.answer - (p.height - p.bar)));
    }
  });

  it('"Address copied" is shorter: Sign out does not come up to the finger for it', async () => {
    expect(await pressAt(p, p.height - p.row)).toMatchObject({ opened: true, room: p.answer });
  });

  it('pressed while "Address copied" stands there: the longer words that follow are brought into sight too', async () => {
    const rowAt = p.height - p.bar - p.row;
    const r = await pressAt(p, rowAt, { grows: 40 });
    expect(r.answerEnd).toBe(p.answer < 300 ? p.height - p.bar : p.from + 120 + p.answer); // the tall one shows its start
  });

  it('with a mail app nothing opens and nothing moves', async () => {
    expect(await pressAt(p, p.height - 32, { mailApp: true })).toMatchObject({ opened: false, moved: 0 });
  });
});

it('End my plan keeps the place it had: a question stands between that press and its answer, so no second tap can follow', async () => {
  mockWindow = { width: 360, height: 640, scale: 3, fontScale: 1.3 };
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const moved: number[] = [];
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((o) => { moved.push((o as { y: number }).y); });
  const native = jest.requireActual('@react-native/jest-preset/jest/MockNativeMethods').default as { measureInWindow: jest.Mock };
  native.measureInWindow.mockImplementation(function measure(this: { props?: object } | undefined, cb: (...a: number[]) => void) {
    if (this?.props && 'contentContainerStyle' in this.props) cb(0, 149, 360, 491); else cb(24, 500, 312, 281);
  });
  const failed = async () => ({ ok: false as const, error: { code: 'CANCEL_INCOMPLETE' as const, message: 'Your plan did not finish ending.', reference: null, report: false } });
  const s = await render(
    <DunningLockoutScreen status={STATUS} loadError={null} refreshing={false} onRefresh={noop} onUpdateCard={noop} onEndPlan={failed} onMessageCoach={noop}
      onOpenDataExport={noop} onOpenDeleteAccount={noop} onSignOut={noop} supportReference={null} />,
  );
  await fireEvent.press(s.getByTestId('dunning-lockout-end-plan'));
  await act(async () => { (alert.mock.calls.at(-1)?.[2] as { onPress?: () => void }[])[1].onPress?.(); });
  const box = placed(await s.findByTestId('dunning-lockout-end-error'));
  expect(StyleSheet.flatten(box.props.style as ViewStyle)?.marginBottom ?? 0).toBe(0); // no row that signs out stands under it
  await fireEvent(box as never, 'layout', { nativeEvent: { layout: { x: 0, y: 520, width: 312, height: 281 } } });
  expect(moved).toEqual([400]);
});
