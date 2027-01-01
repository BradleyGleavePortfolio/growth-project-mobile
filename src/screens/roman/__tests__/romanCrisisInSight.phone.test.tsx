/**
 * ROMAN-NOTICE-M (the second review): the buttons under Roman's fixed crisis reply, laid out by the phone's own engine. The
 * list rests at the foot of its last turn when the reply arrives, and the keyboard can be up. What Roman is stands under the
 * title now; it must not push the first button behind the head, on no phone further than the head did before this change
 * (`HeadBefore`, phone main 4e09b7ea). So while Roman's newest reply has buttons the title stands in the bar.
 */
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, Dimensions, StyleSheet, View } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import RomanConversationsButton from '../../../components/roman/RomanConversationsButton';
import { ROMAN_CHAT_LINE } from '../../../components/roman/romanVoice';
import { spacing, typography } from '../../../theme/tokens';
import { Headline, Overline, Screen, ScreenTopBar } from '../../../ui';
import RomanChatScreen from '../RomanChatScreen';
import type { UseRomanChatResult } from '../useRomanChat';

let mockState: Partial<UseRomanChatResult> = {};
let mockCoach = false;
jest.mock('../useRomanChat', () => ({ useRomanChat: () => mockState }));
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, romanChat: true, crisisActions: true } }; // as in the store build
});
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => (mockCoach ? { id: 'u2', firstName: 'Sam', role: 'coach', coach_id: null } : { id: 'u1', firstName: 'Maya', role: 'student', coach_id: 'c1' }) }));
jest.mock('../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../../../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => ({ known: true, closed: false }) }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => ({ data: { name: 'Sam Rivera' } })) } }));
jest.mock('../../../components/roman/RomanConsentGate', () => ({ children = null }: { children?: React.ReactNode }) => children);
jest.mock('../../../components/ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));
jest.mock('@react-navigation/native', () => ({ NavigationContext: jest.requireActual('react').createContext({ goBack: jest.fn(), navigate: jest.fn() }) }));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ size }: { size: number }) => require('react').createElement(require('react-native').View, { style: { width: size, height: size } }),
}));
jest.setTimeout(300_000);

const real = Dimensions.get('window');
beforeEach(() => { jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true); });
afterEach(() => { Dimensions.set({ window: real }); mockCoach = false; jest.restoreAllMocks(); });
const foot = (p: Placed) => p.y + p.height;
// The server's own words and order (safety-router.ts, self_harm, a client with a coach).
const REPLY = 'I am sorry you are carrying this, and I am glad you said it here rather than holding it alone. Please reach the 988 Suicide & Crisis Lifeline now: call or text 988 in the United States, any hour, and a trained person will answer. If you are in immediate danger, call 911. If you can, let someone you trust know where you are so they can sit with you. You matter, and talking to a person right now is the right next step.';
const BUTTONS = ['call_988', 'text_988', 'call_911', 'message_coach'] as const;
const WHOLE = [54, 48, 48, 48];
const emit = (name: string, height: number) => act(async () => { DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY: 0, width: 320, height }, duration: 0, easing: 'keyboard' }); });
const said = (id: string, role: 'user' | 'assistant', content: string, crisis = false) => ({
  id, role, content, interrupted: false, createdAt: '2026-11-06T10:00:00Z', ...(crisis ? { safetyActions: BUTTONS.slice(0, mockCoach ? 3 : 4) } : {}),
});
const chat = (...more: ReturnType<typeof said>[]): Partial<UseRomanChatResult> => ({
  phase: 'ready', session: { id: 's1' } as UseRomanChatResult['session'], isFirstOpen: false, sending: false, sendError: null, nextCursor: null, loadingOlder: false,
  messages: [said('u', 'user', 'I do not want to be here'), said('c', 'assistant', REPLY, true), ...more],
  reload: jest.fn(), loadOlder: jest.fn(), clearSendError: jest.fn(), send: jest.fn(async () => 'sent' as const),
});

/** The head of the chat as it was on phone main before what Roman is stood in it. */
const HeadBefore = () => (
  <Screen
    edges={['top']} scroll={false} contentStyle={{ paddingHorizontal: 0, paddingBottom: 0 }}
    header={(
      <View style={{ borderBottomWidth: StyleSheet.hairlineWidth }}>
        <ScreenTopBar onBack={jest.fn()} trailing={<RomanConversationsButton />} testID="roman-chat" />
        <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.sm, paddingBottom: spacing.lg, gap: spacing.xs }}>
          <Headline level="h1">Roman</Headline>
          <Overline>{mockCoach ? 'AI assistant · For your practice' : 'AI assistant · Working with your coach'}</Overline>
        </View>
      </View>
    )}
  >
    <View testID="under-the-head" style={{ flex: 1 }} />
  </Screen>
);

