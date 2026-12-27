/* LO round 2: the way to Board settings and back, both real pages on the real native stack, over a server with a delay. */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import api from '../services/api';
import { queryClient } from '../services/queryClient';
import { useBlockedUsersStore } from '../store/blockedUsersStore';
import LeaderboardScreen from '../screens/client/LeaderboardScreen';
import LeaderboardSettingsScreen from '../screens/client/LeaderboardSettingsScreen';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), delete: jest.fn() } }));
jest.mock('../hooks/useCurrentUser', () => {
  const user = { id: 'self', name: 'Jordan Blake', email: 'jordan@example.org', coach_id: 'coach' };
  return { useCurrentUser: () => user };
});

const OTHERS = ['Ana P.', 'Ben T.', 'Cole R.', 'Dee W.', 'Eli M.', 'Fay K.', 'Gus H.'];
type Gate = { go: () => void };
const srv = { on: false, name: null as string | null, counts: false, holdGet: false, holdPost: false, gets: [] as Gate[], posts: [] as Gate[], failGet: 0, losePost: false, refuse: false, reads: 0, saves: [] as object[], heads: [] as unknown[] };
const answer = (header: boolean) => {
  const folk = OTHERS.map((n, i) => ({ userId: `p${i}`, displayName: n, combinedScore: 90 - i * 8, isRequester: false }));
  if (srv.on) folk.push({ userId: 'self', displayName: srv.name ?? 'Jordan B.', combinedScore: 71, isRequester: true });
  folk.sort((a, b) => b.combinedScore - a.combinedScore);
  const all = folk.map((p, i) => ({ ...p, rank: i + 1, weekDelta: 1 }));
  const mine = all.find((p) => p.isRequester);
  const counting = srv.counts && header;
  return { entries: counting && !srv.on ? [] : all, selfRank: mine?.rank ?? null, viewer: { is_opted_in: srv.on, rank: mine?.rank ?? null, score: 71 }, ...(counting ? { sharing_count: all.length } : {}) };
};
const wait = (list: Gate[]) => new Promise<void>((r) => { list.push({ go: r }); });

const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<ParamListBase>();
const Home = () => null;
const settle = async () => { for (let i = 0; i < 5; i += 1) await act(async () => { await Promise.resolve(); }); };
async function open() {
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 780 }, insets: { top: 28, bottom: 24, left: 0, right: 0 } }}>
      <QueryClientProvider client={queryClient}>
        <NavigationContainer ref={nav} initialState={{ index: 1, routes: [{ name: 'Home' }, { name: 'Leaderboard' }] }}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Home" component={Home} />
            <Stack.Screen name="Leaderboard" component={LeaderboardScreen} />
            <Stack.Screen name="LeaderboardSettings" component={LeaderboardSettingsScreen as React.ComponentType<object>} />
          </Stack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await settle();
}
type Node = { props?: Record<string, unknown>; children?: unknown };
/** The words of one page of the stack, covered or not. `hidden` pages are read too: a swipe uncovers them. */
const tree = (): Node[] => { const j = screen.toJSON() as unknown; return (Array.isArray(j) ? j : [j]) as Node[]; };
function find(test: (n: Node) => boolean): Node[] {
  const out: Node[] = [];
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (!n || typeof n !== 'object') return;
    if (test(n as Node)) out.push(n as Node);
    walk((n as Node).children);
  };
  walk(tree());
  return out;
}
function said(n: unknown): string {
  const out: string[] = [];
  const walk = (x: unknown): void => {
    if (typeof x === 'string') { out.push(x); return; }
    if (Array.isArray(x)) { x.forEach(walk); return; }
    if (!x || typeof x !== 'object') return;
    const l = (x as Node).props?.accessibilityLabel; if (typeof l === 'string') out.push(l);
    walk((x as Node).children);
  };
  walk(n); return out.join(' ');
}
const boardPage = () => said(find((n) => n.props?.testID === 'leaderboard-screen')[0]);
const names = (t: string) => [...OTHERS, 'Jordan B.', 'JB'].filter((n) => t.includes(n));
/** What the native stack says when a page is covered or uncovered: the real event, through the real navigator. */
const cards = () => find((n) => typeof n.props?.onDisappear === 'function' && typeof n.props?.onAppear === 'function');
const phone = async (card: number, what: 'onDisappear' | 'onAppear') => { await act(async () => { (cards()[card].props![what] as (e: object) => void)({ nativeEvent: {} }); }); await settle(); };
const toSettings = async () => { await act(async () => { fireEvent.press(screen.getByTestId('leaderboard-settings-link')); }); await settle(); };
const back = async () => { await act(async () => { nav.goBack(); }); await settle(); };
const flip = async (on: boolean) => { await act(async () => { fireEvent(screen.getByTestId('leaderboard-opt-in-switch'), 'valueChange', on); }); await settle(); };
const open1 = async (list: Gate[]) => { await act(async () => { list.shift()!.go(); }); await settle(); };

