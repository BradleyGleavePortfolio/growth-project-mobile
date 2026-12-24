/**
 * LO-1174 round 2: New message on an iPhone, and the buttons of one event, laid out by the phone's own engine.
 * Stand-ins as in communityAnswersInSight.test.tsx. Fictional people.
 */
import React from 'react';
import { DeviceEventEmitter, Dimensions, Platform, ScrollView, TextInput } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { engine, type Frame, type Part } from '../../../testSupport/pageLayout';
import { endOf, onPhone, SIZES, withId, type SmallPhone } from '../../../testSupport/phonePage';
import { onPhone as placed } from '../../../testSupport/phoneScreen';

jest.mock('@expo/vector-icons', () => {
  const { View } = require('react-native');
  return { Ionicons: ({ size }: { size: number }) => <View style={{ width: size, height: size }} /> };
});
// The band "You are offline" of the app's root (OfflineBanner, over every page): drawn here to know how tall it is.
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isConnected: false, isInternetReachable: false }), isEffectivelyOnline: () => false }));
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
import OfflineBanner from '../../../components/OfflineBanner';
import CommunityEventDetailScreen from '../CommunityEventDetailScreen';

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

describe('New message on an iPhone: the words that are being written', () => {
  const ROOT = 'community-composer-screen', BODY = 'community-composer-body';
  type Kind = 'typed' | 'resumed' | 'taller keyboard' | 'the band';
  /** How much of the page the band takes: its height under the clock's strip. */
  const bandOn = async (phone: SmallPhone, text: number) => {
    const view = await open(<OfflineBanner />, phone, text);
    const all = placed([view.toJSON() as unknown as Part], { width: phone.width, height: phone.height, fontScale: text, insets: { top: phone.strip, bottom: 0, left: 0, right: 0 } });
    const band = all.find((p) => p.part.props.accessibilityRole === 'alert');
    await view.unmount();
    return Math.round((band?.height ?? NaN) - phone.strip);
  };
  const IPHONES = SIZES.filter(([, phone]) => phone.os === 'ios');
  /** How far the line at the end of the words is out of sight, in points (0: in sight). */
  const walk = async (phone: SmallPhone, text: number, steps: number[], kind: Kind) => {
    const cut = kind === 'taller keyboard' ? 44 : kind === 'the band' ? await bandOn(phone, text) : 0;
    mockParams = { mode: 'dm', recipientId: 'coach-1' };
    const view = await open(<CommunityComposerScreen />, phone, text);
    const lines = (n: number) => fireEvent.changeText(view.getByTestId(BODY), Array(n).fill('One more').join('\n'));
    if (kind === 'resumed') await lines(steps[0]);
    let now = await onPhone(view, ROOT, phone, text, true), y = 0;
    const room = now.frames.get(now.scrollOf(withId(BODY)) as Part) as Frame;
    jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((to) => { y = (to as { y: number }).y; });
    jest.spyOn(ScrollView.prototype as unknown as { getInnerViewRef: () => unknown }, 'getInnerViewRef').mockReturnValue({});
    const inUse = { measureLayout: (_to: unknown, answer: (x: number, y: number, w: number, h: number) => void) => { const f = now.frame(BODY); answer(f.x, f.y - room.y, f.width, f.height); } };
    jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(inUse as never);
    let host = view.getByTestId(BODY).parent; while (host && !/ScrollView$/.test(String(host.type))) host = host.parent;
    const tell = (what: string, ...said: unknown[]) => act(async () => { (host?.props[what] as ((...a: unknown[]) => void) | undefined)?.(...said); });
    const keyboard = () => act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: phone.height - phone.keyboard, width: phone.width, height: phone.keyboard } }); await new Promise((r) => setTimeout(r, 5)); });
    await tell('onLayout', { nativeEvent: { layout: room } });
    await keyboard();
    const out: number[] = [];
    let foot = endOf(room);
    const look = (n: number) => { const end = now.frame(BODY).y + 17 + n * 26 * text - y; out.push(end - 26 * text < room.y - 0.5 ? Math.round(end - 26 * text - room.y) : Math.max(0, Math.round(end - foot))); };
    if (kind === 'resumed') look(steps[0]);
    for (const n of kind === 'resumed' ? steps.slice(1) : steps) {
      await lines(n);
      now = await onPhone(view, ROOT, phone, text, true);
      await tell('onContentSizeChange', phone.width, endOf(now.frame(BODY)));
      look(n);
      if (cut && n === steps[0]) { // the keyboard with the small pictures is taller by a row; the band moves the page down: either way the scroll view is that much shorter
        foot -= cut;
        await tell('onLayout', { nativeEvent: { layout: { ...room, height: room.height - cut } } });
        if (kind === 'taller keyboard') await keyboard();
        else mockSignal.gone = true;
        look(n);
      }
    }
    await view.unmount();
    return out;
  };

  it.each(IPHONES)('V12 %s: 8, 20 and 100 lines, typed or pasted at the end, stand over the foot', async (_name, phone, text) => {
    expect(await walk(phone, text, [1, 8, 20, 100], 'typed')).toEqual([0, 0, 0, 0]);
  }, 60_000);

  it.each(IPHONES)('C2 %s: 16 lines are there already (kept words, or the keyboard closed and opened again), a tap at their end: that line, and the next two, stand over the foot', async (_name, phone, text) => {
    expect(await walk(phone, text, [16, 17, 18], 'resumed')).toEqual([0, 0, 0]);
  }, 60_000);

  it.each(IPHONES)('C2 %s: 16 lines, then a keyboard that is 44 taller: the line, and the next two, stand over the foot', async (_name, phone, text) => {
    expect(await walk(phone, text, [16, 17, 18], 'taller keyboard')).toEqual([0, 0, 0, 0]);
  }, 60_000);

  it.each(IPHONES)('C2 %s: 12 lines are typed, the signal goes and the app\'s band "You are offline" comes over the page: the line, and the next two, stand over the foot', async (_name, phone, text) => {
    expect(await bandOn(phone, text)).toBeGreaterThanOrEqual(36);
    expect(await walk(phone, text, [12, 13, 14], 'the band')).toEqual([0, 0, 0, 0]);
  }, 60_000);

  it('how tall the band is, for the record', async () => {
    const out: string[] = [];
    for (const [name, phone, text] of IPHONES) out.push(`${name}: ${await bandOn(phone, text)}`);
    // eslint-disable-next-line no-console
    console.info(out.join('; '));
    expect(out.join()).not.toMatch(/NaN/);
  });
});

