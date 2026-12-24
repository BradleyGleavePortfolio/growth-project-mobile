/** Review sweep (LO round 4): iPhones of v1, main's real component beside this one, on a phone that answers at once. */
import React, { useState } from 'react';
import { act, render } from '@testing-library/react-native';
import { takePhone, type Phone } from '../../../testSupport/openOnPhone';

const mockPhone = { width: 390, height: 844, scale: 2, fontScale: 1, top: 47, bottom: 34, online: true };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockPhone }) }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockPhone.online }));
jest.mock('../../ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size }: { size: number }) => <Box style={{ width: size, height: size }} /> };
});
import Now, { COMMUNITY_LOCK_BODY, COMMUNITY_LOCK_TITLE, ROMAN_LOCK_BODY, ROMAN_LOCK_TITLE } from '../JoinCoachState';
import Main from '../JoinCoachStateMain';
import { FormerCoachCard } from '../../community/FormerCoach';

const press = jest.fn();
const roman = (Page: typeof Now) => <Page roman title={ROMAN_LOCK_TITLE} body={ROMAN_LOCK_BODY} onBack={press} testID="lock" />;
const card = (name: string) => <FormerCoachCard name={name} onPress={press} testID="lock-card" />;
const community = (Page: typeof Now, name: string) => <Page title={COMMUNITY_LOCK_TITLE} body={COMMUNITY_LOCK_BODY} edges={['top']} extra={card(name)} testID="lock" />;

const PHONES = [[375, 667, 20, 0], [375, 812, 50, 34], [375, 812, 44, 34], [390, 844, 47, 34], [393, 852, 59, 34], [402, 874, 62, 34], [414, 736, 20, 0], [414, 896, 48, 34], [420, 912, 68, 34],
  [428, 926, 47, 34], [430, 932, 59, 34], [440, 956, 62, 34], [320, 568, 20, 0], [320, 693, 39, 28], [320, 693, 48, 28]] as const;
const TEXT = [0.823, 0.882, 0.941, 1, 1.118, 1.235, 1.353, 1.786, 2.143, 2.643, 3.143, 3.571];
const glass = (width: number, height: number, top: number, bottom: number, fontScale: number, online: boolean): Phone => Object.assign(mockPhone, { width, height, fontScale, top, bottom, online });
let hand: Awaited<ReturnType<typeof takePhone<Awaited<ReturnType<typeof render>>>>>;
let still: () => void;
const has = (id: string) => !!hand.v.queryByTestId(id, { includeHiddenElements: true });
const stands = () => (has('edge-seal') ? '0' : has('lock-footer') ? '1' : !has('lock-crisis') || hand.at('lock-crisis').y > hand.at(hand.v.getByText(ROMAN_LOCK_BODY)).y ? '2' : '3');
/** What a person sees of a part: main's fixed column hides nothing but what stands under its button. */
const fair = (id: string) => {
  const part = hand.at(id), area = hand.at('lock-scroll'), join = hand.at('lock-join');
  const pinned = has('lock-footer');
  const end = pinned ? join.y : area.y + area.height;
  const sees = Math.max(0, Math.min(part.y + part.height, end) - Math.max(part.y, area.y));
  const under = pinned ? Math.max(0, Math.min(part.y + part.height, mockPhone.height - 64 - mockPhone.bottom) - Math.max(part.y, join.y + join.height)) : 0;
  return { sees: sees + under, of: part.height, whole: sees + under > part.height - 0.01 };
};
const joinSees = () => {
  const join = hand.at('lock-join'), end = has('lock-footer') ? 1e9 : hand.at('lock-scroll').y + hand.at('lock-scroll').height;
  return Math.max(0, Math.min(join.y + join.height, end) - join.y) / join.height;
};
const r = Math.round;
jest.setTimeout(1200000);
beforeEach(async () => { hand = await takePhone({ render, act }, glass(390, 844, 47, 34, 1, true)); still = hand.answersAtOnce(); });
afterEach(async () => { still(); await hand.v.unmount(); });

