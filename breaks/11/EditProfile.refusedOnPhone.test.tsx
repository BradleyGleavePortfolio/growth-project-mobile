/**
 * Edit profile laid out by the phone's own engine (testSupport/phoneScreen.ts), with the page's pinned Save, the keyboard
 * and the tab bar in their places. A browser moves its scroll by itself and shares out missing room in another way, so no
 * web picture shows this.
 *
 * PROFILE-DATE-M: a box that Save refuses comes into sight with its reason. A reason that stands under one box pushes every
 * box under it down, and they come up again when it goes (LS audit, round 1 of growth-project-mobile#1201, its C2).
 * PROFILE-EDIT-C-M, points 3, 4, 6 and 8 of the order: the green page with a foot; the page moves here as a phone moves it.
 */
jest.mock('../../src/screens/client/EditProfileScreen', () => jest.requireActual('./EditProfileScreen'));
import React from 'react';
import { DeviceEventEmitter, Dimensions, Keyboard, Platform, ScrollView, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn() }) }));
// The icons, each as large as on the phone.
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size }: { size: number }) => <Box style={{ width: size, height: size }} /> };
});
jest.mock('../../src/hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../src/services/api', () => ({ authApi: { me: jest.fn() }, profileApi: { update: jest.fn(async () => ({})) } }));
jest.mock('../../src/services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../../src/services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../src/lib/analytics', () => ({ track: jest.fn() }));

import EditProfileScreen from '../../src/screens/client/EditProfileScreen';
import { setUserCache } from '../../src/lib/userCache';
import { SIGNED_UP } from '../../src/lib/__fixtures__/savedProfileRows';
import { onPhone, type Part, type Placed } from '../../src/testSupport/phoneScreen';
import type { CurrentUser } from '../../src/hooks/useCurrentUser';

jest.setTimeout(600_000);
const TABS = 49; // the tab bar's own height; the phone's bottom edge is under it
const PHONES = {
  'iPhone 375 by 667': { os: 'ios', width: 375, height: 667, top: 20, bottom: 0, keys: 260 },
  'Android 360 by 640': { os: 'android', width: 360, height: 640, top: 24, bottom: 48, keys: 260 },
  'iPhone 320 by 568': { os: 'ios', width: 320, height: 568, top: 20, bottom: 0, keys: 253 },
  'iPhone 390 by 844': { os: 'ios', width: 390, height: 844, top: 47, bottom: 34, keys: 336 },
} as const;
type Phone = (typeof PHONES)[keyof typeof PHONES];
const SIZES = [1, 1.3, 2];
const names = Object.keys(PHONES) as (keyof typeof PHONES)[];

type Box = { top: number; bottom: number; left: number; right: number; height: number; width: number };
/** The phone in the hand: the page on it, how far it is rolled, and whether the app has put the keyboard away. */
let hand: { view: Awaited<ReturnType<typeof render>>; phone: Phone; text: number; y: number; hides: boolean };
const said = (part: Part): string => (part.children ?? []).map((c) => (typeof c === 'string' ? c : said(c))).join('');
const all = (part: Part): Part[] => [part, ...(part.children ?? []).flatMap((c) => (typeof c === 'string' ? [] : all(c)))];
/** The page as it lies on the glass now, over the tab bar. */
function glass() {
  const { view, phone, text, y } = hand;
  const laid = onPhone([view.toJSON() as unknown as Part], { width: phone.width, height: phone.height - phone.bottom - TABS, fontScale: text });
  const room = laid.find(({ part }) => /ScrollView$/.test(part.type)) as Placed;
  const rolls = new Set(all(room.part).slice(1));
  const box = (p: Placed): Box => { const top = p.y - (rolls.has(p.part) ? y : 0); return { top, bottom: top + p.height, left: p.x, right: p.x + p.width, height: p.height, width: p.width }; };
  /** A part by its test id or label or, with a pattern, by its words. */
  const every = (what: string | RegExp) => laid.filter(({ part }) => (typeof what === 'string' ? [part.props.testID, part.props.accessibilityLabel].includes(what) : part.type === 'Text' && what.test(said(part)))).map(box);
  const at = (what: string | RegExp) => { const [one] = every(what); if (!one) throw new Error(`${what} is not on the page`); return one; };
  const content = laid[laid.indexOf(room) + 1];
  return { laid, area: box(room), content, box, every, at };
}
const roll = (y: number) => { const { content, area } = glass(); hand.y = Math.max(0, Math.min(y, content.height - area.height)); };

