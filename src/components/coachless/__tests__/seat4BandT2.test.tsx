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
jest.mock('../../../ui/layout/useInSight', () => jest.requireActual('../../../ui/layout/useInSightT2'));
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


jest.setTimeout(900000);
it('the band comes while the page is open: how it ends beside a page opened under it', async () => {
  hand = await takePhone({ render, act }, glass(390, 844, 1, NOTCH));
  const still = hand.answersAtOnce();
  const out: string[] = [];
  let bad = 0;
  for (const [what, page, part] of [['Roman', NOW, 'lock-crisis'], ['Community', cardNow('Alexandrina Featherstonehaugh'), 'lock-card']] as const)
    for (const [w, h, top, bottom] of [[375, 667, 20, 0], [375, 812, 50, 34], [390, 844, 47, 34], [393, 852, 59, 34], [402, 874, 62, 34], [430, 932, 59, 34], [440, 956, 62, 34], [320, 568, 20, 0], [320, 693, 39, 28]] as const)
      for (const text of [0.823, 0.882, 0.941, 1, 1.118, 1.235, 1.353, 1.786]) {
        const how = () => `${hand.v.queryByTestId('edge-seal', { includeHiddenElements: true }) ? 'mark' : 'none'}${hand.v.queryByTestId('lock-footer') ? '+pinned' : ''}`;
        await opened(page, w, h, text, { top, bottom }, false);
        const fresh = how(), whole = hand.inSight(part, 'lock-scroll').whole;
        await opened(page, w, h, text, { top, bottom }, true);
        const before = how();
        await hand.change({ online: false });
        const after = how(), then = hand.inSight(part, 'lock-scroll').whole;
        if (whole && !then) { bad++; out.push(`${what} ${w}x${h} ${text} LESS`); }
        if (after !== fresh) out.push(`${what} ${w}x${h} ${text}: ${before} then ${after}, opened there ${fresh}`);
      }
  still();
  console.log(`SEAT4 band trial\nSEAT4 ${out.join('\nSEAT4 ')}`);
  expect(bad).toBe(0);
});
