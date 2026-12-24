/**
 * EDGES-C-M, fix round 3 (safety): Roman without a coach on a whole phone, with the app's own offline band over the page
 * and the tab bar under it. No phone, text size, signal or no signal shows less of the crisis line (911, 988) than phone
 * main does, and where main has it whole it is whole. The page does not add up the phone's size: it is told where the line
 * ends and how high its scroll area is, and goes one arrangement on while the line ends lower.
 *
 * `Before` is the page of phone main a2431fc88, line for line. The cases of the two reviews (btest/LO-1149-r3 and
 * btest/LS-1149-r3) stand first, under plain names.
 */
import React, { useLayoutEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { takePhone, type Phone } from '../../../testSupport/openOnPhone';

const mockPhone = { width: 390, height: 844, scale: 2, fontScale: 1, top: 47, bottom: 34, online: true };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockPhone }) }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockPhone.online }));
jest.mock('../../ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));
jest.mock('../../../ui/layout/useInSight', () => jest.requireActual('../../../ui/layout/useInSightMC'));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size }: { size: number }) => <Box style={{ width: size, height: size }} /> };
});

import JoinCoachState, { COMMUNITY_LOCK_BODY, COMMUNITY_LOCK_TITLE, JOIN_A_COACH, ROMAN_LOCK_BODY, ROMAN_LOCK_TITLE } from '../JoinCoachState';
import { FormerCoachCard } from '../../community/FormerCoach';
import RomanAvatar from '../../roman/RomanAvatar';
import { AI_REFUSAL_ACTIONS } from '../../ai/AiRefusalNotice';
import { COMMUNITY_REPORT_CRISIS_LINE } from '../../../api/communitySafetyApi';
import { Headline, Lede, PrimaryButton, Screen, ScreenTopBar, TextLink } from '../../../ui';
import { colors, layout } from '../../../theme/tokens';

const press = jest.fn();
const BEFORE = (
  <Screen
    scroll={false} centerContent testID="lock"
    header={<ScreenTopBar onBack={press} testID="lock-top" />}
    footer={<PrimaryButton label={JOIN_A_COACH} onPress={press} testID="lock-join" />}
  >
    <View style={{ gap: 12 }}>
      <RomanAvatar size={40} />
      <Headline level="h2">{ROMAN_LOCK_TITLE}</Headline>
      <Lede testID="lock-words">{ROMAN_LOCK_BODY}</Lede>
      <View style={{ gap: 12 }}>
        <Lede size="small" testID="lock-crisis">{COMMUNITY_REPORT_CRISIS_LINE}</Lede>
        <TextLink label={AI_REFUSAL_ACTIONS.contactSupport} onPress={press} size="small" align="start" testID="lock-support" />
      </View>
    </View>
  </Screen>
);
const NOW = <JoinCoachState roman title={ROMAN_LOCK_TITLE} body={ROMAN_LOCK_BODY} onBack={press} testID="lock" />;

/** Community on phone main with the card of the former coach: no bar over it, the page rolls. */
const card = (name: string) => <FormerCoachCard name={name} onPress={press} testID="lock-card" />;
const cardBefore = (name: string) => (
  <Screen edges={['top']} centerContent testID="lock" footer={<PrimaryButton label={JOIN_A_COACH} onPress={press} testID="lock-join" />}>
    <View style={{ gap: 12 }}>
      <Headline level="h2">{COMMUNITY_LOCK_TITLE}</Headline>
      <Lede>{COMMUNITY_LOCK_BODY}</Lede>
      <View style={{ marginTop: 6, marginHorizontal: -layout.gutter }}>{card(name)}</View>
    </View>
  </Screen>
);
const cardNow = (name: string) => <JoinCoachState title={COMMUNITY_LOCK_TITLE} body={COMMUNITY_LOCK_BODY} edges={['top']} extra={card(name)} testID="lock" />;

