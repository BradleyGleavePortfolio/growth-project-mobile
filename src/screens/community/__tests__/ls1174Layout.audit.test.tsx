/** LS-1174-1: numbers of the event page and the composer on a phone, this change beside main. */
import React from 'react';
import { Dimensions, Platform } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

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
const SHORT = 'Meet at the bridge at nine. Bring water and a light jacket.';
const LONG = 'Meet at the bridge at nine. Bring water and a light jacket, it is cold by the river. We walk five kilometers at an easy pace, with a stop at the bakery halfway, and we are back before noon. Children and dogs are welcome.';
let mockEvent: Record<string, unknown> = {};
const mockAnswer = jest.fn();
jest.mock('../../../hooks/useCommunityEvents', () => ({
  useCommunityEvent: () => ({ isLoading: false, isError: false, refetch: jest.fn(), data: mockEvent }),
  useRsvpEvent: () => ({ mutate: mockAnswer, isPending: false }),
}));
import NewEvent from '../CommunityEventDetailScreen';
import OldEvent from '../Ls1174OldEvent';
import NewComposer from '../CommunityComposerScreen';
import OldComposer from '../Ls1174OldComposer';

jest.setTimeout(600000);
const event = (extra: object = {}) => ({
  id: 'e-1', workspace_id: 'ws', title: 'Sunday walk along the river', description: SHORT, state: 'scheduled', starts_at: '2026-12-27T09:00:00.000Z', ends_at: null,
  external_url: 'https://example.com/map', canceled: false, viewer_rsvp_status: null, rsvp_counts: { going: 3, maybe: 1, declined: 0, attended: 0, missed: 0 }, ...extra,
});
const PHONES = [
  { name: '320x568', os: 'ios', width: 320, height: 568, strip: 20, tabs: 64, keyboard: 253 },
  { name: '360x640', os: 'android', width: 360, height: 640, strip: 24, tabs: 64, keyboard: 260 },
  { name: '375x667', os: 'ios', width: 375, height: 667, strip: 20, tabs: 64, keyboard: 260 },
  { name: '390x844', os: 'ios', width: 390, height: 844, strip: 47, tabs: 98, keyboard: 336 },
] as const;
const TEXT = [1, 1.3, 2, 3.1];
const realOS = Platform.OS;
afterEach(() => { jest.restoreAllMocks(); Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS }); });
const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
const ends = (p: Placed) => p.y + p.height;
const open = async (page: React.ReactElement, phone: (typeof PHONES)[number], text: number) => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => phone.os });
  const size = { width: phone.width, height: phone.height, scale: 3, fontScale: text };
  Dimensions.set({ window: size, screen: size });
  const insets = { top: phone.strip, bottom: 0, left: 0, right: 0 };
  return render(<SafeAreaProvider initialMetrics={{ insets, frame: { x: 0, y: 0, width: phone.width, height: phone.height } }}>{page}</SafeAreaProvider>);
};
const lay = (view: Awaited<ReturnType<typeof open>>, phone: (typeof PHONES)[number], text: number, room: number) =>
  onPhone([view.toJSON() as unknown as Part].flat(), { width: phone.width, height: room, fontScale: text, insets: { top: phone.strip, bottom: 0, left: 0, right: 0 } });
const style = (p: Part) => (require('react-native').StyleSheet.flatten(p.props.style) ?? {}) as Record<string, number>;
/** A line of words broken inside a word: more lines than words can explain. */
const broken = (all: Placed[], text: number) => all.filter((a) => a.part.type === 'Text' && said(a.part).trim()).flatMap((a) => {
  const words = said(a.part).trim().split(/\s+/).length, cap = Math.min(text, (a.part.props.maxFontSizeMultiplier as number | undefined) ?? 99);
  const lh = (style(a.part).lineHeight ?? (style(a.part).fontSize ?? 14) * 1.21) * cap;
  const lines = Math.round(a.height / lh);
  return lines > words ? [`"${said(a.part)}" ${lines} lines`] : [];
});
const outside = (all: Placed[], width: number) => all.filter((a) => a.part.type === 'Text' && said(a.part).trim() && (a.x < -0.5 || a.x + a.width > width + 0.5)).map((a) => `"${said(a.part)}" ${Math.round(a.x)}..${Math.round(a.x + a.width)}`);

it('L1 the event at first sight: where each button ends, over (minus) or under the lower edge', async () => {
  const out: string[] = [];
  for (const [what, extra] of [['short, link', {}], ['short, no link', { external_url: null }], ['long, link', { description: LONG }], ['no words, link', { description: null }], ['two-line title, short, link', { title: 'Sunday walk along the river with the whole group' }], ['going', { viewer_rsvp_status: 'going' }], ['maybe', { viewer_rsvp_status: 'maybe' }]] as const) {
    for (const phone of PHONES) for (const text of [1, 1.3]) {
      const row: string[] = [];
      for (const [name, Page] of [['main', OldEvent], ['new', NewEvent]] as const) {
        mockEvent = event(extra); mockParams = { eventId: 'e-1' };
        const view = await open(<Page />, phone, text);
        const edge = phone.height - phone.tabs;
        const all = lay(view, phone, text, edge);
        const at = (id: string) => { const f = all.find((a) => a.part.props.testID === id); return f ? Math.round(ends(f) - edge) : '-'; };
        row.push(`${name}: link ${at('community-event-detail-link')}, going ${at('community-event-rsvp-going')}, maybe ${at('community-event-rsvp-maybe')}, last ${at('community-event-rsvp-declined')}`);
        await view.unmount();
      }
      out.push(`${what} | ${phone.name} ${text * 100} | ${row.join(' | ')}`);
    }
  }
  console.log(`LSNUM\n${out.map((l) => `LSNUM ${l}`).join('\n')}`);
});

