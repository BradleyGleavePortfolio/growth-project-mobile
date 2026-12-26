/**
 * SHEET-SCROLL-M: the question sheet (StyleCSheet) on a whole phone, laid out by the phone's own engine (takePhone), on
 * five phones, at five text sizes, with and without a home button. The number at the start of each name is the point of
 * the order. `Today` is the sheet of phone main ae1d18ed3, line for line: where it fits, the new one stands as it did.
 */
import React from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { takePhone, type Phone, type Place } from '../../../testSupport/openOnPhone';

const mockPhone = { width: 390, height: 844, scale: 3, fontScale: 1, top: 62, bottom: 34, online: true };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockPhone }) }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockPhone.online }));
jest.mock('../../haptics/haptics.service', () => ({ HapticService: { softImpact: jest.fn(), error: jest.fn() } }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size }: { size: number }) => <Box style={{ width: size, height: size }} /> };
});

import { StyleCSheet, StyleCThumb, useBottomInset } from '../StyleCPage';
import { layout, lightTokens, radius, typography } from '../../../theme/tokens';

type Words = { title: string; body: string; action: string; link: string };
const ADDED = { title: 'Added to Grocery List', action: 'View List', link: 'OK' };
const TIPS = 'They will not come back on their own. You can see them again in Settings.';
const SKIP = { title: 'Skip the tips?', action: 'Skip tips', link: 'Keep going' };
/** The words of the Prep guide, of a planned meal and of the tour's card, and a sentence twice as long. */
const WORDS: Record<string, Words> = {
  'prep guide': { ...ADDED, body: '24 ingredients added to your grocery list.' },
  'planned meal': { ...ADDED, body: '1 ingredient added to your grocery list.' },
  tips: { ...SKIP, body: TIPS },
  'twice as long': { ...SKIP, body: `${TIPS} ${TIPS}` },
};
const PHONES: Array<[number, number]> = [[320, 568], [375, 667], [390, 844]];
const TEXTS = [1, 1.3, 2, 2.35, 3.1];
const EDGES = [{ top: 20, bottom: 0 }, { top: 62, bottom: 34 }]; // with a home button, without one
const ROOM = 44;
const NEAR = 0.34; // a third of a point: one dot of the glass

type Host = { type: string; props: Record<string, unknown>; parent: Host | null; children: Array<Host | string> };
let hand: Awaited<ReturnType<typeof takePhone<Awaited<ReturnType<typeof render>>>>>;
const glass = (to: Partial<Phone>): Phone => Object.assign(mockPhone, to);
const act1 = jest.fn(), close = jest.fn();
const sheet = (words: Words, visible = true) => <StyleCSheet visible={visible} icon="cart-outline" {...words} onAction={act1} onClose={close} />;
const hidden = { includeHiddenElements: true };

/** The parts of the sheet that is open, and the box each of them stands in. */
function parts({ title, body, action, link }: Words) {
  const host = (part: unknown) => part as Host;
  const around = (part: Host, is: (one: Host) => boolean) => { let at = part.parent; while (at && !is(at)) at = at.parent; return at; };
  const { v } = hand;
  const of = {
    scrim: host(v.getByTestId('stylec-scrim', hidden)), picture: host(v.getByTestId('stylec-thumb', hidden)),
    title: host(v.getByText(title)), body: host(v.getByText(body)),
    button: host(v.getByRole('button', { name: action })), link: host(v.getByRole('button', { name: link })),
    buttonWord: host(v.getByText(action)), linkWord: host(v.getByText(link)),
  };
  const rolls = (part: Host) => around(part, (one) => /ScrollView/.test(one.type));
  return { of, rolls, whole: around(of.title, (one) => one.props.accessibilityViewIsModal === true)! };
}
const at = (part: Host): Place => hand.at(part);
const end = (part: Host) => at(part).y + at(part).height;
/** Goes through the table on one phone; `look` says what is wrong in a cell. */
async function table([width, height]: [number, number], look: (words: Words, phone: Phone) => Promise<string[]> | string[], page = sheet): Promise<string[]> {
  const wrong: string[] = [];
  for (const edges of EDGES) for (const fontScale of TEXTS) for (const [name, words] of Object.entries(WORDS)) {
    const phone = glass({ width, height, fontScale, ...edges });
    await hand.open(page(words), phone);
    wrong.push(...(await look(words, phone)).map((what) => `${width} by ${height}, top ${edges.top}, ${fontScale * 100} percent, ${name}: ${what}`));
  }
  return wrong;
}