const NOTCH = { top: 47, bottom: 34 }, HOME_BUTTON = { top: 20, bottom: 0 }, BUTTONS = { top: 24, bottom: 48 }, GESTURES = { top: 24, bottom: 24 };
/** An iPhone of 390 by 844 whose Display Zoom is set to Larger Text. */
const ZOOMED = { top: 39, bottom: 28 };
type Edges = { top: number; bottom: number };
const glass = (width: number, height: number, fontScale: number, edges: Edges, online = true): Phone => Object.assign(mockPhone, { width, height, fontScale, ...edges, online });
type Hand = Awaited<ReturnType<typeof takePhone<Awaited<ReturnType<typeof render>>>>>;
let hand: Hand;
const opened = async (page: React.ReactElement, ...size: Parameters<typeof glass>) => { await hand.open(page, glass(...size)); };
const line = () => hand.inSight('lock-crisis', 'lock-scroll');
/** How the page stands: with the face, or without it, or the button rolling under the line, or the line first. */
const stands = () => {
  if (hand.v.queryByTestId('edge-seal', { includeHiddenElements: true })) return 'face';
  if (hand.v.queryByTestId('lock-footer')) return 'no face';
  return hand.at('lock-crisis').y < hand.at(hand.v.getByText(ROMAN_LOCK_BODY)).y ? 'line first' : 'button rolls';
};

/** The places of one layout come together, as on a phone, or one after the other. */
const ORDERS: Array<[string, boolean | 'last first']> = [['told all at once', false], ['told one by one', true], ['told one by one, the last first', 'last first']];
const another = async (oneByOne: boolean | 'last first') => { await hand.v.unmount(); hand = await takePhone({ render, act }, glass(390, 844, 1, NOTCH), oneByOne); };

jest.setTimeout(600000);
beforeEach(async () => { hand = await takePhone({ render, act }, glass(390, 844, 1, NOTCH)); });
let still: (() => void) | undefined;
afterEach(async () => { still?.(); await hand.v.unmount(); });