it('L2 the event: a word broken by its letters, or words outside the phone', async () => {
  const out: string[] = [];
  for (const [what, extra] of [['open', {}], ['going', { viewer_rsvp_status: 'going' }], ['maybe', { viewer_rsvp_status: 'maybe' }], ['canceled', { canceled: true }], ['replay', { state: 'replay' }]] as const) {
    for (const phone of PHONES) for (const text of TEXT) for (const [name, Page] of [['main', OldEvent], ['new', NewEvent]] as const) {
      mockEvent = event(extra); mockParams = { eventId: 'e-1' };
      const view = await open(<Page />, phone, text);
      const all = lay(view, phone, text, phone.height - phone.tabs);
      const wrong = [...broken(all, text), ...outside(all, phone.width).map((l) => `outside ${l}`)];
      if (wrong.length) out.push(`${what} | ${phone.name} ${text * 100} | ${name} | ${wrong.join('; ')}`);
      await view.unmount();
    }
  }
  console.log(`LSNUM\n${out.map((l) => `LSNUM ${l}`).join('\n')}`);
});

it('L3 the composer: the button, the room, and how many lines typed stand over the foot with the keyboard up', async () => {
  const out: string[] = [];
  for (const mode of ['dm', 'post']) for (const phone of PHONES) for (const text of [1, 1.3, 2]) {
    const row: string[] = [];
    for (const [name, Page] of [['main', OldComposer], ['new', NewComposer]] as const) {
      mockParams = { mode, recipientId: 'coach-1' };
      const view = await open(<Page />, phone, text);
      const room = phone.height - phone.keyboard;
      let fits = 0, button = 0, high = 0, height = 0;
      for (let n = 1; n <= 24; n++) {
        await fireEvent.changeText(view.getByTestId('community-composer-body'), Array(n).fill('one line').join('\n'));
        const all = lay(view, phone, text, room);
        const body = all.find((a) => a.part.props.testID === 'community-composer-body')!;
        const page = all.filter((a) => /ScrollView/.test(a.part.type)).pop()!;
        const submit = all.find((a) => a.part.props.testID === 'community-composer-submit')!;
        button = Math.round(ends(submit) - room); high = Math.round(submit.height); height = Math.round(page.height);
        const lh = 26 * text;
        const end = body.y + (Number(style(body.part).paddingTop ?? style(body.part).padding ?? style(body.part).paddingVertical ?? 0)) + Number(style(body.part).borderWidth ?? 0) + n * lh;
        if (end <= ends(page)) fits = n;
      }
      row.push(`${name}: button ${button} (${high} high), room ${height}, lines ${fits}`);
      await view.unmount();
    }
    out.push(`${mode} | ${phone.name} ${text * 100} | ${row.join(' | ')}`);
  }
  console.log(`LSNUM\n${out.map((l) => `LSNUM ${l}`).join('\n')}`);
});

it('L4 a link that did not open, with its button at the lower edge: how much of the sentence stands under the edge', async () => {
  const { Linking } = require('react-native');
  const out: string[] = [];
  for (const description of [SHORT, LONG]) for (const phone of PHONES) for (const text of [1, 1.3]) {
    const row: string[] = [];
    for (const [name, Page] of [['main', OldEvent], ['new', NewEvent]] as const) {
      jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no'));
      mockEvent = event({ description }); mockParams = { eventId: 'e-1' };
      const view = await open(<Page />, phone, text);
      const edge = phone.height - phone.tabs;
      const link = lay(view, phone, text, edge).find((a) => a.part.props.testID === 'community-event-detail-link')!;
      const y = Math.max(0, ends(link) - edge); // scrolled no further than it takes to see the button
      await fireEvent.press(view.getByTestId('community-event-detail-link'));
      await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
      const all = lay(view, phone, text, edge);
      const said1 = all.find((a) => a.part.props.testID === 'community-event-detail-link-error')!;
      row.push(`${name}: scrolled ${Math.round(y)}, sentence ${Math.round(said1.height)} high ends ${Math.round(ends(said1) - y - edge)}`);
      await view.unmount();
    }
    out.push(`${description === SHORT ? 'short' : 'long'} | ${phone.name} ${text * 100} | ${row.join(' | ')}`);
  }
  console.log(`LSNUM\n${out.map((l) => `LSNUM ${l}`).join('\n')}`);
});