beforeEach(() => {
  jest.clearAllMocks(); queryClient.clear();
  useBlockedUsersStore.setState({ blocked: [], hydrated: true, userId: 'self' });
  Object.assign(srv, { on: false, name: null, counts: false, holdGet: false, holdPost: false, gets: [], posts: [], failGet: 0, losePost: false, refuse: false, reads: 0, saves: [], heads: [] });
  jest.mocked(api.get).mockImplementation((async (url: string, config?: { headers?: Record<string, string> }) => {
    if (url === '/me/leaderboard') {
      srv.reads += 1; srv.heads.push(config?.headers);
      const now = answer(config?.headers?.['x-client-challenge-view'] === '2'); // the server reads its table as the ask arrives
      if (srv.holdGet) await wait(srv.gets);
      if (srv.failGet > 0) { srv.failGet -= 1; throw new Error('offline'); }
      return { data: now };
    }
    if (url === '/v1/clients/me/coach') return { data: { name: 'Sam Carter' } };
    return { data: [], headers: {} };
  }) as never);
  jest.mocked(api.post).mockImplementation((async (_u: string, body: { enabled: boolean; displayName?: string }) => {
    srv.saves.push(body);
    if (srv.holdPost) await wait(srv.posts);
    Object.assign(srv, { on: body.enabled, name: body.enabled ? body.displayName ?? null : null });
    if (srv.losePost) { srv.losePost = false; throw new Error('timeout of 30000ms exceeded'); }
    return { data: { success: true, enabled: body.enabled } };
  }) as never);
});
afterEach(() => { queryClient.clear(); });

describe('the stack in this test is the real one', () => {
  it('three pages carry the native events', async () => {
    srv.on = true; await open(); await toSettings();
    console.log('CARDS', cards().length, 'ROUTE', nav.getCurrentRoute()?.name, nav.getCurrentRoute()?.params);
    expect(cards()).toHaveLength(3);
  });
});

describe('nothing changed', () => {
  it.each(['arrow', 'swipe'])('a person who shares goes to settings and back (%s)', async (how) => {
    srv.on = true; await open();
    expect(boardPage()).toContain('of 8 sharing');
    await act(async () => { fireEvent.press(screen.getByTestId('leaderboard-full-link')); }); await settle();
    expect(names(boardPage())).toHaveLength(8);
    await toSettings();
    expect(nav.getCurrentRoute()?.name).toBe('LeaderboardSettings');
    await phone(1, 'onDisappear');
    console.log(how, 'UNDER SETTINGS:', boardPage());
    expect(names(boardPage())).toEqual([]);
    const reads = srv.reads; srv.holdGet = true;
    if (how === 'swipe') await phone(1, 'onAppear');
    await back();
    console.log(how, 'BACK, NO ANSWER YET:', boardPage(), 'reads', srv.reads - reads);
    expect(names(boardPage())).toEqual([]);
    await phone(1, 'onAppear');
    await open1(srv.gets);
    console.log(how, 'ANSWER:', boardPage());
    expect(names(boardPage())).toHaveLength(3);
    expect(srv.reads - reads).toBe(1);
  });

  it('a private person looks at How the score works and comes back: the card stands all the time', async () => {
    await open(); srv.holdGet = false;
    await act(async () => { fireEvent.press(screen.getByTestId('leaderboard-how-link')); }); await settle();
    expect(nav.getCurrentRoute()).toMatchObject({ name: 'LeaderboardSettings', params: { at: 'what-counts' } });
    await phone(1, 'onDisappear');
    expect(boardPage()).toContain("7 of Sam's clients share a score.");
    srv.holdGet = true; await back();
    expect(boardPage()).toContain("7 of Sam's clients share a score.");
    await open1(srv.gets);
    expect(boardPage()).toContain("7 of Sam's clients share a score.");
    srv.holdGet = false; await toSettings();
    expect(nav.getCurrentRoute()?.params).toBeUndefined();
  });
});

