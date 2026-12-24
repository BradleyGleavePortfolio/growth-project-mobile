/** LS round 4: the band comes and goes, and the text size changes, while the page is open, in the order an iPhone tells it. */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { takePhone, type Phone } from '../../../testSupport/openOnPhoneLs4';

const mockPhone = { width: 390, height: 844, scale: 2, fontScale: 1, top: 47, bottom: 34, online: true };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockPhone }) }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockPhone.online }));
jest.mock('../../ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size }: { size: number }) => <Box style={{ width: size, height: size }} /> };
});
import JoinCoachState, { COMMUNITY_LOCK_BODY, COMMUNITY_LOCK_TITLE, ROMAN_LOCK_BODY, ROMAN_LOCK_TITLE } from '../JoinCoachState';
import { FormerCoachCard } from '../../community/FormerCoach';

const press = jest.fn();
const ROMAN = <JoinCoachState roman title={ROMAN_LOCK_TITLE} body={ROMAN_LOCK_BODY} onBack={press} testID="lock" />;
const CARD = (name: string) => <JoinCoachState title={COMMUNITY_LOCK_TITLE} body={COMMUNITY_LOCK_BODY} edges={['top']} extra={<FormerCoachCard name={name} onPress={press} testID="lock-card" />} testID="lock" />;
const SIZES = [0.823, 0.882, 0.941, 1, 1.118, 1.235, 1.353, 1.786, 2.143, 2.643, 3.143, 3.571];
const IPHONES = [[375, 667, 20, 0], [375, 812, 50, 34], [390, 844, 47, 34], [393, 852, 59, 34], [402, 874, 62, 34], [420, 912, 68, 34], [430, 932, 59, 34], [440, 956, 62, 34], [320, 568, 20, 0], [320, 693, 39, 28], [320, 693, 48, 28], [375, 812, 41, 30]] as const;
const glass = (width: number, height: number, fontScale: number, top: number, bottom: number, online: boolean): Phone => Object.assign(mockPhone, { width, height, fontScale, top, bottom, online });
type Hand = Awaited<ReturnType<typeof takePhone<Awaited<ReturnType<typeof render>>>>>;
let hand: Hand;
let quiet: () => void;
const stands = () => {
  if (hand.v.queryByTestId('edge-seal', { includeHiddenElements: true })) return 0;
  if (hand.v.queryByTestId('lock-footer')) return 1;
  const line = hand.v.queryByTestId('lock-crisis');
  return line && hand.at('lock-crisis').y < hand.at(hand.v.getByText(ROMAN_LOCK_BODY)).y ? 3 : 2;
};
jest.setTimeout(900000);
beforeEach(async () => { hand = await takePhone({ render, act }, glass(390, 844, 1, 47, 34, true), 'phone'); quiet = hand.answersAtOnce(); });
afterEach(async () => { quiet(); await hand.v.unmount(); });

describe.each([['roman', ROMAN, 'lock-crisis'], ['card short', CARD('Sam Carter'), 'lock-card'], ['card long', CARD('Alexandrina Featherstonehaugh'), 'lock-card']] as const)('%s', (name, page, part) => {
  it('the band comes and goes', async () => {
    const bad: string[] = [], further: string[] = [];
    let cases = 0;
    for (const [w, h, top, bottom] of IPHONES) for (const text of SIZES) {
      cases++;
      const see = () => ({ step: stands(), ...hand.inSight(part, 'lock-scroll'), layouts: hand.layouts() });
      await hand.open(page, glass(w, h, text, top, bottom, true)); const on = see();
      await hand.change({ online: false }); const came = see();
      await hand.change({ online: true }); const went = see();
      await hand.open(page, glass(w, h, text, top, bottom, false)); const off = see();
      await hand.change({ online: true }); const back = see();
      const say = `${name} ${w}x${h}/${top} at ${text}: on ${on.step} came ${came.step} went ${went.step} | off ${off.step} back ${back.step}`;
      if (came.step !== off.step || went.step !== on.step || back.step !== on.step) further.push(say);
      if ((off.whole && !came.whole) || came.sees < off.sees - 0.5 || (on.whole && (!went.whole || !back.whole))) bad.push(`${say} sees ${came.sees} of ${came.of}, opened ${off.sees}`);
      if (Math.max(came.layouts, went.layouts, back.layouts) > 6) bad.push(`${say} layouts ${came.layouts} ${went.layouts} ${back.layouts}`);
    }
    console.log(`LS4BAND ${name} cases ${cases} further ${further.length} bad ${bad.length}\n${further.map((x) => `LS4FURTHER ${x}`).join('\n')}\n${bad.map((x) => `LS4BAD ${x}`).join('\n')}`);
    expect(bad).toEqual([]);
  });

  it('the text size changes', async () => {
    const other: string[] = [];
    for (const [w, h, top, bottom] of IPHONES) for (const online of [true, false]) {
      const fresh: Record<number, number> = {};
      for (const text of SIZES) { await hand.open(page, glass(w, h, text, top, bottom, online)); fresh[text] = stands(); }
      await hand.open(page, glass(w, h, 1, top, bottom, online));
      for (const text of [1.353, 1, 2.143, 1.235, 3.571, 0.823, 1.786, 1]) {
        await hand.change({ fontScale: text });
        if (stands() !== fresh[text]) other.push(`${w}x${h} ${online} at ${text}: ${stands()} opened ${fresh[text]}`);
        if (hand.layouts() > 5) other.push(`${w}x${h} at ${text}: ${hand.layouts()} layouts`);
      }
    }
    console.log(`LS4TEXT ${name} other ${other.length}\n${other.map((x) => `LS4TEXTDIFF ${x}`).join('\n')}`);
    expect(other).toEqual([]);
  });
});

it('a drag that does not end while the band comes, and a finger that lifts while the page still rolls', async () => {
  await hand.open(ROMAN, glass(390, 844, 1.353, 47, 34, true));
  const before = stands();
  const say = (name: string) => act(async () => { (hand.v.getByTestId('lock-scroll').props[name] as (e: object) => void)({ nativeEvent: { velocity: { x: 0, y: -2 } } }); });
  await say('onScrollBeginDrag');
  await hand.change({ online: false });
  const held = stands(), heldLine = hand.inSight('lock-crisis', 'lock-scroll');
  await say('onScrollEndDrag');
  const lifted = stands();
  console.log(`LS4FINGER before ${before} held ${held} (${heldLine.sees} of ${heldLine.of}) lifted, the roll still going ${lifted}`);
  await hand.change({});
  expect(hand.inSight('lock-crisis', 'lock-scroll').whole).toBe(true);
});
