/**
 * COMMUNITY-C-3-M: an answer is where the person looks. Laid out by the phone's own engine (testSupport/pageLayout):
 * - one event: an answer that the server refused says so in sight, right over the buttons, with no scroll by hand;
 * - New post and New message: the button stays in sight under any text, over the keyboard too, with "Post published." over it;
 *   the words that are being written stay in sight as they grow and while the signal is gone.
 * Real: the pages, their bars, the keyboard view. Stood in: the hooks' answers, the navigator, icons (a box of their size).
 */
import React from 'react';
import { DeviceEventEmitter, Dimensions, Linking, Platform, ScrollView, StyleSheet, TextInput, View as RNView } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { engine, findParts, type Frame, type Part } from '../../../testSupport/pageLayout';
import { endOf, onPhone, PHONES, SIZES, withId, type SmallPhone } from '../../../testSupport/phonePage';
import { onPhone as placed } from '../../../testSupport/phoneScreen';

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
const mockSignal = { gone: false }; // the read of the minute has failed; what it had said before is still in hand
jest.mock('../../../hooks/useCommunity', () => ({
  useCommunityMe: () => ({ data: { workspace_id: 'ws' }, isLoading: false, isError: mockSignal.gone, refetch: jest.fn() }),
  useDmMessages: () => mockRead, usePosts: () => mockRead, useMyCoachName: () => ({ name: null, settled: true }),
  useCreatePost: () => ({ mutate: mockSend, isPending: false }), useSendDm: () => ({ mutate: mockSend, isPending: false }),
}));
const mockLong = 'Meet at the bridge at nine. Bring water and a light jacket, it is cold by the river. We walk five kilometers at an easy pace, with a stop at the bakery halfway, and we are back before noon. Children and dogs are welcome.';
const mockAnswer = jest.fn();
let mockStatus: string | null = null;
jest.mock('../../../hooks/useCommunityEvents', () => ({
  useCommunityEvent: () => ({ isLoading: false, isError: false, refetch: jest.fn(), data: {
    id: 'e-1', workspace_id: 'ws', title: 'Sunday walk along the river', description: mockLong, state: 'scheduled', starts_at: '2026-12-27T09:00:00.000Z', ends_at: null,
    external_url: 'https://zoom.us/j/1234567890', canceled: false, viewer_rsvp_status: mockStatus, rsvp_counts: { going: 3, maybe: 1, declined: 0, attended: 0, missed: 0 },
  } }),
  useRsvpEvent: () => ({ mutate: mockAnswer, isPending: false }),
}));

import CommunityComposerScreen from '../CommunityComposerScreen';
import CommunityEventDetailScreen from '../CommunityEventDetailScreen';
import { lightTokens } from '../../../theme/tokens';

const realOS = Platform.OS;
beforeAll(() => { engine(); }, 120_000);
beforeEach(() => { mockSend.mockReset(); mockAnswer.mockReset(); mockStatus = null; mockSignal.gone = false; });
afterEach(() => { jest.restoreAllMocks(); Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); });
/** The page on that phone, its own text size told to the page too (jest answers with 200 percent). */
const open = (page: React.ReactElement, phone: { os: string; width: number; height: number; strip: number }, text: number): Promise<RenderResult> => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => phone.os });
  const size = { width: phone.width, height: phone.height, scale: 3, fontScale: text };
  Dimensions.set({ window: size, screen: size });
  return render(
    <SafeAreaProvider initialMetrics={{ insets: { top: phone.strip, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, width: phone.width, height: phone.height } }}>{page}</SafeAreaProvider>,
  ) as Promise<RenderResult>;
};

