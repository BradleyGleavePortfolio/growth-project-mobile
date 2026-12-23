/**
 * LO-1142-r2 B1: on a phone the answer and the buttons of the connect sheet go off the bottom of the screen as soon as the
 * answer is too long for the room (never to merge).
 *
 * The words (flexShrink 1000, minHeight 40) and the foot (flexShrink 1) both give way. A browser takes the words to 40 and
 * then lets the answer scroll. The phone's layout engine does not. ReactCommon/yoga/yoga/algorithm/CalculateLayout.cpp,
 * distributeFreeSpaceFirstPass (line 821): the words hit their least height and leave the count of shrink factors, and the
 * foot is then asked, in the same loop, to take the whole missing room, not what is left of it. It falls under its own
 * padding and is held as well. Both held, the missing room turns positive (line 905), and in the second pass (line 629)
 * nobody shrinks at all: the words keep their full height and push the foot out under the bottom edge.
 *
 * `share` below is those two passes for a column. The styles come from the drawn sheet, the heights of the texts from the
 * app's own web render at each size. The same numbers in the engine itself (compiled from node_modules) give the same places.
 */
import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';

const mockStart = jest.fn();
jest.mock('../../../../hooks/useWearableConnections', () => ({
  useStartOauth: () => ({ mutateAsync: (p: unknown) => mockStart(p), isPending: false }),
  useInvalidateWearableConnections: () => jest.fn(),
}));
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn() }));
jest.mock('../../../../lib/consultation/report', () => ({ reportUnexpected: jest.fn() }));
jest.mock('../../../../services/authActions', () => ({ signOut: jest.fn() }));
const mockAsk = jest.fn();
jest.mock('../../../../services/health/onDeviceConnect', () => ({
  connectOnDeviceProvider: () => mockAsk(), openHealthConnectPermissions: jest.fn(), openHealthConnectStore: jest.fn(),
}));
jest.mock('../../../../services/health/onDeviceSync', () => ({
  ...jest.requireActual('../../../../services/health/onDeviceSync'),
  deviceSourceFor: (p: string) => (p === 'APPLE_HEALTHKIT' ? p : 'HEALTH_CONNECT'),
  beginOnDeviceConnect: async () => ({ userId: 'u1', assertCurrent: async () => undefined, throwIfStopped: () => undefined, cancel: () => undefined }),
  connectOnDevice: async (source: string) => ({ kind: 'imported', source, connectionId: 'c1', complete: true, postedCount: 0 }),
}));
jest.mock('../../../../config/healthConnect', () => ({ ...jest.requireActual('../../../../config/healthConnect'), isHealthConnectProviderDisabled: () => false }));

import ConnectProviderSheet from '../ConnectProviderSheet';

type Host = { type: string; props: Record<string, unknown>; parent: Host | null; children: Array<Host | string> };
type S = Record<string, number | string | undefined>;
const flat = (n: unknown) => (StyleSheet.flatten((n as Host).props.style as never) ?? {}) as S;
const kids = (n: Host) => (n.children ?? []).filter((c): c is Host => typeof c === 'object' && c != null);
const isScroll = (n: Host) => /ScrollView/.test(String(n.type));
const num = (v: unknown, or = 0) => (typeof v === 'number' ? v : or);
const pad = (s: S, side: 'Top' | 'Bottom') => num(s[`padding${side}`], num(s.paddingVertical, num(s.padding)));
const gapOf = (s: S) => num(s.marginTop, num(s.marginVertical, num(s.margin))) + num(s.marginBottom, num(s.marginVertical, num(s.margin)));

interface Child { basis: number; shrink: number; least: number; most: number }
/** Yoga's two passes over the children of a column (CalculateLayout.cpp:821-905 and 629-815); nobody grows here. */
function share(children: Child[], room: number): number[] {
  let free = room - children.reduce((a, c) => a + c.basis, 0);
  let total = -children.reduce((a, c) => a + c.shrink * c.basis, 0);
  const held = (c: Child, v: number) => Math.max(c.least, Math.min(c.most, v));
  let delta = 0;
  if (free < 0) {
    for (const c of children) {
      const f = -c.shrink * c.basis;
      if (f === 0) continue;
      const want = c.basis + (free / total) * f;
      const got = held(c, want);
      if (want !== got) { delta += got - c.basis; total -= f; }
    }
    free -= delta;
  }
  return children.map((c) => {
    const f = -c.shrink * c.basis;
    if (free >= 0 || f === 0) return c.basis;
    return held(c, total === 0 ? c.basis + f : c.basis + (free / total) * f);
  });
}

type Heights = { head: number; body: number; note: number; answer: number; buttons: number[] };