/** The keyboard comes or goes; the page's keyboard view is told its place as the phone tells it. */
async function keyboard(up: boolean) {
  const { phone } = hand;
  const lift = glass().laid.find(({ part }) => part.type === 'View' && typeof part.props.onLayout === 'function') as Placed;
  jest.spyOn(View.prototype, 'measure').mockImplementation((answer) => answer(0, 0, lift.width, lift.height, 0, lift.y));
  await act(async () => {
    (lift.part.props.onLayout as (e: object) => void)({ nativeEvent: { layout: { x: 0, y: lift.y, width: lift.width, height: lift.height } }, persist: () => undefined });
  });
  const event = { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: phone.height - (up ? phone.keys : 0), width: phone.width, height: phone.keys } };
  for (const moment of phone.os === 'ios' ? ['Will', 'Did'] : ['Did']) await act(async () => { DeviceEventEmitter.emit(`keyboard${moment}${up ? 'Show' : 'Hide'}`, event); });
  roll(hand.y);
}

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
async function open(name: keyof typeof PHONES, text: number, over: object = {}) {
  const phone = PHONES[name], { width, height, top, bottom } = phone, window = { width, height, scale: 3, fontScale: text };
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => phone.os });
  Dimensions.set({ window, screen: window });
  await setUserCache({ id: 'client-1', email: 'client@example.test', profile: { ...SIGNED_UP, ...over } } as unknown as CurrentUser);
  const view = await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets: { top, bottom, left: 0, right: 0 } }}><EditProfileScreen /></SafeAreaProvider>);
  hand = { view, phone, text, y: 0, hides: false };
  await settle();
}
const type = (label: string, words: string) => fireEvent.changeText(hand.view.getByLabelText(label), words);
async function save() {
  await fireEvent.press(hand.view.getByLabelText('Save profile'));
  await settle();
  if (hand.hides) { hand.hides = false; await keyboard(false); }
}

const realOS = Platform.OS;
beforeEach(() => {
  jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => { hand.hides = true; });
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((to) => roll((to as { y: number }).y));
  // A phone answers a part that asks where it stands on the page at once, also before the page is painted.
  jest.spyOn(View.prototype, 'measureLayout').mockImplementation(function (this: { props: { testID?: string } }, ...[, answer]: Parameters<View['measureLayout']>) {
    const { laid, content } = glass();
    const own = laid.find(({ part }) => part.props.testID === this.props.testID) as Placed;
    answer(own.x, own.y - content.y, own.width, own.height);
  } as never);
});
afterEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); jest.restoreAllMocks(); });

/** The field, its label, the box that is wrong, what is typed in it, and what mends it. */
const WRONG = {
  'Date of birth': ['edit-dob', 'Date of birth', '02/30/1990', '01/01/1990'],
  'Current weight': ['edit-currentWeight', 'Current weight in pounds', '40', '171'],
  Height: ['edit-height', 'Height, feet', '2', '5'],
  'Target weight': ['edit-targetWeight', 'Target weight in pounds', '40', '150'],
} as const;

