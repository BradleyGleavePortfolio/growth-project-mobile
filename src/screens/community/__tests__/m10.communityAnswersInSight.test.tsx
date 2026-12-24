/**
 * COMMUNITY-C-3-M: an answer is where the person looks. Laid out by the phone's own engine (testSupport/pageLayout):
 * - one event: an answer that the server refused says so in sight, right over the buttons, with no scroll by hand;
 * - New post and New message: the button stays in sight under any text, over the keyboard too, with "Post published." over it.
 * Real: the pages, their bars, the keyboard view. Stood in: the hooks' answers, the navigator, icons (a box of their size).
 */
import React from 'react';
import { Platform, ScrollView, View as RNView } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { engine, findParts, type Frame, type Part } from '../../../testSupport/pageLayout';
import { endOf, onPhone, SIZES, withId, type SmallPhone } from '../../../testSupport/phonePage';

jest.mock('@expo/vector-icons', () => {
  const { View } = require('react-native');
  return { Ionicons: ({ size }: { size: number }) => <View style={{ width: size, height: size }} /> };
});
let mockParams: Record<string, unknown> = {};
const mockNavigation = { navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), canGoBack: () => true, isFocused: () => true, getState: () => ({ index: 1 }) };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation, useRoute: () => ({ key: 'k', params: mockParams }), useIsFocused: () => true,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1', role: 'student', coach_id: 'coach-1' }) }));
const mockRead = { data: [] as unknown[], isLoading: false, isError: false, isSuccess: true, isFetchedAfterMount: true, isStale: false, refetch: jest.fn() };
const mockSend = jest.fn();
jest.mock('../../../hooks/useCommunity', () => ({
  useCommunityMe: () => ({ data: { workspace_id: 'ws' }, isLoading: false, isError: false, refetch: jest.fn() }),
  useDmMessages: () => mockRead, usePosts: () => mockRead, useMyCoachName: () => ({ name: null, settled: true }),
  useCreatePost: () => ({ mutate: mockSend, isPending: false }), useSendDm: () => ({ mutate: mockSend, isPending: false }),
}));
const mockLong = 'Meet at the bridge at nine. Bring water and a light jacket, it is cold by the river. We walk five kilometers at an easy pace, with a stop at the bakery halfway, and we are back before noon. Children and dogs are welcome.';
const mockAnswer = jest.fn();
jest.mock('../../../hooks/useCommunityEvents', () => ({
  useCommunityEvent: () => ({ isLoading: false, isError: false, refetch: jest.fn(), data: {
    id: 'e-1', workspace_id: 'ws', title: 'Sunday walk along the river', description: mockLong, state: 'scheduled', starts_at: '2026-12-27T09:00:00.000Z', ends_at: null,
    external_url: 'https://example.com/map', canceled: false, viewer_rsvp_status: null, rsvp_counts: { going: 3, maybe: 1, declined: 0, attended: 0, missed: 0 },
  } }),
  useRsvpEvent: () => ({ mutate: mockAnswer, isPending: false }),
}));

import CommunityComposerScreen from '../CommunityComposerScreenM10';
import CommunityEventDetailScreen from '../CommunityEventDetailScreen';

const realOS = Platform.OS;
beforeAll(() => { engine(); }, 120_000);
beforeEach(() => { mockSend.mockReset(); mockAnswer.mockReset(); });
afterEach(() => { jest.restoreAllMocks(); Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); });
const open = (page: React.ReactElement, phone: SmallPhone): Promise<RenderResult> => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => phone.os });
  return render(
    <SafeAreaProvider initialMetrics={{ insets: { top: phone.strip, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, width: phone.width, height: phone.height } }}>{page}</SafeAreaProvider>,
  ) as Promise<RenderResult>;
};