/** Where the answer and the last button of the drawn sheet end, on a phone `height` high. */
function places(phone: { height: number; text: Heights }) {
  const { height, text } = phone;
  const title = screen.getByRole('header') as unknown as Host;
  let words = title.parent!;
  while (!isScroll(words)) words = words.parent!;
  const sheet = words.parent!;
  const box = flat(sheet);
  const most = (v: unknown, of: number) => (typeof v === 'string' && v.endsWith('%') ? (parseFloat(v) / 100) * of : num(v, Infinity));
  const room = most(box.maxHeight, height) - pad(box, 'Top') - pad(box, 'Bottom');
  const answer = screen.getByRole('alert') as unknown as Host;
  let answerBox = answer.parent!;
  while (answerBox !== sheet && !isScroll(answerBox)) answerBox = answerBox.parent!;
  const buttons = screen.getAllByRole('button').filter((b) => b.props.accessibilityLabel !== 'Dismiss') as unknown as Host[];
  const foot = buttons[0].parent!;
  expect(foot.parent).toBe(sheet);
  expect(isScroll(answerBox)).toBe(true);

  const wordsBasis = text.head + 12 + text.body + (text.note ? 16 + text.note : 0);
  const child = (n: Host, basis: number): Child => {
    const s = flat(n);
    const basisCap = Math.min(basis, room, most(s.maxHeight, height));
    return { basis: basisCap, shrink: num(s.flexShrink, isScroll(n) ? 1 : 0), least: Math.max(num(s.minHeight), pad(s, 'Top') + pad(s, 'Bottom')), most: most(s.maxHeight, height) };
  };
  const buttonOuter = buttons.map((b, i) => text.buttons[i] + gapOf(flat(b)));
  const answerChild = child(answerBox, text.answer + gapOf(flat(answer)));
  const footPad = pad(flat(foot), 'Top') + pad(flat(foot), 'Bottom');
  const footBasis = footPad + answerChild.basis + buttonOuter.reduce((a, b) => a + b, 0);
  const others = kids(sheet).filter((k) => k !== words && k !== foot);
  const rest = others.reduce((a, k) => a + num(flat(k).height) + gapOf(flat(k)), 0);
  const [wordsHeight, footHeight] = share([child(words, wordsBasis), child(foot, footBasis)], room - rest);
  const [answerHeight] = share([answerChild, ...buttonOuter.map((b) => ({ basis: b, shrink: 0, least: 0, most: Infinity }))], footHeight - footPad);
  const used = Math.min(room, rest + wordsHeight + footHeight);
  const top = height - used - pad(box, 'Top') - pad(box, 'Bottom');
  const answerTop = top + pad(box, 'Top') + rest + wordsHeight + pad(flat(foot), 'Top');
  return { answerTop, answerInSight: Math.min(height, answerTop + answerHeight) - answerTop, lastButtonEnds: answerTop + answerHeight + buttonOuter.reduce((a, b) => a + b, 0) };
}

const REFUSED = /^Health Connect access wasn't allowed/;
const NOTHING = /connected.*no data from the last 30 days/;

it.each([
  // It holds where the words have room to give.
  ['Oura with no signal', 'OURA', '360 by 640, text at 200 percent', 640, 'offline', /couldn't be reached/, { head: 120, body: 260, note: 0, answer: 264, buttons: [76, 78] }],
  ['Health Connect refused', 'HEALTH_CONNECT', '360 by 640, text at 130 percent', 640, 'denied', REFUSED, { head: 78, body: 101.4, note: 340.5, answer: 171.6, buttons: [57.8, 59.8] }],
  // It does not where the answer has to scroll.
  ['Samsung Health with no data yet', 'SAMSUNG_HEALTH', '360 by 640, text at 130 percent', 640, 'granted', NOTHING, { head: 78, body: 135.2, note: 397.7, answer: 343.1, buttons: [57.8, 59.8] }],
  ['Health Connect refused', 'HEALTH_CONNECT', '360 by 640, text at 200 percent', 640, 'denied', REFUSED, { head: 180, body: 260, note: 774, answer: 396, buttons: [128, 78] }],
  ['Health Connect refused', 'HEALTH_CONNECT', '360 by 800, text at 200 percent', 800, 'denied', REFUSED, { head: 180, body: 260, note: 774, answer: 396, buttons: [128, 78] }],
  ['Health Connect with no data yet', 'HEALTH_CONNECT', '390 by 844, text at 200 percent', 844, 'granted', NOTHING, { head: 180, body: 260, note: 642, answer: 528, buttons: [128, 78] }],
  ['Apple Health with no data yet', 'APPLE_HEALTHKIT', '375 by 667, the first accessibility size of an iPhone', 667, 'granted', NOTHING, { head: 107.2, body: 185.8, note: 576.2, answer: 393, buttons: [72.4] }],
] as const)('%s (%s), %s: the answer and the buttons are on the screen', async (_what, provider, _size, height, outcome, says, text) => {
  Dimensions.set({ window: { width: 390, height, scale: 2, fontScale: 1 } });
  mockStart.mockRejectedValue(Object.assign(new Error('Network Error'), { isAxiosError: true }));
  mockAsk.mockResolvedValue(outcome);
  await render(<ConnectProviderSheet provider={provider} visible onClose={jest.fn()} onConnected={jest.fn()} />);
  await fireEvent.press(screen.getByLabelText(/^Continue connecting/));
  await screen.findByRole('alert');
  expect(screen.getByText(says)).toBeTruthy();
  const at = places({ height, text: text as unknown as Heights });
  // At least three lines of the answer, and every button above the bottom edge.
  expect(at.answerInSight).toBeGreaterThanOrEqual(60);
  expect(at.lastButtonEnds).toBeLessThanOrEqual(height);
});
