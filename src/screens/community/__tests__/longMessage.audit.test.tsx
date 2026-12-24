/**
 * AUDIT LS round 2 on growth-project-mobile#1174, point 6: the line being typed in New message on an iPhone, laid out by the
 * phone's own engine: up to a hundred lines, pasted words, the middle of the text (L1, L2 hold); told and not judged: words kept
 * from before and the keyboard put away and back (L3, L5), New post with its title first (L4).
 * Stood in: the hooks' answers, the navigator, icons, the phone's own answers about place and keyboard. Fictional people.
 */
import React from 'react';
import { DeviceEventEmitter, Dimensions, Platform, ScrollView, TextInput } from 'react-native';
import { act, fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { engine, type Frame, type Part } from '../../../testSupport/pageLayout';
import { endOf, onPhone, SIZES, withId, type SmallPhone } from '../../../testSupport/phonePage';

jest.mock('@expo/vector-icons', () => {
  const { View } = require('react-native');
  const Icon = ({ size }: { size?: number }) => <View style={{ width: size ?? 16, height: size ?? 16 }} />;
  return { Ionicons: Icon, MaterialIcons: Icon, Feather: Icon };
});
let mockParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), isFocused: () => true, getState: () => ({ key: 's' }), addListener: () => () => undefined }),
  useRoute: () => ({ key: 'r', params: mockParams }), useFocusEffect: () => undefined, useIsFocused: () => true,
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1', role: 'student', coach_id: 'coach-1' }) }));
const mockRead = { data: [] as unknown[], isLoading: false, isError: false, isSuccess: true, isFetchedAfterMount: true, isStale: false, refetch: jest.fn() };
jest.mock('../../../hooks/useCommunity', () => ({
  useCommunityMe: () => ({ data: { workspace_id: 'ws' }, isLoading: false, isError: false, refetch: jest.fn() }),
  useDmMessages: () => mockRead, usePosts: () => mockRead, useMyCoachName: () => ({ name: null, settled: true }),
  useCreatePost: () => ({ mutate: jest.fn(), isPending: false }), useSendDm: () => ({ mutate: jest.fn(), isPending: false }),
}));

import CommunityComposerScreen from '../CommunityComposerScreen';

const realOS = Platform.OS;
beforeAll(() => { engine(); }, 120_000);
afterEach(() => { jest.restoreAllMocks(); Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); });
const ROOT = 'community-composer-screen', BODY = 'community-composer-body', TITLE = 'community-composer-title';
const IPHONES = SIZES.filter(([, phone]) => phone.os === 'ios');
const words = (n: number) => Array(n).fill('One more').join('\n');

async function start(phone: SmallPhone, text: number, mode = 'dm') {
  mockParams = { mode, recipientId: 'coach-1' };
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => phone.os });
  const size = { width: phone.width, height: phone.height, scale: 3, fontScale: text };
  Dimensions.set({ window: size, screen: size });
  const view = await (render(
    <SafeAreaProvider initialMetrics={{ insets: { top: phone.strip, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, width: phone.width, height: phone.height } }}><CommunityComposerScreen /></SafeAreaProvider>,
  ) as Promise<RenderResult>);
  const s = { y: 0, up: false, inUse: BODY };
  let now = await onPhone(view, ROOT, phone, text, false);
  let room = now.frames.get(now.scrollOf(withId(BODY)) as Part) as Frame;
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((to) => { s.y = Math.max(0, (to as { y: number }).y); });
  jest.spyOn(ScrollView.prototype as unknown as { getInnerViewRef: () => unknown }, 'getInnerViewRef').mockReturnValue({});
  const inUse = { measureLayout: (_to: unknown, answer: (x: number, y: number, w: number, h: number) => void) => { const f = now.frame(s.inUse); answer(f.x, f.y - room.y, f.width, f.height); } };
  jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(inUse as never);
  let host = view.getByTestId(BODY).parent; while (host && !/ScrollView$/.test(String(host.type))) host = host.parent;
  const tell = (what: string, ...said: unknown[]) => act(async () => { (host?.props[what] as ((...a: unknown[]) => void) | undefined)?.(...said); });
  const lay = async () => { now = await onPhone(view, ROOT, phone, text, s.up); room = now.frames.get(now.scrollOf(withId(BODY)) as Part) as Frame; };
  await tell('onLayout', { nativeEvent: { layout: room } });
  const me = {
    view, state: s,
    keyboard: async () => {
      s.up = true; await lay();
      await tell('onLayout', { nativeEvent: { layout: room } });
      await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: phone.height - phone.keyboard, width: phone.width, height: phone.keyboard } }); });
      await act(async () => { await Promise.resolve(); });
    },
    away: async () => {
      await act(async () => { const e = { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: phone.height, width: phone.width, height: 0 } }; DeviceEventEmitter.emit('keyboardWillHide', e); DeviceEventEmitter.emit('keyboardDidHide', e); });
      s.up = false; await lay();
      await tell('onLayout', { nativeEvent: { layout: room } });
    },
    write: async (id: string, said: string) => { await fireEvent.changeText(view.getByTestId(id), said); await lay(); await tell('onContentSizeChange', phone.width, endOf(now.frame(BODY)) - room.y + 60); },
    scroll: async (y: number) => { s.y = y; await tell('onScroll', { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 1, height: 1 }, layoutMeasurement: room } }); },
    /** The furthest a person can scroll: the field, the count under it and the page's own end. */
    room: () => room.height,
    end: () => endOf(now.frame(BODY)) - room.y,
    /** How far line `n` (from 1) stands out of sight: over the top below 0, under the foot above 0, in sight 0. */
    out: (n: number) => {
      const bottom = now.frame(BODY).y + 17 + n * 26 * text - s.y, top = bottom - 26 * text;
      return top < room.y - 0.5 ? Math.round(top - room.y) : bottom > endOf(room) + 0.5 ? Math.round(bottom - endOf(room)) : 0;
    },
  };
  return me;
}

