/**
 * EDGES-C-M, fix round 2 (safety): on Roman without a coach the crisis line is never less in sight than it was before the
 * new look. As the page opens, without a roll, it is whole at every size where the page before had it whole, and at 320 by
 * 568 with text at 130 percent too. Where the line and the pinned button do not both fit, the button gives way.
 *
 * Both pages are laid out by the phone's own engine (testSupport/phoneLayout), with every word as wide as in the app's own
 * font files. `Before` is the page of phone main 4e668d8a6, line for line, so the two always stand beside each other.
 */
import React from 'react';
import { View } from 'react-native';
import { render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { buildPhoneLayout, phoneLayout, removePhoneLayout, type Frame, type Part } from '../../../testSupport/phoneLayout';

const mockWindow = { width: 390, height: 844, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockWindow }) }));
jest.mock('../../ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size }: { size: number }) => <Box style={{ width: size, height: size }} /> };
});

import JoinCoachState, { JOIN_A_COACH, ROMAN_LOCK_BODY, ROMAN_LOCK_TITLE } from '../JoinCoachState';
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

/** Each phone's size and the room its clock and its bottom edge take: a notch, a home button, Android with three buttons. */
const NOTCH = { top: 47, bottom: 34 }, HOME_BUTTON = { top: 20, bottom: 0 }, ANDROID = { top: 24, bottom: 48 };
const PHONES = [
  [320, 568, HOME_BUTTON], [375, 667, HOME_BUTTON], [414, 736, HOME_BUTTON], [375, 812, NOTCH], [390, 844, NOTCH], [430, 932, NOTCH],
  [360, 640, ANDROID], [360, 740, ANDROID], [360, 800, ANDROID], [412, 915, ANDROID],
] as const;
const TAB_BAR = 64; // ClientNavigator: 64 plus the bottom inset

/** The page over the tab bar as it opens, nothing rolled: where its parts stand and how much of them is in sight. */
async function opened(Page: React.ComponentType, width: number, height: number, fontScale: number) {
  Object.assign(mockWindow, { width, height, fontScale });
  const insets = { left: 0, right: 0, ...PHONES.find(([w, h]) => w === width && h === height)![2] };
  const v = await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width, height }, insets }}><Page /></SafeAreaProvider>);
  const frames = phoneLayout(v.getByTestId('lock') as unknown as Part, fontScale, undefined, { width, height: height - TAB_BAR - insets.bottom });
  const pinned = !!v.queryByTestId('lock-footer');
  const sheet = frames.get(v.getByTestId('lock-scroll')) as Frame;
  const at = (part: unknown, stays = false) => {
    const { y: top, height: high, needs } = frames.get(part) as Frame;
    const sees = stays ? high : Math.max(0, Math.min(top + high, sheet.y + sheet.height) - Math.max(top, sheet.y));
    return { top, end: top + high, high, needs, sees, whole: high > 0 && sees > high - 0.01 };
  };
  const places = { pinned, sheetEnd: sheet.y + sheet.height, line: at(v.getByTestId('lock-crisis')), words: at(v.getByText(ROMAN_LOCK_BODY)), button: at(v.getByTestId('lock-join'), pinned), support: at(v.getByTestId('lock-support')) };
  await v.unmount();
  return places;
}

beforeAll(buildPhoneLayout, 300000);
afterAll(removePhoneLayout);

describe('Roman without a coach, as the page opens', () => {
  /** The eleven sizes of fix round 1, and whether the page before had the line whole there. */
  const SIZES: Array<[number, number, number, boolean]> = [
    [390, 844, 1, true], [390, 844, 1.3, true], [390, 844, 1.6, true], [375, 667, 1, true], [375, 667, 1.15, true], [375, 667, 1.3, true],
    [360, 640, 1, true], [360, 640, 1.15, true], [360, 640, 1.3, true], [320, 568, 1, true], [320, 568, 1.3, false],
  ];
  it.each(SIZES)('%s by %s, text at %s: the crisis line is whole, without a roll (before: %s)', async (width, height, textSize, wasWhole) => {
    const { line: before } = await opened(Before, width, height, textSize), { line: now } = await opened(Now, width, height, textSize);
    expect(before.whole).toBe(wasWhole);
    expect(now.whole).toBe(true);
    expect(now.needs).toBeCloseTo(Number(before.needs)); // every word is measured, those inside a link too (CRISIS-LINE-CALL-M)
  });

  it.each(SIZES)('%s by %s, text at %s: Join a coach is in sight too, as far as the line allows it', async (width, height, textSize) => {
    const { button, line } = await opened(Now, width, height, textSize);
    if (width === 320 && textSize === 1.3) expect(button.sees).toBeGreaterThan(20); // no room for both: its top half shows under the line
    else expect(button.whole).toBe(true);
    expect(button.top).toBeGreaterThan(line.end);
  });

  it('the button is pinned while the line fits over it, else it comes right under the line; with very large text the line is first', async () => {
    const normal = await opened(Now, 360, 640, 1.15);
    expect(normal.pinned).toBe(true);
    const large = await opened(Now, 360, 640, 1.3);
    expect(large.pinned).toBe(false);
    expect(large.words.end).toBeLessThan(large.line.top);
    expect(large.button.top - large.line.end).toBeLessThan(12.1);
    expect(large.support.top).toBeGreaterThan(large.button.end);
    const largest = await opened(Now, 360, 640, 2);
    expect(largest.pinned).toBe(false);
    expect(largest.line.whole && largest.button.whole).toBe(true);
    expect(largest.words.top).toBeGreaterThan(largest.support.end);
  });

  it('at every other size, small text too, the line is whole, or more of it is in sight than before', async () => {
    const less: string[] = [];
    for (const [width, height] of PHONES) {
      for (const textSize of [0.8, 0.85, 0.9, 0.95, 1, 1.15, 1.235, 1.353, 1.5, 1.647, 1.8, 1.941, 2, 2.353, 2.765, 3.118]) {
        const before = (await opened(Before, width, height, textSize)).line;
        const now = (await opened(Now, width, height, textSize)).line;
        if (!now.whole && (before.whole || now.sees <= before.sees)) less.push(`${width} by ${height} at ${textSize}: ${Math.round(now.sees)} of ${Math.round(now.high)}, before ${Math.round(before.sees)} of ${Math.round(before.high)}`);
      }
    }
    expect(less).toEqual([]);
  }, 300000);
});