describe('one event without a signal, laid out', () => {
  // 160 and 180 percent beside the sizes of the page's own test; the two buttons keep their height and stand apart.
  it.each([1.59, 1.6, 1.8, 2, 3.1])('V13 text times %s: every button at least 44 high, whole inside the card, none on another', async (text) => {
    const wrong: string[] = [];
    for (const status of [null, 'going', 'maybe']) for (const [width, height, strip] of [[320, 568, 20], [360, 640, 24], [375, 667, 20], [390, 844, 47]]) {
      [mockStatus, mockParams] = [status, { eventId: 'e-1' }];
      const view = await open(<CommunityEventDetailScreen />, { os: 'ios', width, height, strip }, text);
      const all = placed([view.toJSON() as unknown as Part], { width, height, fontScale: text, insets: { top: strip, bottom: 0, left: 0, right: 0 } });
      const buttons = ['going', 'maybe', 'declined'].map((b) => all.find((p) => p.part.props.testID === `community-event-rsvp-${b}`)).filter((p): p is NonNullable<typeof p> => !!p);
      if (buttons.length !== (status ? 2 : 3)) wrong.push(`${width} ${status}: ${buttons.length} buttons`);
      buttons.forEach((a, i) => {
        if (a.height < 44 || a.x < 24 || a.x + a.width > width - 24) wrong.push(`${width} ${status}: ${a.width}x${a.height} at ${a.x}`);
        buttons.slice(i + 1).forEach((b) => { if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) wrong.push(`${width} ${status}: one on another`); });
      });
      await view.unmount();
    }
    expect(wrong).toEqual([]);
  }, 60_000);
});