const sweep = async (what: string, part: string, main: () => React.ReactElement, now: () => React.ReactElement) => {
  const less: string[] = [], moved: string[] = [], path: string[] = [], out: string[] = [], button: string[] = [];
  let cases = 0, mainWhole = 0, nowWhole = 0;
  for (const [w, h, top, bottom] of PHONES) for (const online of [true, false]) {
    let row = '';
    for (const text of TEXT) {
      cases++;
      const at = `${w}x${h}/${top} ${online ? 'on' : 'off'} ${text}`;
      await hand.open(main(), glass(w, h, top, bottom, text, online));
      const [strict, before, joinBefore] = [hand.inSight(part, 'lock-scroll'), fair(part), joinSees()];
      await hand.open(now(), glass(w, h, top, bottom, text, online));
      const after = hand.inSight(part, 'lock-scroll');
      if (hand.layouts() !== 1) moved.push(`${at}: ${hand.layouts()} layouts`);
      if (before.whole) mainWhole++;
      if (after.whole) nowWhole++;
      if (!after.whole && (before.whole || strict.whole || after.sees < before.sees - 0.5)) less.push(`${at}: ${r(after.sees)} of ${r(after.of)}, main ${r(before.sees)} of ${r(before.of)} (strict ${r(strict.sees)})`);
      if (joinBefore > 0.99 && joinSees() < 0.99 && text <= 1.353) button.push(`${at}: ${r(joinSees() * 100)}%`);
      const fresh = stands();
      row += ` ${fresh}${after.whole ? '' : `(${r(after.sees)}/${r(after.of)}|${r(before.sees)}/${r(before.of)})`}`;
      // The band comes and goes while the page is open: it ends as a page opened there.
      const area = hand.v.getByTestId('lock-scroll');
      await hand.change({ online: !online });
      const other = stands();
      await hand.change({ online });
      if (stands() !== fresh) path.push(`${at}: ${fresh} then ${other} then ${stands()}`);
      if (hand.v.getByTestId('lock-scroll') !== area) path.push(`${at}: built anew`);
    }
    out.push(`${w}x${h}/${top} ${online ? 'on ' : 'off'}:${row}`);
  }
  console.log(`SEAT4 ${what}: cases ${cases}, main whole ${mainWhole}, now whole ${nowWhole}\nSEAT4 ${out.join('\nSEAT4 ')}\nSEAT4 button not whole at first: ${button.join('; ')}\nSEAT4 less: ${less.join('; ')}\nSEAT4 moved: ${moved.join('; ')}\nSEAT4 path: ${path.join('; ')}`);
  expect({ less, moved, path }).toEqual({ less: [], moved: [], path: [] });
};

it('Roman', () => sweep('Roman', 'lock-crisis', () => roman(Main as typeof Now), () => roman(Now)));
it('Community short', () => sweep('Community short', 'lock-card', () => community(Main as typeof Now, 'Sam Carter'), () => community(Now, 'Sam Carter')));
it('Community long', () => sweep('Community long', 'lock-card', () => community(Main as typeof Now, 'Alexandrina Featherstonehaugh'), () => community(Now, 'Alexandrina Featherstonehaugh')));

