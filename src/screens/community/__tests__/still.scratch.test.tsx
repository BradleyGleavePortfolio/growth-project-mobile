/** Scratch: the three pages at 2be50da6 beside the head, at rest, laid out by the phone's own engine. */
import React from 'react';
import { Dimensions, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';

jest.mock('@expo/vector-icons', () => { const { View } = require('react-native'); return { Ionicons: ({ size, name, color }: { size: number; name: string; color: string }) => <View nativeID={`${name} ${color}`} style={{ width: size, height: size }} /> }; });
let mockParams: Record<string, unknown> = {};
const mockNavigation = { navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), popTo: jest.fn(), canGoBack: () => true, isFocused: () => true, getState: () => ({ index: 1 }) };
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNavigation, useRoute: () => ({ key: 'k', params: mockParams }), useIsFocused: () => true, useFocusEffect: () => undefined }));
const mockUser = { id: 'client-1', role: 'student', name: 'Jordan Lee', firstName: 'Jordan', coach_id: 'coach-1' };
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
const mockOk = (data: unknown) => ({ data, isLoading: false, isError: false, isSuccess: true, isPending: false, isFetching: false, isRefetching: false, isFetchedAfterMount: true, isStale: false, error: null, refetch: jest.fn() });
const mockOut = () => ({ ...mockOk(undefined), isLoading: true, isPending: true, isSuccess: false, isFetching: true });
const mockBad = () => ({ ...mockOk(undefined), isError: true, isSuccess: false, error: { kind: 'network', status: 0 } });
const mockS: Record<string, any> = {};
jest.mock('../../../hooks/useCommunity', () => ({ ...jest.requireActual('../../../hooks/useCommunity'), useCommunityMe: () => mockS.me, useDmMessages: () => mockS.chat, usePosts: () => mockS.posts, useDmThreads: () => mockS.threads, useMyCoachName: () => ({ name: 'Sam Carter', settled: true }), useCreatePost: () => ({ mutate: jest.fn(), isPending: false }), useSendDm: () => ({ mutate: jest.fn(), isPending: false }) }));
jest.mock('../../../hooks/useCommunityEvents', () => ({ useCommunityEvent: () => mockS.event, useRsvpEvent: () => ({ mutate: jest.fn(), isPending: false }) }));
import Event from '../CommunityEventDetailScreen';
import Composer from '../CommunityComposerScreen';
import List from '../CommunityDmListScreen';
import EventWas from '../CommunityEventDetailScreen.was';
import ComposerWas from '../CommunityComposerScreen.was';
import ListWas from '../CommunityDmListScreen.was';

