/**
 * Review test (LO, round 3) for growth-project-mobile#1149: the crisis line on Roman without a coach, main's page beside
 * this one, where the page has less room than the window: under the app's own offline band, and on a narrow phone with
 * three buttons. The page counts the window's height, not the room it has, so the button stays pinned over the line.
 * Laid out by this change's own helper (testSupport/phoneLayout); `Before` is copied from crisisLineInSight.test.tsx.
 */
import React from 'react';
import { View } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { buildPhoneLayout, phoneLayout, removePhoneLayout, type Frame, type Part } from '../../../testSupport/phoneLayout';

const mockWindow = { width: 390, height: 844, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockWindow }) }));
jest.mock('../../ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size }: { size: number }) => <Box style={{ width: size, height: size }} /> };
});
let mockOnline = true;
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isOnline: mockOnline, isInternetReachable: mockOnline }), isEffectivelyOnline: () => mockOnline }));

import JoinCoachState, { JOIN_A_COACH, ROMAN_LOCK_BODY, ROMAN_LOCK_TITLE } from '../JoinCoachStateR3';
import OfflineBanner from '../../OfflineBanner';
import RomanAvatar from '../../roman/RomanAvatar';
import { AI_REFUSAL_ACTIONS } from '../../ai/AiRefusalNotice';
import { COMMUNITY_REPORT_CRISIS_LINE } from '../../../api/communitySafetyApi';
import { Headline, Lede, PrimaryButton, Screen, ScreenTopBar, TextLink } from '../../../ui';

const Before = () => (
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
const Now = () => <JoinCoachState roman title={ROMAN_LOCK_TITLE} body={ROMAN_LOCK_BODY} onBack={jest.fn()} testID="lock" />;

/** ZOOMED: an iPhone of 390 by 844 whose Display Zoom is set to Larger Text. */
const NOTCH = { top: 47, bottom: 34 }, ZOOMED = { top: 39, bottom: 28 }, ANDROID = { top: 24, bottom: 48 };
const TAB_BAR = 64;

/** The whole phone as RootNavigator stacks it: the offline band, the screen area under it (its top inset is 0 while the band shows), the tab bar. */
async function opened(Page: React.ComponentType, width: number, height: number, fontScale: number, edges: { top: number; bottom: number }, online: boolean) {
  Object.assign(mockWindow, { width, height, fontScale });
  mockOnline = online;
  const window = { frame: { x: 0, y: 0, width, height }, insets: { ...edges, left: 0, right: 0 } };
  const strip = await render(<SafeAreaProvider initialMetrics={window}><View testID="band"><OfflineBanner /></View></SafeAreaProvider>);
  const band = (phoneLayout(strip.getByTestId('band') as unknown as Part, fontScale, undefined, { width, height: -1 }).get(strip.getByTestId('band')) as Frame).height;
  await strip.unmount();
  // What ScreenArea's own native view tells the page: the area under the band, and no top inset while the band shows.
  const area = { frame: { x: 0, y: band, width, height: height - band }, insets: { ...window.insets, top: online ? edges.top : 0 } };
  const v = await render(
    <SafeAreaProvider initialMetrics={window}>
      <View style={{ flex: 1 }} testID="phone">
        <OfflineBanner />
        <View style={{ flex: 1 }}><SafeAreaProvider initialMetrics={area}><Page /></SafeAreaProvider></View>
        <View style={{ height: TAB_BAR + edges.bottom }} />
      </View>
    </SafeAreaProvider>,
  );
  await settle(v.getByTestId('phone'), () => phoneLayout(v.getByTestId('phone') as unknown as Part, fontScale, undefined, { width, height }) as never);
  const frames = phoneLayout(v.getByTestId('phone') as unknown as Part, fontScale, undefined, { width, height });
  const sheet = frames.get(v.getByTestId('lock-scroll')) as Frame, line = frames.get(v.getByTestId('lock-crisis')) as Frame;
  const sees = Math.max(0, Math.min(line.y + line.height, sheet.y + sheet.height) - Math.max(line.y, sheet.y));
  await v.unmount();
  return { sees: Math.round(sees), of: Math.round(line.height), band: Math.round(band) };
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

describe('Roman without a coach, as the page opens: the crisis line is whole wherever main has it whole', () => {
  it.each([
    // The app's own offline band is up: the page starts under it, the window is as high as before.
    ['no signal', 375, 812, 1.235, NOTCH, false], ['no signal', 320, 693, 1, ZOOMED, false],
    ['no signal', 360, 640, 1.15, ANDROID, false], ['no signal', 360, 740, 1.15, ANDROID, false], ['no signal', 360, 800, 1.15, ANDROID, false],
    // With signal: a 360 by 780 phone whose display size is one step larger, with three buttons, and a short narrow one.
    ['online', 320, 693, 1, ANDROID, true], ['online', 320, 693, 1.3, ANDROID, true], ['online', 320, 568, 1, ANDROID, true],
  ] as const)('%s, %s by %s, text at %s', async (_n, width, height, textSize, edges, online) => {
    const before = await opened(Before, width, height, textSize, edges, online);
    expect(before.sees).toBe(before.of); // main has it whole
    const now = await opened(Now, width, height, textSize, edges, online);
    expect(`${now.sees} of ${now.of} in sight`).toBe(`${now.of} of ${now.of} in sight`);
  });
});