describe('one event: an answer that failed', () => {
  const ROOT = 'community-event-detail-screen', SENTENCE = 'community-event-rsvp-error';
  /** `button` pressed, the page scrolled no further than it takes to see it: where `sentence` stands then, and how far the page went. */
  const refused = async (view: RenderResult, button: string, sentence: string, phone: SmallPhone, text: number) => {
    const before = await onPhone(view, ROOT, phone, text);
    const scroll = before.scrollOf(withId(button)) as Part;
    const page = before.frames.get(scroll) as Frame;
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
    await view.findByTestId(sentence);
    const after = await onPhone(view, ROOT, phone, text);
    const { part, inside } = findParts(after.page, withId(sentence))[0];
    const listens = [part, ...inside].find((p) => typeof p.props.onLayout === 'function'); // the phone lays it out and tells it
    const at = (p: Part) => after.frames.get(p) as Frame;
    if (listens) {
      jest.spyOn(RNView.prototype, 'measureLayout').mockImplementation((_to, answer) => answer(0, at(listens).y - page.y, at(listens).width, at(listens).height));
      await act(async () => { (listens.props.onLayout as (e: object) => void)({ nativeEvent: { layout: at(listens) } }); });
    }
    return { said: at(part), page, now, after };
  };
  it.each(SIZES)('%s: each of the three answers, refused, says so in sight', async (_name, phone, text) => {
    for (const button of ['community-event-rsvp-going', 'community-event-rsvp-maybe', 'community-event-rsvp-declined']) {
      mockParams = { eventId: 'e-1' };
      const view = await open(<CommunityEventDetailScreen />, phone, text);
      const { said, page, now, after } = await refused(view, button, SENTENCE, phone, text);
      expect([button, said.y - now >= page.y, endOf(said) - now <= endOf(page)]).toEqual([button, true, true]);
      const next = after.frame('community-event-rsvp-going');
      expect(next.y - endOf(said)).toBeLessThan(24); // right over the buttons
      if (text < 2) expect(endOf(next) - now).toBeLessThanOrEqual(endOf(page)); // and the first of them is in sight with it
      expect(after.frame('community-event-rsvp-maybe').width).toBeCloseTo(after.frame('community-event-rsvp-declined').width, 0);
      await view.unmount();
    }
  }, 60_000);

  it.each(SIZES)('%s: a link that did not open says so in sight, right over its button', async (_name, phone, text) => {
    mockParams = { eventId: 'e-1' };
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no browser'));
    const view = await open(<CommunityEventDetailScreen />, phone, text);
    const { said, page, now, after } = await refused(view, 'community-event-detail-link', 'community-event-detail-link-error', phone, text);
    expect([said.y - now >= page.y, endOf(said) - now <= endOf(page)]).toEqual([true, true]);
    expect(after.frame('community-event-detail-link').y - endOf(said)).toBeLessThan(24);
    await view.unmount();
  });

  // The page has scrolled 300 or 100 points and shows 500; the phone tells where the sentence stands on it.
  it.each([['over the part in sight is brought back down into it', 300, 200, [188]], ['with its button in sight already moves nothing', 100, 400, []]])('a sentence %s', async (_name, y, top, to) => {
    mockParams = { eventId: 'e-1' };
    const view = await open(<CommunityEventDetailScreen />, PHONES[1], 1);
    let host = view.getByTestId('community-event-rsvp-going').parent; while (host && !/ScrollView$/.test(String(host.type))) host = host.parent;
    const page = { x: 0, y: 0, width: 375, height: 500 };
    await fireEvent(host as never, 'layout', { nativeEvent: { layout: page } });
    await fireEvent.scroll(host as never, { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 1, height: 1 }, layoutMeasurement: page } });
    const went: number[] = [];
    jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((place) => { went.push((place as { y: number }).y); });
    jest.spyOn(ScrollView.prototype as unknown as { getInnerViewRef: () => unknown }, 'getInnerViewRef').mockReturnValue({});
    jest.spyOn(RNView.prototype, 'measureLayout').mockImplementation((_to, answer) => answer(24, top, 327, 40));
    mockAnswer.mockImplementation((_status: string, on: { onError: (e: unknown) => void }) => on.onError(new Error('offline')));
    await fireEvent.press(view.getByTestId('community-event-rsvp-going'));
    let box = view.getByTestId(SENTENCE).parent; while (box && typeof box.props.onLayout !== 'function') box = box.parent;
    await act(async () => { (box?.props.onLayout as (e: object) => void)({ nativeEvent: { layout: { x: 24, y: top, width: 327, height: 40 } } }); });
    expect(went).toEqual(to);
    await view.unmount();
  });
});

