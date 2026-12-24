/**
 * LS seat, round 1 on growth-project-mobile#1174: one event laid out by the phone's own engine (testSupport/phoneScreen).
 * No word of a button is broken by its letters, and a link that did not open says so in sight. Real: the page, its bar, the
 * icons. Stood in: the hooks' answers and the navigator.
 */
import React from 'react';
import { Dimensions, Linking, Platform, ScrollView, StyleSheet, View as RNView } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { SIZES, type SmallPhone } from '../../../testSupport/phonePage';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), isFocused: () => true, getState: () => ({ index: 1 }) }),
  useRoute: () => ({ key: 'k', params: { eventId: 'e-1' } }), useIsFocused: () => true, useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('../../../hooks/useCommunity', () => ({ useCommunityMe: () => ({ data: { workspace_id: 'ws' } }) }));
let mockEvent: Record<string, unknown> = {};
jest.mock('../../../hooks/useCommunityEvents', () => ({
  useCommunityEvent: () => ({ isLoading: false, isError: false, refetch: jest.fn(), data: mockEvent }),
  useRsvpEvent: () => ({ mutate: jest.fn(), isPending: false }),
}));
import CommunityEventDetailScreen from '../CommunityEventDetailScreen';

jest.setTimeout(300_000);
const LONG = 'Meet at the bridge at nine. Bring water and a light jacket, it is cold by the river. We walk five kilometers at an easy pace, with a stop at the bakery halfway, and we are back before noon. Children and dogs are welcome.';
const event = (extra: object = {}) => ({
  id: 'e-1', workspace_id: 'ws', title: 'Sunday walk along the river', description: LONG, state: 'scheduled', starts_at: '2026-12-27T09:00:00.000Z', ends_at: null,
  external_url: 'https://example.com/map', canceled: false, viewer_rsvp_status: null, rsvp_counts: { going: 3, maybe: 1, declined: 0, attended: 0, missed: 0 }, ...extra,
});
const realOS = Platform.OS;
afterEach(() => { jest.restoreAllMocks(); Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); });
const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
const ends = (p: Placed) => p.y + p.height;
const open = async (phone: SmallPhone, text: number) => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => phone.os });
  const size = { width: phone.width, height: phone.height, scale: 3, fontScale: text };
  Dimensions.set({ window: size, screen: size });
  const view = await render(<SafeAreaProvider initialMetrics={{ insets: { top: phone.strip, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, width: phone.width, height: phone.height } }}><CommunityEventDetailScreen /></SafeAreaProvider>);
  const edge = phone.height - phone.tabs;
  return { view, edge, lay: () => onPhone([view.toJSON() as unknown as Part].flat(), { width: phone.width, height: edge, fontScale: text, insets: { top: phone.strip, bottom: 0, left: 0, right: 0 } }) };
};
const byId = (all: Placed[], id: string) => all.find((a) => a.part.props.testID === id) as Placed;

it.each(SIZES)('%s: no word on a button is broken by its letters', async (_name, phone, text) => {
  const broken: string[] = [];
  for (const status of [null, 'going', 'maybe']) {
    mockEvent = event({ viewer_rsvp_status: status });
    const { view, lay } = await open(phone, text);
    const all = lay();
    for (const id of ['going', 'maybe', 'declined'].map((b) => `community-event-rsvp-${b}`)) {
      const button = byId(all, id);
      if (!button) continue;
      const label = all.slice(all.indexOf(button)).find((a) => a.part.type === 'Text' && /[a-z]/i.test(said(a.part))) as Placed;
      const lines = Math.round(label.height / (Number(StyleSheet.flatten(label.part.props.style as object as never)['lineHeight' as never]) * text));
      if (lines > said(label.part).split(' ').length) broken.push(`${said(label.part)}: ${lines} lines`);
    }
    await view.unmount();
  }
  expect(broken).toEqual([]);
});

it.each(SIZES)('%s: a link that did not open says so in sight, with its button at the lower edge', async (_name, phone, text) => {
  jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no browser'));
  mockEvent = event();
  const { view, edge, lay } = await open(phone, text);
  const before = lay();
  const link = 'community-event-detail-link', sentence = 'community-event-detail-link-error';
  const at = before.indexOf(byId(before, link));
  const page = before.slice(0, at).reverse().find((a) => /ScrollView/.test(a.part.type)) as Placed;
  const y = Math.max(0, ends(byId(before, link)) - edge); // scrolled no further than it takes to see the button
  let host = view.getByTestId(link).parent; while (host && !/ScrollView$/.test(String(host.type))) host = host.parent;
  await fireEvent(host as never, 'layout', { nativeEvent: { layout: page } });
  await fireEvent.scroll(host as never, { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 1, height: 1 }, layoutMeasurement: page } });
  let now = y;
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation((to) => { now = (to as { y: number }).y; });
  jest.spyOn(ScrollView.prototype as unknown as { getInnerViewRef: () => unknown }, 'getInnerViewRef').mockReturnValue({});
  await fireEvent.press(view.getByTestId(link));
  await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
  const after = lay();
  const words = byId(after, sentence);
  // The phone lays the sentence out and tells the box around it.
  let box = view.getByTestId(sentence).parent; while (box && typeof box.props.onLayout !== 'function' && !/ScrollView$/.test(String(box.type))) box = box.parent;
  if (box && !/ScrollView$/.test(String(box.type))) {
    jest.spyOn(RNView.prototype, 'measureLayout').mockImplementation((_to, answer) => answer(0, words.y - page.y, words.width, words.height));
    await act(async () => { (box?.props.onLayout as (e: object) => void)({ nativeEvent: { layout: words } }); });
  }
  expect({ over: Math.round(words.y - now - page.y) >= 0, under: Math.max(0, Math.round(ends(words) - now - edge)) }).toEqual({ over: true, under: 0 });
  await view.unmount();
});
