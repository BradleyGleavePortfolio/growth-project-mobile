/**
 * Review of growth-project-mobile#1149, round 3 (red at 00ebe6edd): on Roman without a coach the crisis line (911, 988) is
 * whole as the page opens on phone main 555e54d29, and behind the pinned button here. JoinCoachState counts its room from
 * the window's height alone; the page has less than that under the offline bar, and a narrow page needs more lines.
 *
 * Laid out by the phone's own engine (testSupport/phoneLayout), the app's own offline bar over the page as RootNavigator
 * has it: the bar takes its height from the page, and the page's top inset is then 0 (ui/layout/ScreenArea).
 */
import React from 'react';
import { View } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { buildPhoneLayout, phoneLayout, removePhoneLayout, type Frame, type Part } from '../../../testSupport/phoneLayout';

const mockWindow = { width: 390, height: 844, scale: 2, fontScale: 1 };
let mockOnline = true;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockWindow }) }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockOnline }));
jest.mock('../../ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size }: { size: number }) => <Box style={{ width: size, height: size }} /> };
});

import JoinCoachState, { JOIN_A_COACH, ROMAN_LOCK_BODY, ROMAN_LOCK_TITLE } from '../JoinCoachStateR3';
import OfflineBanner from '../../OfflineBanner';
import RomanAvatar from '../../roman/RomanAvatar';
import { AI_REFUSAL_ACTIONS } from '../../ai/AiRefusalNotice';
import { COMMUNITY_REPORT_CRISIS_LINE } from '../../../api/communitySafetyApi';
import { Headline, Lede, PrimaryButton, Screen, ScreenTopBar, TextLink } from '../../../ui';

/** The page of phone main, line for line (the same copy as in crisisLineInSight.test.tsx). */
const Main = () => (
  <Screen
    scroll={false} centerContent testID="lock"
    header={<ScreenTopBar onBack={jest.fn()} testID="lock-top" />}
    footer={<PrimaryButton label={JOIN_A_COACH} onPress={jest.fn()} testID="lock-join" />}
  >
    <View style={{ gap: 12 }}>
      <RomanAvatar size={40} />
      <Headline level="h2">{ROMAN_LOCK_TITLE}</Headline>
      <Lede testID="lock-words">{ROMAN_LOCK_BODY}</Lede>
      <View style={{ gap: 12 }}>
        <Lede size="small" testID="lock-crisis">{COMMUNITY_REPORT_CRISIS_LINE}</Lede>
        <TextLink label={AI_REFUSAL_ACTIONS.contactSupport} onPress={jest.fn()} size="small" align="start" testID="lock-support" />
      </View>
    </View>
  </Screen>
);
const Here = () => <JoinCoachState roman title={ROMAN_LOCK_TITLE} body={ROMAN_LOCK_BODY} onBack={jest.fn()} testID="lock" />;
const TAB_BAR = 64;

/** The page over the tab bar, under the offline bar when there is no signal. `area`: the place the page is told it has. */
async function opened(Page: React.ComponentType, width: number, height: number, fontScale: number, top: number, bottom: number, area: { y: number; height: number }) {
  Object.assign(mockWindow, { width, height, fontScale });
  const insets = { top, bottom, left: 0, right: 0 };
  const v = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets }}>
      <View testID="phone" style={{ flex: 1 }}>
        <OfflineBanner />
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, width, ...area }, insets: { ...insets, top: mockOnline ? top : 0 } }}><Page /></SafeAreaProvider>
      </View>
    </SafeAreaProvider>,
  );
  await settle(v.getByTestId('phone'), () => phoneLayout(v.getByTestId('phone') as unknown as Part, fontScale, undefined, { width, height: height - TAB_BAR - bottom }) as never);
  const frames = phoneLayout(v.getByTestId('phone') as unknown as Part, fontScale, undefined, { width, height: height - TAB_BAR - bottom });
  const at = (testID: string) => frames.get(v.getByTestId(testID)) as Frame;
  const places = { page: at('lock'), line: at('lock-crisis'), sheet: at('lock-scroll') };
  await v.unmount();
  return places;
}

/** How many points of the crisis line are cut as the page opens, nothing rolled. */
async function cut(Page: React.ComponentType, width: number, height: number, fontScale: number, top: number, bottom: number) {
  // On a phone the area's own view tells the page where it starts and how high it is (ui/layout/ScreenArea).
  const { page } = await opened(Page, width, height, fontScale, top, bottom, { y: 0, height });
  const { line, sheet } = await opened(Page, width, height, fontScale, top, bottom, { y: page.y, height: height - page.y });
  return Math.round(line.height - Math.max(0, Math.min(line.y + line.height, sheet.y + sheet.height) - Math.max(line.y, sheet.y))) + 0; // + 0: no minus zero
}


/** The one step added: each part that asks for its place (onLayout) is told it, until nothing moves. */
const settle = async (root: any, lay: () => Map<unknown, any>) => {
  for (let i = 0, was = ''; i < 9; i++) {
    const frames = lay();
    const now = JSON.stringify([...frames.values()]);
    if (now === was) return;
    was = now;
    const news: Array<[any, object]> = [];
    const walk = (part: any, inside: any) => {
      if (!part || typeof part !== 'object') return;
      const f = frames.get(part), o = inside ?? { x: 0, y: 0 };
      if (f && part.props.onLayout) news.push([part.props.onLayout, { x: f.x - o.x, y: f.y - o.y, width: f.width, height: f.height }]);
      (part.children ?? []).forEach((c: any) => walk(c, f ?? inside));
    };
    walk(root, null);
    await act(async () => { news.forEach(([tell, layout]) => tell({ nativeEvent: { layout }, persist: () => undefined })); });
  }
  throw new Error('never still');
};
beforeAll(buildPhoneLayout, 300000);
afterAll(removePhoneLayout);

describe('Roman without a coach: the crisis line is whole as the page opens wherever main has it whole', () => {
  it.each([
    ['one of the eleven sizes', 390, 844, 1.3, 47, 34], ['one of the eleven sizes', 360, 640, 1.15, 24, 48],
    ['Android 360 by 780, three buttons', 360, 780, 1.15, 24, 48], ['Android 360 by 800, three buttons', 360, 800, 1.15, 24, 48],
    ['Android 360 by 740, three buttons', 360, 740, 1, 24, 48], ['Android 360 by 760, gestures', 360, 760, 1.15, 24, 24],
    ['iPhone 13 mini', 375, 812, 1.235, 50, 34], ['iPhone 14, larger display', 320, 693, 1, 39, 28],
  ])('no signal, the offline bar over the page: %s (%s by %s), text at %s', async (_phone, width, height, textSize, top, bottom) => {
    mockOnline = false;
    expect(await cut(Main, width, height, textSize, top, bottom)).toBe(0);
    expect(await cut(Here, width, height, textSize, top, bottom)).toBe(0);
  });

  it.each([
    ['Android, larger display size', 320, 676, 1, 24, 48], ['Android, larger display size', 320, 693, 1, 24, 48],
    ['Android, three buttons', 360, 720, 1.1, 24, 48], ['iPhone 15, larger display', 320, 693, 1.353, 48, 28],
  ])('with a signal: %s (%s by %s), text at %s', async (_phone, width, height, textSize, top, bottom) => {
    mockOnline = true;
    expect(await cut(Main, width, height, textSize, top, bottom)).toBe(0);
    expect(await cut(Here, width, height, textSize, top, bottom)).toBe(0);
  });
});