jest.setTimeout(600000);
describe('BREAK 03 the page’s inset, not the window’s', () => { it('is named', () => undefined); });
beforeEach(async () => { jest.clearAllMocks(); hand = await takePhone({ render, act }, glass({ online: true })); });
afterEach(async () => { await hand.v.unmount(); });

describe.each(PHONES)('on %i by %i', (...size) => {
  it('1 and 3. at least 44 of the dim page stay above the sheet, under the status bar, and a tap there closes it', async () => {
    expect(await table(size, async (words, phone) => {
      const { of, whole } = parts(words);
      const wrong: string[] = [];
      if (at(whole).y < phone.top + ROOM - NEAR) wrong.push(`the sheet starts at ${at(whole).y}`);
      if (Math.abs(end(whole) - phone.height) > NEAR) wrong.push(`the sheet ends at ${end(whole)}`);
      if (at(of.scrim).y !== 0 || Math.abs(end(of.scrim) - at(whole).y - radius.sheet) > NEAR) wrong.push(`the dim page goes from ${at(of.scrim).y} to ${end(of.scrim)}, the sheet starts at ${at(whole).y}`);
      close.mockClear();
      await fireEvent.press(of.scrim as never);
      if (close.mock.calls.length !== 1) wrong.push('a tap on the dim page does not close it');
      return wrong;
    })).toEqual([]);
  });

  it('2 and 3. button and link stay in sight, whole, 44 high and apart, and the rest scrolls; a foot of more than half scrolls too', async () => {
    expect(await table(size, (words, phone) => {
      const { of, rolls, whole } = parts(words);
      const wrong: string[] = [];
      const middle = rolls(of.title);
      const foot = end(of.link) - at(of.button).y;
      const half = (phone.height - phone.top - ROOM) / 2;
      // Everything in its order, nothing over the next, each word whole in its button.
      const order = [of.picture, of.title, of.body, of.button, of.link];
      order.slice(1).forEach((part, i) => { if (rolls(part) === rolls(order[i]) && at(part).y < end(order[i]) - NEAR) wrong.push(`${i + 1} begins at ${at(part).y}, ${i} ends at ${end(order[i])}`); });
      for (const [part, word] of [[of.button, of.buttonWord], [of.link, of.linkWord]]) {
        if (at(part).height < ROOM) wrong.push(`a button is ${at(part).height} high`);
        if (at(word).y < at(part).y - NEAR || end(word) > end(part) + NEAR) wrong.push(`a word from ${at(word).y} to ${end(word)} in a button from ${at(part).y} to ${end(part)}`);
        if (at(word).x < 0 || at(word).x + at(word).width > phone.width) wrong.push('a word runs over the side');
      }
      if (!middle) return [...wrong, `nothing scrolls; the link ends at ${end(of.link)}`];
      if (rolls(of.picture) !== middle || rolls(of.body) !== middle) wrong.push('picture, title and sentence do not scroll together');
      if (at(middle).x !== 0 || at(middle).width !== phone.width) wrong.push(`the scroll bar stands at ${at(middle).x + at(middle).width}`);
      const inside = middle.children[0] as Host;
      const last = foot > half ? of.link : of.body;
      if (Math.abs(at(inside).y - at(middle).y) > NEAR || end(inside) < end(last) - NEAR) wrong.push(`it scrolls from ${at(inside).y} to ${end(inside)}, the last part ends at ${end(last)}`);
      if (foot > half) {
        if (rolls(of.button) !== middle || rolls(of.link) !== middle) wrong.push(`a foot of ${foot} stands still, half is ${half}`);
        if (end(middle) > phone.height - phone.bottom + NEAR) wrong.push(`it scrolls down to ${end(middle)}`);
      } else {
        if (rolls(of.button) || rolls(of.link)) wrong.push(`a foot of ${foot} scrolls, half is ${half}`);
        if (at(of.button).y < end(middle) - NEAR) wrong.push(`the button begins at ${at(of.button).y}, the words end at ${end(middle)}`);
        if (end(of.link) > phone.height - phone.bottom + NEAR) wrong.push(`the link ends at ${end(of.link)}`);
      }
      // What is seen of the words is never less than the picture is high.
      if (at(middle).height < 72 || at(whole).y > at(middle).y) wrong.push(`${at(middle).height} of the words are in sight`);
      return wrong;
    })).toEqual([]);
  });

  it('4. where the sheet of today fits, each part stands where it stood, and nothing scrolls or bounces', async () => {
    const places: Record<string, Place[]> = {};
    const key = (words: Words, phone: Phone) => JSON.stringify([words, phone.top, phone.fontScale]);
    const all = (words: Words) => { const { of, whole } = parts(words); return [whole, ...Object.values(of)].map((part) => { const { x, y, width, height } = at(part); return { x, y, width, height }; }); };
    await table(size, (words, phone) => { if (at(parts(words).whole).y >= phone.top + ROOM) places[key(words, phone)] = all(words); return []; }, today);
    const fits = Object.keys(places);
    expect(fits.length).toBeGreaterThanOrEqual(14); // of 40: all at 100 percent, and at 130 all but the longest on the smallest phone
    expect(await table(size, (words, phone) => {
      const before = places[key(words, phone)];
      if (!before) return [];
      const wrong = all(words).flatMap((now, i) => (Object.keys(now) as Array<keyof Place>).some((side) => Math.abs(now[side] - before[i][side]) > NEAR) ? [`part ${i} was ${JSON.stringify(before[i])}, is ${JSON.stringify(now)}`] : []);
      const middle = parts(words).rolls(parts(words).of.title);
      if (middle && at(middle.children[0] as Host).height > at(middle).height) wrong.push(`${at(middle.children[0] as Host).height} scroll in ${at(middle).height}`);
      if (middle && middle.props.alwaysBounceVertical !== false) wrong.push('it bounces');
      return wrong;
    })).toEqual([]);
  });
});