const event = (extra: object = {}) => mockOk({ id: 'e-1', workspace_id: 'ws', title: 'Sunday walk along the river', description: 'Meet at the bridge at nine. Bring water.', state: 'scheduled', starts_at: '2026-12-27T09:00:00.000Z', ends_at: null, external_url: 'https://example.com/map', canceled: false, viewer_rsvp_status: null, rsvp_counts: { going: 3, maybe: 1, declined: 0, attended: 0, missed: 0 }, ...extra });
const thread = (n: number, other: string) => ({ thread_id: `t-${n}`, workspace_id: 'ws', other_user_id: other, created_at: '2026-12-20T10:00:00.000Z', last_message_at: '2026-12-20T10:00:00.000Z' });
const E = { eventId: 'e-1' }, DM = { mode: 'dm', recipientId: 'coach-1' }, POST = { mode: 'post' };
type Case = [string, React.ComponentType<any>, React.ComponentType<any>, object, object, object, string[][]?];
const CASES: Case[] = [
  ...([['no answer yet', {}], ['going', { viewer_rsvp_status: 'going' }], ['maybe', { viewer_rsvp_status: 'maybe' }], ['declined', { viewer_rsvp_status: 'declined' }], ['canceled', { canceled: true }], ['over', { state: 'reflected' }], ['live', { state: 'live' }], ['a link alone', { description: null }], ['words alone', { external_url: null }], ['neither', { description: null, external_url: null }]] as [string, object][]).map(([n, x]): Case => [`event, ${n}`, Event, EventWas, E, { event: event(x) }, {}]),
  ['event, on its way', Event, EventWas, E, { event: mockOut() }, {}], ['event, did not load', Event, EventWas, E, { event: mockBad() }, {}], ['event, is gone', Event, EventWas, E, { event: mockOk(null) }, {}],
  ['New message, empty', Composer, ComposerWas, DM, {}, {}], ['New message, written', Composer, ComposerWas, DM, {}, {}, [['community-composer-body', 'Hi Sam, my knee feels fine again.']]],
  ['New message, on its way', Composer, ComposerWas, DM, { me: mockOut(), chat: mockOut() }, {}], ['New message, did not load', Composer, ComposerWas, DM, { me: mockBad(), chat: mockOut() }, {}], ['New message, no space', Composer, ComposerWas, DM, { me: mockOk({ workspace_id: null }) }, {}],
  ['New post, empty', Composer, ComposerWas, POST, {}, {}], ['New post, written', Composer, ComposerWas, POST, {}, {}, [['community-composer-title', 'My first week'], ['community-composer-body', 'Three walks.']]],
  ['Messages, with rows', List, ListWas, {}, {}, {}], ['Messages, none', List, ListWas, {}, { threads: mockOk([]) }, {}], ['Messages, on its way', List, ListWas, {}, { me: mockOut() }, {}], ['Messages, did not load', List, ListWas, {}, { me: mockBad() }, {}], ['Messages, threads did not load', List, ListWas, {}, { threads: mockBad() }, {}],
  ['Messages in the tab, with rows', List, ListWas, {}, {}, { embedded: true, workspaceId: 'ws', prerequisiteLoading: false, prerequisiteError: false }], ['Messages in the tab, did not load', List, ListWas, {}, { me: mockBad() }, { embedded: true, workspaceId: null, prerequisiteLoading: false, prerequisiteError: true }],
];
const SKIP = /^(on[A-Z]|children$|ref$|refreshControl$|data$|getItem|renderItem|keyExtractor|viewabilityConfig|stickyHeader|ListHeader|CellRenderer)/;
const plain = (v: unknown): unknown => (typeof v === 'function' ? 'fn' : v && typeof v === 'object' ? JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === 'function' ? 'fn' : x))) : v);
const words = (p: Part): string => (p.children ?? []).filter((c) => typeof c === 'string').join('');
beforeEach(() => { jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-24T10:00:00.000Z')); });
it.each([[390, 844, 47], [375, 667, 20]])('at rest, %i by %i', async (width, height, top) => {
  const size = { width, height, scale: 3, fontScale: 1 }; Dimensions.set({ window: size, screen: size });
  const told: string[] = [];
  for (const [name, Now, Was, params, state, props, typed] of CASES) {
    for (const os of ['ios', 'android'] as const) {
      Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
      const draw = async (Page: React.ComponentType<any>) => {
        mockParams = params as never;
        Object.assign(mockS, { me: mockOk({ workspace_id: 'ws', former_coach_dms: [] }), chat: mockOk([]), posts: mockOk([]), threads: mockOk([thread(1, 'coach-1'), thread(2, 'm-2'), thread(3, 'm-3')]), event: event() }, state);
        const view = await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom: 0, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}><Page {...props} /></SafeAreaProvider>);
        for (const [id, text] of typed ?? []) await fireEvent.changeText(view.getByTestId(id), text);
        await act(async () => { await Promise.resolve(); });
        const all = onPhone([view.toJSON() as unknown as Part].flat(), { width, height, fontScale: 1, insets: { top, bottom: 0, left: 0, right: 0 } });
        const out = all.map((p) => ({ type: p.part.type, at: [p.x, p.y, p.width, p.height], words: words(p.part), style: plain(StyleSheet.flatten(p.part.props.style as never)), props: Object.fromEntries(Object.entries(p.part.props).filter(([k]) => !SKIP.test(k) && k !== 'style').map(([k, v]) => [k, plain(v)])) }));
        await view.unmount();
        return out;
      };
      const [now, was] = [await draw(Now), await draw(Was)];
      const diffs = new Set<string>();
      if (now.length !== was.length) diffs.add(`parts ${was.length} to ${now.length}`);
      now.forEach((p, i) => { const q = was[i]; if (!q) return; for (const k of ['type', 'at', 'words', 'style'] as const) if (JSON.stringify(p[k]) !== JSON.stringify(q[k])) diffs.add(`${k} ${JSON.stringify(q[k])} to ${JSON.stringify(p[k])}`); for (const k of new Set([...Object.keys(p.props), ...Object.keys(q.props)])) if (JSON.stringify(p.props[k]) !== JSON.stringify(q.props[k])) diffs.add(`prop ${k} ${JSON.stringify(q.props[k])} to ${JSON.stringify(p.props[k])}`); });
      told.push(`STILL ${width} ${os} | ${name} | ${now.length} parts | ${diffs.size ? [...diffs].slice(0, 6).join(' ; ') : 'the same'}`);
    }
  }
  require('fs').writeSync(1, `${told.join('\n')}\n`);
}, 300_000);
