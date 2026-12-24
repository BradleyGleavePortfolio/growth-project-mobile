/**
 * LO-1174-1. New message while the signal is gone. The page asks who the person is in Community once a minute
 * (useCommunityMe, 60 s). When that read fails under words that are being written, the page draws the whole "did not load"
 * over the open field. Laid out by the phone's own engine with the keyboard up.
 * Real: the page, its hooks, the app's own query client with its retries, the bar, the keyboard view. Stood in: HTTP, the
 * navigator, the signed-in person, icons (a box of their size). Fictional words.
 */
import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { engine, findParts, type Part } from '../../../testSupport/pageLayout';
import { endOf, onPhone, SIZES, withId, type SmallPhone } from '../../../testSupport/phonePage';

jest.mock('@expo/vector-icons', () => {
  const { View } = require('react-native');
  return { Ionicons: ({ size }: { size: number }) => <View style={{ width: size, height: size }} /> };
});
const mockNavigation = { navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), canGoBack: () => true, isFocused: () => true, getState: () => ({ index: 1 }) };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation, useRoute: () => ({ key: 'k', params: { mode: 'dm', recipientId: 'coach-1' } }), useIsFocused: () => true,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1', role: 'student', coach_id: 'coach-1' }) }));
const mockSignal = { on: true };
const mockAnswer = async <T,>(value: T): Promise<T> => { if (!mockSignal.on) throw Object.assign(new Error('Network Error'), { isAxiosError: true }); return value; };
jest.mock('../../../api/communityApi', () => ({
  ...jest.requireActual('../../../api/communityApi'),
  communityApi: {
    getMe: jest.fn(() => mockAnswer({ workspace_id: 'ws', unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 } })),
    listDmMessages: jest.fn(() => mockAnswer([])),
    listPosts: jest.fn(() => mockAnswer([])),
  },
}));

import CommunityComposerScreen from '../CommunityComposerScreenOld';
import { queryClient } from '../../../services/queryClient';
import { lightTokens } from '../../../theme/tokens';

const ROOT = 'community-composer-screen', BODY = 'community-composer-body', SEND = 'community-composer-submit';
const realOS = Platform.OS;
beforeAll(() => { engine(); }, 120_000);
beforeEach(() => { mockSignal.on = true; queryClient.clear(); jest.useFakeTimers(); });
afterEach(() => { queryClient.clear(); jest.useRealTimers(); jest.restoreAllMocks(); Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); });
const pass = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

/** The page with words in it, the keyboard up; then the signal goes and `seconds` pass. */
async function writing(phone: SmallPhone, seconds: number): Promise<RenderResult> {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => phone.os });
  const view = await render(
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider initialMetrics={{ insets: { top: phone.strip, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, width: phone.width, height: phone.height } }}><CommunityComposerScreen /></SafeAreaProvider>
    </QueryClientProvider>,
  ) as RenderResult;
  await pass(100);
  await fireEvent.changeText(view.getByTestId(BODY), 'Hi Sam, my knee feels fine again.');
  mockSignal.on = false;
  await pass(seconds * 1000);
  return view;
}
const forest = (part: Part) => {
  const css = StyleSheet.flatten((typeof part.props.style === 'function' ? (part.props.style as (s: object) => object)({ pressed: false }) : part.props.style) as never) as Record<string, unknown> | undefined;
  return css?.backgroundColor === lightTokens.accent && part.props.accessibilityRole === 'button';
};

it.each(SIZES)('%s: a minute without a signal, and the words that are being written still stand in sight', async (_name, phone, text) => {
  const view = await writing(phone, 65);
  const { frame, edge } = await onPhone(view, ROOT, phone, text, true);
  const seen = Math.min(edge, frame(SEND).y - 12) - (frame(BODY).y + 16); // from the first line down to the foot
  // eslint-disable-next-line no-console
  console.log(`SEEN ${_name}: field at ${Math.round(frame(BODY).y)}, foot at ${Math.round(frame(SEND).y - 12)}, room for words ${Math.round(seen)}, end ${Math.round(endOf(frame(BODY)))}`);
  expect(seen).toBeGreaterThanOrEqual(24 * text); // one line of what was typed
  await view.unmount();
});

it('a minute without a signal: one filled button on the page, Send', async () => {
  const view = await writing({ name: 'iPhone 390 by 844', os: 'ios', width: 390, height: 844, strip: 47, tabs: 98, keyboard: 336 } as SmallPhone, 65);
  const page = findParts(view.toJSON() as unknown as Part, withId(ROOT))[0].part;
  expect(findParts(page, forest).map(({ part }) => part.props.accessibilityLabel)).toEqual(['Send message']);
  await view.unmount();
});
