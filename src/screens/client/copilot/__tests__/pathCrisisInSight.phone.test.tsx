/**
 * ROMAN-NOTICE-M, the second review (outcome): "Your path" is the other page on which Roman's fixed crisis reply arrives. What
 * Roman is stands under its box now, so the page over the box is 44 points shorter (letters at 100 percent; 49 at 115, 54 at
 * 130), and "Call 988" goes under the box where it stood whole before. Laid out by the phone's own engine, with the page's own
 * rule for where the list rests. Each row: the button is whole on phone main 4e09b7ea.
 */
import React from 'react';
import { AccessibilityInfo, Dimensions, ScrollView } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '../../../../services/api';
import { openOrResumeSession, sendMessage } from '../../../../api/romanApi';
import { allAnswered } from '../../../../testSupport/answers';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import ClientPathCopilotScreen from '../../ClientPathCopilotScreen';

const mockMe = { id: 'u1', firstName: 'Maya', role: 'student', coach_id: 'c1' };
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
jest.mock('../../../../api/romanApi', () => ({ ...jest.requireActual('../../../../api/romanApi'), openOrResumeSession: jest.fn(), sendMessage: jest.fn() }));
jest.mock('../../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, clientPathCopilot: true, romanChat: true, crisisActions: true } }; // as in the store build
});
jest.mock('../../../../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [{ name: 'Sam Rivera' }] }) }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockMe }));
jest.mock('../../../../lib/userCache', () => ({ ...jest.requireActual('../../../../lib/userCache'), readUserCacheSync: () => mockMe }));
jest.mock('../../../../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => ({ known: true, closed: false }) }));
jest.mock('../../../../components/coachless/JoinCoachState', () => ({ ...jest.requireActual('../../../../components/coachless/JoinCoachState'), useClientNeedsCoach: () => false }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ goBack: jest.fn(), push: jest.fn() }), useRoute: () => ({ params: undefined }), useIsFocused: () => true,
  NavigationContext: jest.requireActual('react').createContext({ goBack: jest.fn(), navigate: jest.fn() }),
}));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ size }: { size: number }) => require('react').createElement(require('react-native').View, { style: { width: size, height: size } }),
}));
jest.mock('../../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null }));
jest.setTimeout(300_000);

// The server's own words and order (safety-router.ts, self_harm, a client with a coach).
const REPLY = 'I am sorry you are carrying this, and I am glad you said it here rather than holding it alone. Please reach the 988 Suicide & Crisis Lifeline now: call or text 988 in the United States, any hour, and a trained person will answer. If you are in immediate danger, call 911. If you can, let someone you trust know where you are so they can sit with you. You matter, and talking to a person right now is the right next step.';
const BUTTONS = ['call_988', 'text_988', 'call_911', 'message_coach'] as const;
const WEEK = { number: 3, coach_first_name: 'Sam', target: { kcal: 2150, from: '2020-01-06T00:00:00Z', previous_kcal: 2300 }, workouts: { done: 1, total: 4 }, last_check_in: '2026-10-18' };
const real = Dimensions.get('window');
afterEach(() => { Dimensions.set({ window: real, screen: real }); jest.mocked(sendMessage).mockReset(); jest.restoreAllMocks(); });
const foot = (p: Placed) => p.y + p.height;

/** How many points of "Call 988" (54 high) stand on the glass once the reply to this question is in. */
async function call988([width, height, top, bottom, covers]: readonly [number, number, number, number, number], fontScale: number, question: 'first' | 'second', keyboard: boolean) {
  const phone = { width, height, scale: 2, fontScale };
  Dimensions.set({ window: phone, screen: phone });
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.mocked(api.get).mockImplementation(async (url: string) => (/coach$/.test(url) ? { data: { name: 'Sam Rivera' } } : { data: { week: WEEK, suggestions: [] } }) as never);
  jest.mocked(openOrResumeSession).mockResolvedValue({ id: 's' } as never);
  let answer: () => void = () => undefined;
  jest.mocked(sendMessage).mockImplementation(() => new Promise((done) => { answer = () => done({ text: REPLY, messageId: 'm1', interrupted: false, safetyActions: [...BUTTONS] } as never); }));
  let rests = 0; // where the page's own rule puts the list; the top of the page until it says so
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((to: { y: number }) => { rests = to.y; }) as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const r = await render(
    <SafeAreaProvider initialMetrics={{ insets: { top, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
      <QueryClientProvider client={client}><ClientPathCopilotScreen /></QueryClientProvider>
    </SafeAreaProvider>,
  );
  await allAnswered(client);
  const room = height - (keyboard ? covers : 64 + bottom); // the tab bar gives way to the keyboard
  const drawn = () => {
    const all = onPhone([r.toJSON() as unknown as Part].flat() as Part[], { width, height: room, fontScale, insets: { top, bottom: 0, left: 0, right: 0 } });
    return (id: string) => all.filter((p) => p.part.props.testID === id);
  };
  const box = (p: Placed, y: number) => ({ nativeEvent: { layout: { x: 0, y, width: p.width, height: p.height } } });
  /** Jest lays nothing out: tell the page where its parts stand, as the phone does after each change. */
  const told = async () => {
    const at = drawn();
    const [scroll, body, turns, end] = [at('copilot-scroll')[0], at('copilot-body')[0], at('copilot-turn'), foot(at('copilot-footer')[0])];
    const list = r.getByTestId('copilot-scroll');
    await act(async () => { fireEvent(list, 'layout', box(scroll, 0)); });
    await act(async () => { fireEvent(r.getByTestId('copilot-body'), 'layout', box(body, body.y - scroll.y)); });
    for (const [i, turn] of turns.entries()) await act(async () => { fireEvent(r.getAllByTestId('copilot-turn')[i], 'layout', box(turn, turn.y - body.y)); });
    await act(async () => { fireEvent(list, 'contentSizeChange', width, end + 24 - scroll.y); });
    return at;
  };
  await told();
  for (const [i, words] of ['I do not want to be here', 'I mean it'].slice(0, question === 'first' ? 1 : 2).entries()) {
    await act(async () => { fireEvent.changeText(r.getByTestId('roman-composer-input'), words); });
    await act(async () => { fireEvent.press(r.getByTestId('roman-composer-send')); });
    await waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(i + 1));
    await told(); // the question stands there, Roman writes
    await act(async () => { answer(); });
    await waitFor(() => expect(r.getAllByText('Message Sam')).toHaveLength(i + 1)); // the last button, by the coach's name
    await allAnswered(client);
    await told();
  }
  const at = drawn();
  const [scroll, button] = [at('copilot-scroll')[0], at('copilot-crisis-call_988').pop()!];
  await r.unmount();
  const [from, to] = [scroll.y, foot(scroll)].map((edge) => edge + rests);
  return Math.round(Math.max(0, Math.min(foot(button), to) - Math.max(button.y, from)));
}

const A = [360, 780, 32, 24, 290] as const;
const S = [360, 800, 32, 24, 290] as const;
it.each([
  ['360x780, letters 100, the first question', A, 1, 'first', false],
  ['360x800, letters 100, the first question', S, 1, 'first', false],
  ['393x852, letters 115, the first question', [393, 852, 59, 34, 336], 1.15, 'first', false],
  ['412x915, letters 130, the first question', [412, 915, 32, 24, 310], 1.3, 'first', false],
  ['375x667, letters 115, a second question', [375, 667, 20, 0, 260], 1.15, 'second', false],
  ['360x780, letters 130, a second question', A, 1.3, 'second', false],
  ['360x800, letters 130, a second question', S, 1.3, 'second', false],
  ['360x800, letters 100, a second question, the keyboard up', S, 1, 'second', true],
  ['390x844, letters 100, a second question, the keyboard up', [390, 844, 47, 34, 336], 1, 'second', true],
] as const)('Your path, %s: "Call 988" under a crisis reply stands whole, as it did before the line', async (_name, phone, letters, question, keyboard) => {
  expect(await call988(phone, letters, question, keyboard)).toBe(54);
});