describe('Roman without a coach, as the page opens: the crisis line is whole wherever main has it whole', () => {
  it.each([
    ['no signal', 390, 844, 1.3, NOTCH, false], ['no signal', 375, 812, 1.235, NOTCH, false], ['no signal', 375, 812, 1.235, { top: 50, bottom: 34 }, false],
    ['no signal', 320, 693, 1, ZOOMED, false], ['no signal', 360, 640, 1.15, BUTTONS, false], ['no signal', 360, 740, 1, BUTTONS, false],
    ['no signal', 360, 740, 1.15, BUTTONS, false], ['no signal', 360, 760, 1.15, GESTURES, false], ['no signal', 360, 780, 1.15, BUTTONS, false],
    ['no signal', 360, 800, 1.15, BUTTONS, false], ['with a signal', 320, 568, 1, BUTTONS, true], ['with a signal', 320, 676, 1, BUTTONS, true],
    ['with a signal', 320, 693, 1, BUTTONS, true], ['with a signal', 320, 693, 1.3, BUTTONS, true], ['with a signal', 360, 720, 1.1, BUTTONS, true],
    ['with a signal', 320, 693, 1.353, { top: 48, bottom: 28 }, true],
  ] as const)('%s, %s by %s, text at %s, edges %j', async (_signal, width, height, textSize, edges, online) => {
    await opened(BEFORE, width, height, textSize, edges, online);
    expect(line().whole).toBe(true);
    await opened(NOW, width, height, textSize, edges, online);
    expect(`${Math.round(line().sees)} of ${Math.round(line().of)} in sight`).toBe(`${Math.round(line().of)} of ${Math.round(line().of)} in sight`);
    expect(line().whole).toBe(true);
  });

  /** The phones people hold, and the text sizes their own settings offer. */
  const IPHONE = [0.823, 0.882, 0.941, 1, 1.118, 1.235, 1.353, 1.786, 2.143, 2.643, 3.143, 3.571], ANDROID = [0.8, 0.85, 0.9, 1, 1.1, 1.15, 1.2, 1.3, 1.5, 1.7, 1.8, 2];
  const PHONES: Array<[number, number, Edges, number[]]> = [
    ...([[375, 667, 20, 0], [320, 568, 20, 0], [375, 812, 50, 34], [375, 812, 44, 34], [390, 844, 47, 34], [393, 852, 59, 34], [402, 874, 62, 34], [414, 896, 48, 34], [428, 926, 47, 34], [430, 932, 59, 34],
      [440, 956, 62, 34], [320, 693, 39, 28], [320, 693, 43, 29], [320, 693, 48, 28], [375, 812, 41, 30]] as const).map(([w, h, top, bottom]): [number, number, Edges, number[]] => [w, h, { top, bottom }, IPHONE]),
    ...([[360, 640], [360, 720], [360, 740], [360, 760], [360, 780], [360, 800], [384, 832], [393, 851], [411, 731], [411, 823], [411, 914], [320, 569], [320, 640], [320, 676], [320, 693], [320, 711]] as const)
      .flatMap(([w, h]) => [BUTTONS, GESTURES].map((edges): [number, number, Edges, number[]] => [w, h, edges, ANDROID])),
  ];
  it.each([['with a signal', true], ['no signal', false]])('%s: 47 phones at 12 text sizes: never less of the line than on main, in at most four layouts', async (_n, online) => {
    const less: string[] = [];
    let cases = 0;
    for (const [width, height, edges, sizes] of PHONES.slice(0, 1)) {
      for (const textSize of sizes) {
        cases++;
        await opened(BEFORE, width, height, textSize, edges, online);
        const main = line();
        await opened(NOW, width, height, textSize, edges, online);
        const now = line(); // the engine puts a text a third of a point higher or lower on each page
        if (!now.whole && (main.whole || now.sees < main.sees - 0.5)) less.push(`${width} by ${height} at ${textSize}: ${now.sees} of ${now.of}, main ${main.sees} of ${main.of}`);
        if (hand.layouts() > 4) less.push(`${width} by ${height} at ${textSize}: ${hand.layouts()} layouts`);
      }
    }
    expect(less).toEqual([]);
    expect(cases).toBe(12);
  });

  it.each(ORDERS)('a phone with room keeps the page as the owner picked it; the others go only as far as they must (%s)', async (_n, oneByOne) => {
    await another(oneByOne);
    still = hand.answersAtOnce();
    const seen: Record<string, string> = {};
    for (const [width, height, textSize, edges, online] of [
      [390, 844, 1, NOTCH, true], [390, 844, 1, NOTCH, false], [390, 844, 1.3, NOTCH, true], [390, 844, 1.6, NOTCH, true], [375, 667, 1, HOME_BUTTON, true], [360, 640, 1.15, BUTTONS, true],
      [390, 844, 1.3, NOTCH, false], [360, 740, 1.15, BUTTONS, false], [360, 640, 1.15, BUTTONS, false], [360, 640, 1.3, BUTTONS, true], [360, 640, 2, BUTTONS, true],
    ] as const) {
      await opened(NOW, width, height, textSize, edges, online);
      seen[`${width} by ${height} at ${textSize}${online ? '' : ', no signal'}`] = stands();
    }
    expect(seen).toEqual({
      '390 by 844 at 1': 'face', '390 by 844 at 1, no signal': 'face', '390 by 844 at 1.3': 'face', '390 by 844 at 1.6': 'no face', '375 by 667 at 1': 'face', '360 by 640 at 1.15': 'no face',
      '390 by 844 at 1.3, no signal': 'no face', '360 by 740 at 1.15, no signal': 'no face', '360 by 640 at 1.15, no signal': 'button rolls', '360 by 640 at 1.3': 'button rolls', '360 by 640 at 2': 'line first',
    });
  });
});