it('1. under the offline band too: the sheet is a window of its own and counts from the clock', async () => {
  const phone = glass({ width: 375, height: 667, fontScale: 3.1, top: 62, bottom: 34, online: false });
  await hand.open(sheet(WORDS.tips), phone);
  expect(at(parts(WORDS.tips).whole).y).toBeCloseTo(62 + ROOM, 0);
});

it('2. the border: the foot scrolls with the rest on 320 by 568 at 310 percent and nowhere else in the table', async () => {
  const scrolled = new Set<string>();
  for (const size of PHONES) await table(size, (words, phone) => { const { of, rolls } = parts(words); if (rolls(of.button)) scrolled.add(`${phone.width} at ${phone.fontScale}`); return []; });
  expect([...scrolled]).toEqual(['320 at 3.1']);
});

it.each([['a foot that stands', 390, 844, 1], ['a foot that scrolls', 320, 568, 3.1]])('5. %s: a screen reader hears title, sentence, button and link, and nothing behind; Back and the link close it', async (_name, width, height, fontScale) => {
  await hand.open(sheet(WORDS.tips), glass({ width, height, fontScale, top: 62, bottom: 34 }));
  const { of, whole } = parts(WORDS.tips);
  const heard: string[] = [];
  const walk = (part: Host | string) => {
    if (typeof part === 'string' || part.props.accessibilityElementsHidden) return;
    const button = part.props.accessibilityRole === 'button';
    if (button || part.type === 'Text') heard.push(`${String(part.props.accessibilityRole ?? 'text')} ${String(part.props.accessibilityLabel ?? part.children)}`);
    if (!button) part.children.forEach(walk);
  };
  walk(whole);
  expect(heard).toEqual(['header Skip the tips?', `text ${TIPS}`, 'button Skip tips', 'button Keep going']);
  expect(of.scrim.props).toMatchObject({ accessible: false, importantForAccessibility: 'no' });
  let frame: Host | null = whole;
  while (frame && frame.type !== 'Modal') frame = frame.parent;
  await act(async () => { (frame!.props.onRequestClose as () => void)(); });
  expect(close).toHaveBeenCalledTimes(1);
  await fireEvent.press(of.link as never);
  expect(close).toHaveBeenCalledTimes(2);
  expect(act1).not.toHaveBeenCalled();
  await fireEvent.press(of.button as never);
  expect(act1).toHaveBeenCalledTimes(1);
});