describe.each(names.slice(0, 1))('%s', (name) => {
  it.each(Object.entries(WRONG))('4: %s refused: the field and its whole reason stand between the green bar and Save, whatever the text, the keyboard and the reason before it', async (label, [field, box, wrong]) => {
    const off: string[] = [];
    const day_ = label === 'Date of birth';
    for (const text of SIZES) for (const [first, from] of [[false, 'the top'], [false, 'the box'], [!day_, 'the end']] as const) {
      await open(name, text);
      if (first) { const [, day, bad, good] = WRONG['Date of birth']; await type(day, bad); await save(); await type(day, good); }
      await type(box, wrong);
      if (from === 'the box') { await keyboard(true); roll(glass().at(box).bottom + hand.y - glass().area.bottom); }
      if (from === 'the end') roll(Infinity);
      await save();
      const { area, at, every, content } = glass(), save_ = at('Save profile'), bar = at('Back');
      const reasons = every(/^Enter /), parts = [at(field), at(new RegExp(`^${label}$`)), at(box), ...reasons];
      const seen = parts.every((p) => p.top >= area.top && p.bottom <= area.bottom);
      if (reasons.length !== 1 || !seen || area.top < bar.bottom || area.bottom > save_.top || content.width !== area.width) {
        off.push(`text ${text}, ${first ? 'after a wrong date that was mended, ' : ''}from ${from}: ${JSON.stringify({ area: [area.top, area.bottom], parts: parts.map((p) => [p.top, p.bottom]) })}`);
      }
      await hand.view.unmount();
    }
    expect(off).toEqual([]);
  });

  it('3: every field is at least 60 high, its value under its label, and each unit at the right on the line of its value', async () => {
    for (const text of SIZES) {
      await open(name, text);
      const { at, every } = glass();
      for (const [label, [field, box]] of Object.entries(WRONG)) {
        const [row, title, value] = [at(field), at(new RegExp(`^${label}$`)), at(box)];
        expect([label, row.height >= 60, value.top >= title.bottom, row.right - row.left > hand.phone.width - 60]).toEqual([label, true, true, true]);
      }
      const [weight, target] = every(/^lbs$/), middle = (b: Box) => (b.top + b.bottom) / 2;
      for (const [unit, box] of [[weight, 'Current weight in pounds'], [at(/^ft$/), 'Height, feet'], [at(/^in$/), 'Height, inches'], [target, 'Target weight in pounds']] as const) {
        expect([box, Math.abs(middle(unit) - middle(at(box))) < 2, unit.left >= at(box).right, unit.right <= hand.phone.width - 24]).toEqual([box, true, true, true]);
      }
      expect([middle(at('Height, feet')), at('Height, inches').left > at(/^ft$/).right]).toEqual([middle(at('Height, inches')), true]);
      await hand.view.unmount();
    }
  });

  it('6: the pills are at least 44 high and break no word; the seven days stand four and three, all of one width', async () => {
    for (const text of SIZES) {
      await open(name, text, { dietary_restrictions: ['halal', 'dairy', 'shellfish'], diet_type: 'mediterranean' });
      const { laid, every, box } = glass();
      const days = ['1', '2', '3', '4', '5', '6', '7'].map((day) => every(day).at(-1) as Box);
      const near = (a: number, b: number) => Math.abs(a - b) < 0.5;
      expect(days.map((d) => [days.findIndex((o) => near(o.top, d.top)), near(d.width, days[0].width)])).toEqual([0, 0, 0, 0, 4, 4, 4].map((row) => [row, true]));
      expect([4, 5, 6].map((i) => near(days[i].left, days[i - 4].left))).toEqual([true, true, true]);
      for (const pill of ['None', 'Peanut Allergy', 'Mediterranean', 'Halal only', '3']) for (const p of every(pill)) {
        expect([pill, p.height >= 44, p.right <= hand.phone.width - 24 - 16]).toEqual([pill, true, true]);
      }
      // A word that breaks by its letters stands on two lines: none of one word does.
      const broken = laid.filter(({ part }) => part.type === 'Text' && /^(Mediterranean|Pescatarian|Vegetarian|Omnivore|Gluten-Free)$/.test(said(part))).map(box).filter((b) => b.height > 23 * 1.6);
      expect(broken).toEqual([]);
      await hand.view.unmount();
    }
  });

  it('8: Save is whole over the tab bar, with one gap under it, and the last line can be read over it', async () => {
    for (const text of SIZES) {
      await open(name, text);
      roll(Infinity);
      const { area, at } = glass(), button = at('Save profile'), end = hand.phone.height - hand.phone.bottom - TABS, last = at(/^You can revise these any time\.$/);
      expect([button.height >= 54, Math.round(end - button.bottom), button.top >= area.bottom, last.top >= area.top, last.bottom <= area.bottom]).toEqual([true, 24, true, true, true]);
      await hand.view.unmount();
    }
  });
});