// width, height, top, bottom (the phone's own bars), what its keyboard covers
type Phone = readonly [number, number, number, number, number];
const PHONES: Phone[] = [
  [320, 568, 20, 0, 216], [360, 640, 24, 0, 260], [375, 667, 20, 0, 260], [360, 780, 32, 24, 290], [360, 800, 32, 24, 290], [390, 844, 47, 34, 336],
  [393, 852, 59, 34, 336], [402, 874, 62, 34, 336], [412, 915, 32, 24, 310], [430, 932, 59, 34, 346],
];

/** How many points of each button stand on the glass as the reply arrives: now, and under the head before. */
async function inSight([width, height, top, bottom, covers]: Phone, fontScale: number, keyboard: boolean) {
  mockState = chat();
  const phone = { width, height, scale: 2, fontScale };
  Dimensions.set({ window: phone, screen: phone });
  const insets = { top, bottom: 0, left: 0, right: 0 };
  const drawn = async (page: React.ReactElement) => {
    const r = await render(<SafeAreaProvider initialMetrics={{ insets, frame: { x: 0, y: 0, width, height } }}>{page}</SafeAreaProvider>);
    await act(async () => { await new Promise((done) => { setImmediate(done); }); });
    if (keyboard) await emit('keyboardDidShow', covers);
    const room = height - (keyboard ? covers : (mockCoach ? 60 : 64) + bottom); // the tab bar gives way to the keyboard
    const all = onPhone([r.toJSON() as unknown as Part], { width, height: room, fontScale, insets });
    if (keyboard) await emit('keyboardDidHide', 0);
    await r.unmount();
    return (id: string) => all.find((p) => p.part.props.testID === id) as Placed;
  };
  const now = await drawn(<RomanChatScreen surface={mockCoach ? 'coach' : 'client'} />);
  const before = await drawn(<HeadBefore />);
  const list = now('roman-message-list');
  const last = foot(now('roman-message-c')); // FlatList.scrollToEnd rests at the foot of the last turn; what is above the list is behind the head
  const shown = (room: number) => BUTTONS.slice(0, mockCoach ? 3 : 4).map((id) => {
    const b = now(`roman-message-c-crisis-${id}`);
    return Math.max(0, Math.round(Math.min(b.height, foot(b) - (last - room))));
  });
  return { now: shown(list.height), before: shown(foot(list) - before('under-the-head').y) };
}

it.each([
  ['375x667 (iPhone SE), the keyboard down', [375, 667, 20, 0, 260], 1.3, false],
  ['430x932 (iPhone Plus), the keyboard up', [430, 932, 59, 34, 346], 1, true],
  ['430x932 (iPhone Plus), the keyboard up', [430, 932, 59, 34, 346], 1.15, true],
  ['412x915 (Android), the keyboard up', [412, 915, 32, 24, 310], 1.15, true],
  ['412x915 (Android), the keyboard up', [412, 915, 32, 24, 310], 1.3, true],
] as const)('%s: every button under a crisis reply stands whole when the reply arrives', async (_name, phone, letters, keyboard) => {
  expect((await inSight(phone, letters, keyboard)).now).toEqual(WHOLE);
});

it.each([['client', false], ['client', true], ['coach', false], ['coach', true]] as const)('in the %s chat (keyboard up: %s) no phone and no letters show less of a button than the head before did', async (who, keyboard) => {
  mockCoach = who === 'coach';
  const less: unknown[] = [];
  for (const phone of PHONES) {
    for (const letters of [1, 1.15, 1.3, 1.5, 1.75, 2]) {
      const { now, before } = await inSight(phone, letters, keyboard);
      if (now.some((points, i) => points < before[i])) less.push({ phone: phone.slice(0, 2).join('x'), letters, now, before });
    }
  }
  expect(less).toEqual([]);
});

it('the title stays in the bar while the person writes on after a crisis reply, and is back over the next ordinary one; what Roman is stays all along', async () => {
  const big = { width: 412, height: 915, scale: 2, fontScale: 1 };
  Dimensions.set({ window: big, screen: big });
  const page = () => <SafeAreaProvider initialMetrics={{ insets: { top: 32, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, ...big } }}><RomanChatScreen surface="client" /></SafeAreaProvider>;
  mockState = chat();
  const r = await render(page());
  const over = async (...more: ReturnType<typeof said>[]) => {
    mockState = chat(...more);
    await r.rerender(page());
    expect(r.getByText(ROMAN_CHAT_LINE)).toBeTruthy();
    expect(r.getAllByText('Roman')).toHaveLength(1);
    return StyleSheet.flatten(r.getByText('Roman').props.style).fontSize === typography.h1.fontSize ? 'whole head' : 'in the bar';
  };
  expect(await over()).toBe('in the bar');
  const on = said('u2', 'user', 'I called them');
  expect(await over(on)).toBe('in the bar');
  expect(await over(on, said('c2', 'assistant', 'Thank you for telling me.'))).toBe('whole head');
  await r.unmount();
});