describe('one event: the words on its buttons', () => {
  const said = (p: Part): string => (p.children ?? []).map((c) => (typeof c === 'string' ? c : said(c))).join('');
  // phoneScreen breaks a word that is wider than its room by its letters, as a phone does and a browser does not.
  it.each([1, 1.3, 1.6, 2, 3.1])('text times %s, 320 to 390 wide: no word is broken; the two quiet buttons are a row, and from 1.6 on one under the other', async (text) => {
    const broken: string[] = [], rows = new Set<boolean>();
    for (const status of [null, 'going', 'maybe']) for (const [width, height, strip] of [[320, 568, 20], [360, 640, 24], [375, 667, 20], [390, 844, 47]]) {
      [mockStatus, mockParams] = [status, { eventId: 'e-1' }];
      const view = await open(<CommunityEventDetailScreen />, { os: 'ios', width, height, strip }, text);
      const all = placed([view.toJSON() as unknown as Part], { width, height, fontScale: text, insets: { top: strip, bottom: 0, left: 0, right: 0 } });
      for (const p of all) {
        if (p.part.type !== 'Text' || !/^(Withdraw|Maybe|Going|Change to maybe|Can.t make it|Selected: maybe|Switch to going|Open link in browser)$/.test(said(p.part))) continue;
        const lines = Math.round(p.height / (Number(StyleSheet.flatten(p.part.props.style as object as never)['lineHeight' as never]) * text));
        if (lines > said(p.part).split(' ').length || p.x + p.width > width) broken.push(`${width}: ${said(p.part)}, ${lines} lines, to ${Math.round(p.x + p.width)}`);
      }
      const [maybe, declined] = ['maybe', 'declined'].map((b) => all.find((p) => p.part.props.testID === `community-event-rsvp-${b}`));
      if (maybe && declined) rows.add(maybe.y === declined.y);
      await view.unmount();
    }
    expect([broken, [...rows]]).toEqual([[], [text < 1.6]]);
  }, 60_000);
});