describe('sharing stopped', () => {
  it.each([[true, 'arrow'], [true, 'swipe'], [false, 'arrow'], [false, 'swipe']])('stopped there; server counts %s, back by %s', async (counts, how) => {
    srv.on = true; srv.counts = counts; await open(); await toSettings(); await phone(1, 'onDisappear');
    await flip(false); expect(srv.on).toBe(false);
    expect(names(boardPage())).toEqual([]);
    srv.holdGet = true;
    if (how === 'swipe') { await phone(1, 'onAppear'); expect(names(boardPage())).toEqual([]); }
    await back();
    expect(names(boardPage())).toEqual([]);
    expect(boardPage()).not.toMatch(/sharing/);
    await open1(srv.gets);
    expect(boardPage()).toContain("7 of Sam's clients share a score.");
    expect(names(boardPage())).toEqual(['Jordan B.']); // the own name, as others would see it
  });

  it('stopped, the read of the way back fails, then Try again', async () => {
    srv.on = true; await open(); await toSettings(); await phone(1, 'onDisappear'); await flip(false);
    srv.failGet = 1; await back();
    console.log('READ FAILED:', boardPage());
    expect(names(boardPage())).toEqual([]);
    await act(async () => { fireEvent.press(screen.getByLabelText('Retry loading leaderboard')); }); await settle();
    expect(boardPage()).toContain("7 of Sam's clients share a score.");
  });

  it('a swipe that is let go: still on settings, then back for real', async () => {
    srv.on = true; await open(); await toSettings(); await phone(1, 'onDisappear'); await flip(false);
    await phone(1, 'onAppear'); await phone(1, 'onDisappear');
    expect(names(boardPage())).toEqual([]);
    await back(); expect(boardPage()).toContain("7 of Sam's clients share a score.");
  });

  it('PROBE stopped and Back in one breath: the save is still on its way when the board reads', async () => {
    srv.on = true; await open(); await toSettings(); await phone(1, 'onDisappear');
    srv.holdPost = true; await flip(false);
    await back();
    console.log('PROBE A route', nav.getCurrentRoute()?.name, 'BOARD:', boardPage(), 'server on', srv.on);
    await open1(srv.posts);
    console.log('PROBE A after the save: server on', srv.on, 'BOARD:', boardPage(), 'reads', srv.reads);
  });

  it('PROBE the board had no answer yet when settings opened: its late answer lands under the settings page', async () => {
    srv.on = true; srv.holdGet = true; await open();
    await toSettings(); // sliders are there from the first moment
    await phone(1, 'onDisappear');
    srv.holdGet = false; await open1(srv.gets); await open1(srv.gets); // the board's own read, then the settings page's
    console.log('PROBE B UNDER SETTINGS, before the stop:', names(boardPage()));
    await flip(false);
    await phone(1, 'onAppear');
    console.log('PROBE B UNCOVERED BY THE FINGER, server on', srv.on, names(boardPage()), boardPage());
    srv.holdGet = true; await back();
    console.log('PROBE B BACK, no answer yet:', names(boardPage()));
    expect(names(boardPage())).toEqual([]);
  });
});