it('6. it stands at its top each time it opens: an iPhone keeps the closed sheet, and its place, until it has slid away', async () => {
  const scrollTo = ScrollView.prototype.scrollTo as jest.Mock;
  const view = await render(sheet(WORDS.tips));
  for (const times of [1, 2, 3]) {
    expect(scrollTo.mock.calls).toEqual(Array.from({ length: times }, () => [{ y: 0, animated: false }]));
    await view.rerender(sheet({ ...WORDS.tips, body: `drawn again ${times}` })); // new words in an open sheet move nothing
    await view.rerender(sheet(WORDS.tips, false));
    expect(scrollTo).toHaveBeenCalledTimes(times);
    await view.rerender(sheet(WORDS.tips));
  }
  await view.unmount();
});

/** StyleCSheet of phone main ae1d18ed3 (src/ui/layout/StyleCPage.tsx:134-165 and its styles), without colours. */
function Today({ title, body, action, link }: Words) {
  const bottom = useBottomInset();
  const centred = { textAlign: 'center' } as const;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <Pressable testID="stylec-scrim" style={{ flex: 1, marginBottom: -radius.sheet }} onPress={close} accessible={false} importantForAccessibility="no" />
      <View accessibilityViewIsModal style={{ alignItems: 'center', borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: layout.gutter, paddingTop: 10, backgroundColor: lightTokens.bgPrimary, paddingBottom: bottom + 12 }}>
        <View style={{ width: 40, height: 5, borderRadius: radius.chip, marginBottom: 22 }} />
        <StyleCThumb icon="cart-outline" size={72} />
        <Text accessibilityRole="header" style={[typography.h2, centred, { fontSize: 27, lineHeight: 32.4, letterSpacing: 0, marginTop: 18, fontFamily: 'CormorantGaramond_500Medium', fontWeight: '500' }]}>{title}</Text>
        <Text style={[typography.body, centred, { marginTop: 8, marginBottom: 22, lineHeight: 23.2, letterSpacing: 0 }]}>{body}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={action} style={{ alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', borderRadius: radius.card, paddingHorizontal: 16, paddingVertical: 12, minHeight: 56 * Math.max(1, mockPhone.fontScale * 0.9) }}>
          <Text maxFontSizeMultiplier={1.6} style={[typography.h4, centred, { fontFamily: 'Inter_600SemiBold', fontWeight: '600', letterSpacing: 0 }]}>{action}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={link} style={{ alignSelf: 'center', minHeight: layout.touchMin, justifyContent: 'center', paddingTop: 14, paddingBottom: 4, paddingHorizontal: 4 }}>
          <Text style={{ ...typography.bodyMd, lineHeight: 22, letterSpacing: 0 }}>{link}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}
const today = (words: Words) => <Today {...words} />;