describe('New post and New message: the button', () => {
  const ROOT = 'community-composer-screen', BUTTON = 'community-composer-submit';
  it.each(SIZES)('%s: in sight under a text longer than the page, keyboard down and up, with "Post published." over it', async (_name, phone, text) => {
    for (const mode of ['post', 'dm']) for (const keyboard of [false, true]) {
      mockParams = { mode, recipientId: 'coach-1' };
      const view = await open(<CommunityComposerScreen />, phone, text);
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

describe('New message: the words that are being written', () => {
  const ROOT = 'community-composer-screen', BODY = 'community-composer-body', COUNT = 'Body character count', SEND = 'community-composer-submit', RETRY = 'community-composer-retry';
  const css = (p: Part) => StyleSheet.flatten((typeof p.props.style === 'function' ? (p.props.style as (s: object) => object)({ pressed: false }) : p.props.style) as never) as Record<string, unknown> | undefined;
  const filled = (page: Part) => findParts(page, (p) => p.props.accessibilityRole === 'button' && css(p)?.backgroundColor === lightTokens.accent).map(({ part }) => part.props.accessibilityLabel);

  it.each(SIZES)('%s: a minute without a signal is told under the count; the field stays where it is, its first line in sight, and Send (Post) is the one filled button', async (_name, phone, text) => {
    for (const mode of ['dm', 'post']) { // New post has its title over the field
      mockSignal.gone = false;
      mockParams = { mode, recipientId: 'coach-1' };
      const view = await open(<CommunityComposerScreen />, phone, text);
      if (mode === 'post') await fireEvent.changeText(view.getByTestId('community-composer-title'), 'My knee');
      await fireEvent.changeText(view.getByTestId(BODY), 'Hi Sam, my knee feels fine.');
      const before = await onPhone(view, ROOT, phone, text, true);
      mockSignal.gone = true;
      await fireEvent.changeText(view.getByTestId(BODY), 'Hi Sam, my knee feels fine now.');
      const { page, frames, frame, edge } = await onPhone(view, ROOT, phone, text, true);
      expect([mode, frame(BODY)]).toEqual([mode, before.frame(BODY)]);
      if (mode === 'dm') expect(Math.min(edge, frame(SEND).y - 12) - (frame(BODY).y + 16)).toBeGreaterThanOrEqual(26 * text);
      const count = frames.get(findParts(page, (p) => p.props.accessibilityLabel === COUNT)[0].part) as Frame;
      expect(frame(RETRY).y).toBeGreaterThanOrEqual(endOf(count));
      expect(filled(page)).toEqual([mode === 'dm' ? 'Send message' : 'Post']);
      await view.unmount();
    }
  });

  // Android brings the line in use into view by itself.
  it.each(SIZES.filter(([, phone]) => phone.os === 'ios'))('%s: the line being typed stands over the foot, from the first to the fourteenth, and when the signal goes', async (_name, phone, text) => {
    mockParams = { mode: 'dm', recipientId: 'coach-1' };
    const view = await open(<CommunityComposerScreen />, phone, text);
    let now = await onPhone(view, ROOT, phone, text, true), y = 0;
    const room = now.frames.get(now.scrollOf(withId(BODY)) as Part) as Frame;
    jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((to) => { y = (to as { y: number }).y; });
    jest.spyOn(ScrollView.prototype as unknown as { getInnerViewRef: () => unknown }, 'getInnerViewRef').mockReturnValue({});
    const inUse = { measureLayout: (_to: unknown, answer: (x: number, y: number, w: number, h: number) => void) => { const f = now.frame(BODY); answer(f.x, f.y - room.y, f.width, f.height); } };
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(inUse as never);
    let host = view.getByTestId(BODY).parent; while (host && !/ScrollView$/.test(String(host.type))) host = host.parent;
    /** The phone tells the scroll view, and it alone: unlike a press this never reaches a part around it. */
    const tell = (what: string, ...said: unknown[]) => act(async () => { (host?.props[what] as ((...a: unknown[]) => void) | undefined)?.(...said); });
    await tell('onLayout', { nativeEvent: { layout: room } });
    await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: phone.height - phone.keyboard, width: phone.width, height: phone.keyboard } }); });
    const hidden: string[] = [];
    /** The words with one more line at their end: the phone lays them out, tells that the page has grown, and this line is looked for. */
    const type = async (lines: number, what = `line ${lines}`) => {
      await fireEvent.changeText(view.getByTestId(BODY), Array(lines).fill('One more').join('\n'));
      now = await onPhone(view, ROOT, phone, text, true);
      await tell('onContentSizeChange', phone.width, endOf(now.frame(BODY)));
      const end = now.frame(BODY).y + 17 + lines * 26 * text - y; // the field's line and padding, 17 together, then its lines
      if (end - 26 * text < room.y || end > endOf(room) + 0.5) hidden.push(`${what}: ${Math.round(end - endOf(room))} under the foot`);
    };
    for (let lines = 1; lines <= 14; lines += 1) await type(lines);
    mockSignal.gone = true;
    await type(15, 'the next line, without a signal');
    expect(now.frame(RETRY)).toBeTruthy();
    expect(hidden).toEqual([]);
    await view.unmount();
  }, 60_000);
});