it('a card that arrives after the page is drawn ends as a page opened with it, and is whole wherever that one is', async () => {
  const differs: string[] = [];
  let come: () => void = () => undefined;
  const Reads = () => { const [there, set] = useState(false); come = () => set(true); return <Now title={COMMUNITY_LOCK_TITLE} body={COMMUNITY_LOCK_BODY} edges={['top']} extra={there ? card('Alexandrina Featherstonehaugh') : undefined} testID="lock" />; };
  for (const [w, h, top, bottom] of PHONES) for (const online of [true, false]) for (const text of TEXT) {
    await hand.open(community(Now, 'Alexandrina Featherstonehaugh'), glass(w, h, top, bottom, text, online));
    const [fresh, whole] = [stands(), hand.inSight('lock-card', 'lock-scroll').whole];
    await hand.open(<Reads />, glass(w, h, top, bottom, text, online));
    await act(async () => { come(); });
    const first = stands();
    await hand.change({});
    if (first !== fresh || stands() !== fresh || hand.inSight('lock-card', 'lock-scroll').whole !== whole) differs.push(`${w}x${h} ${online} ${text}: ${fresh} ${first} ${stands()}`);
  }
  expect(differs).toEqual([]);
});

it('the reading order is the order on the screen in every arrangement', async () => {
  const wrong: string[] = [];
  const order = () => {
    const seen: Array<[string, number]> = [];
    const walk = (n: any) => {
      if (!n || typeof n !== 'object') return;
      if (n.props?.accessibilityRole === 'button' || n.type === 'Text') { const p = hand.at(n); if (p) seen.push([n.props.testID ?? n.props.accessibilityLabel ?? String(n.children?.[0]).slice(0, 12), p.y]); if (n.type !== 'Text') return; }
      (n.children ?? []).forEach(walk);
    };
    walk(hand.v.getByTestId('lock'));
    return seen;
  };
  const kinds = new Set<string>();
  for (const [w, h, top, bottom] of PHONES) for (const text of TEXT) for (const [name, page] of [['roman', roman(Now)], ['community', community(Now, 'Sam Carter')]] as const) {
    await hand.open(page, glass(w, h, top, bottom, text, false));
    const seen = order();
    kinds.add(`${name} ${stands()}: ${seen.map(([n]) => n).join(' > ')}`);
    seen.forEach(([n, y], i) => { if (i && y < seen[i - 1][1] - 0.5 && !/back/i.test(n)) wrong.push(`${name} ${w}x${h} ${text}: ${n} at ${y} after ${seen[i - 1][0]} at ${seen[i - 1][1]}`); });
  }
  console.log(`SEAT4 order\nSEAT4 ${[...kinds].join('\nSEAT4 ')}`);
  expect(wrong.slice(0, 10)).toEqual([]);
});

it('told one by one, the last first, with no answer at once: the same end', async () => {
  still();
  await hand.v.unmount();
  for (const order of [true, 'last first', false] as const) {
    hand = await takePhone({ render, act }, glass(390, 844, 47, 34, 1, true), order);
    const differs: string[] = [];
    for (const [w, h, top, bottom] of PHONES) for (const text of TEXT.slice(3, 9)) {
      still = hand.answersAtOnce();
      await hand.open(roman(Now), glass(w, h, top, bottom, text, false));
      const fresh = stands();
      still();
      await hand.open(roman(Now), glass(w, h, top, bottom, text, false));
      if (stands() !== fresh || hand.layouts() > 4) differs.push(`${w}x${h} ${text} ${order}: at once ${fresh}, told ${stands()}, ${hand.layouts()} layouts`);
    }
    expect(differs).toEqual([]);
    if (order !== false) await hand.v.unmount();
  }
  still = () => undefined;
});

it('a flick: the band comes under the finger, the finger lifts and the page rolls on', async () => {
  still();
  await hand.open(roman(Now), glass(390, 844, 47, 34, 1.3, true));
  const tell = (name: string) => act(async () => { (hand.v.getByTestId('lock-scroll').props[name] as (e: object) => void)({ nativeEvent: { velocity: { x: 0, y: 2 } } }); });
  await tell('onScrollBeginDrag');
  await hand.change({ online: false });
  const under = stands();
  await tell('onScrollEndDrag');
  const rolling = stands();
  await hand.change({});
  console.log(`SEAT4 flick: under the finger ${under}, as it lifts ${rolling}, at rest ${stands()}`);
  still = () => undefined;
});