describe('shared on the settings page', () => {
  it('PROBE shared there with a chosen name, back: what stands until the answer, and a tap on it', async () => {
    await open(); await toSettings(); await phone(1, 'onDisappear');
    await act(async () => { fireEvent.changeText(screen.getByTestId('leaderboard-settings-name-input'), 'JB'); }); await settle();
    await flip(true);
    expect(srv).toMatchObject({ on: true, name: 'JB' });
    srv.holdGet = true; await back();
    console.log('PROBE C BACK, no answer yet:', boardPage());
    srv.holdGet = false;
    await act(async () => { fireEvent.press(screen.getByTestId('leaderboard-opt-in-button')); }); await settle();
    console.log('PROBE C AFTER A TAP: name at the server', srv.name, 'saves', JSON.stringify(srv.saves), names(boardPage()));
  });
  it('stopped and shared again there: the place and the two beside it', async () => {
    srv.on = true; await open(); await act(async () => { fireEvent.press(screen.getByTestId('leaderboard-full-link')); }); await settle();
    await toSettings(); await phone(1, 'onDisappear'); await flip(false); await flip(true); await back();
    expect(names(boardPage())).toHaveLength(3);
    expect(boardPage()).toContain('Beside you');
  });
});

describe('a share whose answer is lost', () => {
  const press = async () => { await act(async () => { fireEvent.press(screen.getByTestId('leaderboard-opt-in-button')); }); await settle(); };
  const FAILED = 'Could not save your preference. Try again.';
  it('the server took it: the place, one save, one look', async () => {
    await open(); const r = srv.reads; srv.losePost = true; await press();
    expect(boardPage()).toContain('of 8 sharing'); expect(boardPage()).not.toContain(FAILED);
    expect(srv.saves).toHaveLength(1); expect(srv.reads - r).toBe(1);
  });
  it('the look fails: the words stay; a second tap that works takes them away', async () => {
    await open(); srv.losePost = true; srv.failGet = 1; await press();
    expect(boardPage()).toContain(FAILED);
    await press(); expect(boardPage()).toContain('of 8 sharing'); expect(boardPage()).not.toContain(FAILED);
  });
  it('a second tap while the look still runs: the late look does not undo the newer answer', async () => {
    await open(); jest.mocked(api.post).mockRejectedValueOnce(new Error('offline'));
    srv.holdGet = true; await press(); // refused by the network, the look is on its way and says private
    srv.holdGet = false; await press();
    expect(boardPage()).toContain('of 8 sharing');
    await open1(srv.gets);
    expect(boardPage()).toContain('of 8 sharing');
  });
  it('failed, then settings and back unchanged: the words are gone, the button works', async () => {
    await open(); jest.mocked(api.post).mockRejectedValueOnce(new Error('offline')); await press();
    expect(boardPage()).toContain(FAILED);
    await toSettings(); await phone(1, 'onDisappear'); await back();
    expect(boardPage()).not.toContain(FAILED);
    await press(); expect(boardPage()).toContain('of 8 sharing');
  });
  it('the words of a lost share do not come back after stopping in settings', async () => {
    await open(); srv.losePost = true; await press();
    await toSettings(); await phone(1, 'onDisappear'); await flip(false); await back();
    expect(boardPage()).not.toContain(FAILED); expect(boardPage()).toContain("7 of Sam's clients share a score.");
  });
});

describe('the ask', () => {
  it('every read of both pages asks with the view and the page fills the sentence from the count', async () => {
    srv.counts = true; await open();
    expect(boardPage()).toContain("7 of Sam's clients share a score.");
    expect(names(boardPage())).toEqual(['Jordan B.']);
    await toSettings(); await flip(true); await back();
    expect(boardPage()).toContain('of 8 sharing');
    expect(srv.heads.length).toBeGreaterThan(3);
    for (const h of srv.heads) expect(h).toEqual({ 'x-client-challenge-view': '2' });
  });
});