describe('one event: an answer that failed', () => {
  const ROOT = 'community-event-detail-screen', SENTENCE = 'community-event-rsvp-error';
  it.each(SIZES)('%s: each of the three answers, refused, says so in sight', async (_name, phone, text) => {
    for (const button of ['community-event-rsvp-going', 'community-event-rsvp-maybe', 'community-event-rsvp-declined']) {
      mockParams = { eventId: 'e-1' };
      const view = await open(<CommunityEventDetailScreen />, phone);
      const before = await onPhone(view, ROOT, phone, text);
      const scroll = before.scrollOf(withId(button)) as Part;
      const page = before.frames.get(scroll) as Frame;
      // The person has scrolled no further than it takes to see the button that is pressed.
      const y = Math.max(0, endOf(before.frame(button)) - endOf(page));
      const host = view.getByTestId(button);
      let up = host.parent; while (up && !/ScrollView$/.test(String(up.type))) up = up.parent;
      await fireEvent(up as never, 'layout', { nativeEvent: { layout: page } });
      await fireEvent.scroll(up as never, { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 1, height: 1 }, layoutMeasurement: page } });
      let now = y;
      jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((to) => { now = (to as { y: number }).y; });
      jest.spyOn(ScrollView.prototype as unknown as { getInnerViewRef: () => unknown }, 'getInnerViewRef').mockReturnValue({});
      mockAnswer.mockImplementation((_status: string, on: { onError: (e: unknown) => void }) => on.onError(new Error('offline')));
      await fireEvent.press(host);
      const after = await onPhone(view, ROOT, phone, text);
      const { part, inside } = findParts(after.page, withId(SENTENCE))[0];
      const listens = [part, ...inside].find((p) => typeof p.props.onLayout === 'function'); // the phone lays it out and tells it
      const at = (p: Part) => after.frames.get(p) as Frame;
      if (listens) {
        jest.spyOn(RNView.prototype, 'measureLayout').mockImplementation((_to, answer) => answer(0, at(listens).y - page.y, at(listens).width, at(listens).height));
        await act(async () => { (listens.props.onLayout as (e: object) => void)({ nativeEvent: { layout: at(listens) } }); });
      }
      expect([button, at(part).y - now >= page.y, endOf(at(part)) - now <= endOf(page)]).toEqual([button, true, true]);
      const next = after.frame('community-event-rsvp-going');
      expect(next.y - endOf(at(part))).toBeLessThan(24); // right over the buttons
      if (text < 2) expect(endOf(next) - now).toBeLessThanOrEqual(endOf(page)); // and the first of them is in sight with it
      expect(after.frame('community-event-rsvp-maybe').width).toBeCloseTo(after.frame('community-event-rsvp-declined').width, 0);
      await view.unmount();
    }
  }, 60_000);
});

describe('New post and New message: the button', () => {
  const ROOT = 'community-composer-screen', BUTTON = 'community-composer-submit';
  it.each(SIZES)('%s: in sight under a text longer than the page, keyboard down and up, with "Post published." over it', async (_name, phone, text) => {
    for (const mode of ['post', 'dm']) for (const keyboard of [false, true]) {
      mockParams = { mode, recipientId: 'coach-1' };
      const view = await open(<CommunityComposerScreen />, phone);
      if (mode === 'post') await fireEvent.changeText(view.getByTestId('community-composer-title'), 'My first week');
      await fireEvent.changeText(view.getByTestId('community-composer-body'), Array(12).fill(mockLong).join('\n'));
      const what = `${mode}, keyboard ${keyboard ? 'up' : 'down'}`;
      const { frame, edge, frames, scrollOf } = await onPhone(view, ROOT, phone, text, keyboard);
      expect([what, endOf(frame(BUTTON)) <= edge, frame(BUTTON).height >= 48]).toEqual([what, true, true]);
      expect((frames.get(scrollOf(withId('community-composer-body')) as Part) as Frame).height).toBeGreaterThan(44); // and room to read what was typed
      if (mode === 'post') {
        await fireEvent.press(view.getByTestId(BUTTON));
        await act(async () => { (mockSend.mock.calls[0][1] as { onSuccess: () => void }).onSuccess(); });
        const said = await onPhone(view, ROOT, phone, text, false);
        const line = said.frame('community-composer-confirmation');
        const seen = said.scrollOf(withId('community-composer-confirmation')) as Part | undefined;
        const last = seen ? Math.min(said.edge, endOf(said.frames.get(seen) as Frame)) : said.edge;
        expect([endOf(line) <= last, endOf(line) <= said.frame(BUTTON).y, endOf(said.frame(BUTTON)) <= said.edge]).toEqual([true, true, true]);
      }
      mockSend.mockReset();
      await view.unmount();
      jest.restoreAllMocks();
    }
  }, 60_000);
});