describe.each(IPHONES)('%s', (_name, phone, text) => {
  it('L1 typed line by line to forty, pasted to a hundred, and one more: the last line is in sight', async () => {
    const page = await start(phone, text);
    await page.keyboard();
    const hidden: string[] = [];
    for (let n = 1; n <= 40; n += 1) { await page.write(BODY, words(n)); if (page.out(n)) hidden.push(`${n}: ${page.out(n)}`); }
    for (const n of [100, 101]) { await page.write(BODY, words(n)); if (page.out(n)) hidden.push(`${n}: ${page.out(n)}`); }
    expect(hidden).toEqual([]);
    await page.view.unmount();
  }, 60_000);

  it('L2 the middle of the text: at the end of the page a line typed in between stays where it is; further up the page never jumps', async () => {
    const page = await start(phone, text);
    await page.keyboard();
    for (let n = 1; n <= 20; n += 1) await page.write(BODY, words(n));
    // The line in the middle of what is in sight now is tapped, and five lines are typed there.
    const seen = Array.from({ length: 20 }, (_, i) => i + 1).filter((n) => page.out(n) === 0);
    let caret = seen[Math.floor(seen.length / 2)];
    const hidden: string[] = [];
    for (let n = 21; n <= 25; n += 1) { await page.write(BODY, words(n)); caret += 1; if (page.out(caret)) hidden.push(`end, line ${caret}: ${page.out(caret)}`); }
    // Up to the first lines, a tap on the second, two lines typed there.
    await page.scroll(0);
    for (let n = 26; n <= 27; n += 1) { await page.write(BODY, words(n)); if (page.state.y !== 0) hidden.push(`top: went to ${page.state.y}`); }
    expect(hidden).toEqual([]);
    await page.view.unmount();
  }, 60_000);

  it('L3 (told) words kept from before, forty lines, and a tap on the last one: how far the typed line stands under the foot', async () => {
    const page = await start(phone, text);
    await page.write(BODY, words(40));
    await page.scroll(Math.max(0, page.end() - page.room() + 60)); // to the very end, then the tap
    await page.keyboard();
    const at = [page.out(40)];
    await page.write(BODY, words(41)); at.push(page.out(41));
    process.stdout.write(`L3 ${_name}: line 40 ${at[0]}, line 41 ${at[1]}\n`);
    expect(at).toHaveLength(2);
    await page.view.unmount();
  }, 60_000);

  it('L5 (told) twelve and twenty lines typed, the keyboard put away, and a tap on the last line to go on: how far the typed line stands under the foot', async () => {
    for (const lines of [8, 12, 20]) {
      const page = await start(phone, text);
      await page.keyboard();
      for (let n = 1; n <= lines; n += 1) await page.write(BODY, words(n));
      await page.away();
      await page.scroll(Math.max(0, page.end() - page.room() + 60)); // the last line in sight, then the tap
      await page.keyboard();
      const at = [page.out(lines)];
      await page.write(BODY, words(lines + 1)); at.push(page.out(lines + 1));
      process.stdout.write(`L5 ${_name}, ${lines} lines: ${at[0]}, the next ${at[1]}\n`);
      expect(at).toHaveLength(2);
      await page.view.unmount();
    }
  }, 60_000);

  it('L4 (told) New post: the title is written, then the text with the keyboard up: how far the typed line stands under the foot', async () => {
    const page = await start(phone, text, 'post');
    page.state.inUse = TITLE;
    await page.keyboard();
    await page.write(TITLE, 'My knee');
    page.state.inUse = BODY;
    const at: string[] = [];
    for (let n = 1; n <= 16; n += 1) { await page.write(BODY, words(n)); if (page.out(n)) at.push(`${n}: ${page.out(n)}`); }
    process.stdout.write(`L4 ${_name}: ${at.join(', ') || 'all in sight'}\n`);
    expect(at.length).toBeLessThan(17);
    await page.view.unmount();
  }, 60_000);
});
