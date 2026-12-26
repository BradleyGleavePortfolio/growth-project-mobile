/**
 * TOUR-STORIES-M (sheet 49, panels 1 to 4): the three pages at the first opening, as a client meets them: the real host around
 * the tabs, the pages, the store with its copy on the phone, the strip behind the clock, the join sheet and the question for
 * notifications. Only the account's answers and the page behind are ours. With the real tabs: navigation/__tests__/tourTips.nav.test.tsx.
 */
import React from 'react';
import { AccessibilityInfo, Animated, Dimensions, Keyboard, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react-native';
import { SafeAreaInsetsContext, SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

let mockRomanChat = true;
jest.mock('../../../config/featureFlags', () => {
  const flags = { ...jest.requireActual('../../../config/featureFlags').featureFlags, clientTutorial: true };
  Object.defineProperty(flags, 'romanChat', { get: () => mockRomanChat });
  return { featureFlags: flags };
});
const mockInsets = { top: 47, bottom: 34, left: 0, right: 0 };
jest.mock('react-native-safe-area-context', () => ({ ...jest.requireActual('react-native-safe-area-context'), useSafeAreaInsets: () => mockInsets }));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name }: { size: number; name: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size }} /> };
});
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn() }) }));
type Person = { id: string; name?: string; firstName?: string; email?: string; coach_id?: string };
const JORDAN: Person = { id: 'u1', firstName: 'Jordan', coach_id: 'c1' };
let mockUser: Person | null = JORDAN;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
let mockCoach: string | null = 'Sam';
jest.mock('../../../hooks/useCommunity', () => ({ useMyCoachName: (id?: string | null) => ({ name: id ? mockCoach : null, settled: true }) }));
jest.mock('../../../hooks/useMacros', () => ({ useCurrentMacrosForSelf: () => ({ data: undefined }) }));
let mockOffline = false;
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => null, isEffectivelyOnline: () => !mockOffline }));
jest.mock('expo-notifications', () => ({ getPermissionsAsync: async () => ({ status: 'undetermined', canAskAgain: true }) }));
jest.mock('../../../services/pushNotifications', () => ({ registerForPushNotifications: jest.fn() }));
jest.mock('../../../screens/join/JoinPackageScreen', () => ({ onClose }: { onClose: () => void }) => {
  const { Pressable, Text: Words } = jest.requireActual('react-native');
  return <Pressable onPress={onClose}><Words>The join sheet</Words></Pressable>;
});
type Tour = { skipped: boolean; seen: string[] };
let mockOlder = false;
const mockAccount = { tours: {} as Record<string, Tour>, up: true, held: null as Promise<void> | null };
jest.mock('../../../services/api', () => {
  const answer = (change?: Partial<Tour> & { restart?: boolean }) => {
    if (!mockAccount.up) throw new Error('Network Error');
    const was = (!change?.restart && mockAccount.tours[mockUser!.id]) || { skipped: false, seen: [] };
    mockAccount.tours[mockUser!.id] = { skipped: was.skipped || !!change?.skipped, seen: [...new Set([...was.seen, ...(change?.seen ?? [])])] };
    return { data: mockOlder ? {} : { tour: mockAccount.tours[mockUser!.id] } };
  };
  return {
    __esModule: true, usersApi: {},
    default: { get: async () => { await mockAccount.held; return answer(); }, patch: async (_path: string, { tour }: { tour: Tour }) => answer(tour) },
  };
});

import TourHost, { STORY_WAIT_MS } from '../TourHost';
import TourStory, { STORY_FADE_MS } from '../TourStory';
import { StatusBarBand, useStatusBarBandWhile } from '../../StatusBarBand';
import OfflineBanner from '../../OfflineBanner';
import JoinPackageHost from '../../join/JoinPackageHost';
import PushPermissionCard from '../../home/PushPermissionCard';
import { showJoin, type JoinOutcome } from '../../../lib/joinPackage';
import { lightTokens } from '../../../theme/tokens';
import { ScreenArea } from '../../../ui/layout/ScreenArea';
import { hydrateTour, markSeen, restartTour, storyDueAtStart, tourCopyKey, useTourStore } from '../../../tour/tourStore';
import { storyPages } from '../../../tour/tourTips';

const wait = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); await new Promise((r) => setTimeout(r, 0)); });
/** A press on what is drawn, once the page has stood there for a moment: the second of two quick taps does not count. */
const tap = async (words: string) => { await wait(450); await fireEvent.press(screen.getByText(words)); await wait(); };
const HIDDEN = { includeHiddenElements: true };
const page = () => {
  const story = screen.queryByTestId('tour-story');
  return story && [within(story).getByRole('header').props.children, within(story).getByTestId('tour-story-body').props.children, within(story).getByTestId('tour-story-count').props.accessibilityLabel];
};
const DEEP = '#123456';
function Behind({ deep }: { deep: boolean }) { useStatusBarBandWhile(DEEP, deep); return <Text>Home</Text>; }
const App = ({ deep = false }) => <><TourHost><Behind deep={deep} /><PushPermissionCard /><JoinPackageHost /></TourHost><StatusBarBand /></>;
const open = async (who: Person | null = mockUser) => { mockUser = who; await render(<App />); await wait(20); };
/** The app is closed: memory is gone, the phone's storage stays. */
const close = async () => { await cleanup(); useTourStore.setState(useTourStore.getInitialState(), true); };
const again = async (who?: Person) => { await close(); await open(who); };
const seen = (id = 'u1') => mockAccount.tours[id]?.seen ?? [];

const HELLO = 'I am the assistant in this app. Ask me about your plan, your food or your week.';
const ONE = ['Welcome, Jordan. I am Roman.', HELLO, 'Page 1 of 3'];
const TWO = ['Sam and Roman', 'Sam leads your plan, and I help you follow it. When you write to Sam in Messages, Sam reads it, not me.', 'Page 2 of 3'];
const THREE = ['One thing at a time', 'The first time you open a page, a short tip says what it is for. That is the whole tour.', 'Page 3 of 3'];

beforeEach(async () => {
  await close();
  await AsyncStorage.clear();
  mockRomanChat = true;
  mockOffline = false;
  mockUser = JORDAN;
  mockCoach = 'Sam';
  Object.assign(mockAccount, { tours: {}, up: true, held: null });
});
afterEach(async () => { await cleanup(); jest.restoreAllMocks(); });


beforeEach(() => { mockOlder = false; });
const asked = () => !!screen.queryByTestId('push-permission-card', HIDDEN);
const read = async () => { for (const w of ['Next', 'Next', 'Start']) await tap(w); await wait(20); };

describe('LO', () => {
  it('A1 joined by a code before the tabs were there: the sheet first, page 1 lands under it, then the pages, then the question', async () => {
    let answer = () => {};
    mockAccount.held = new Promise<void>((r) => { answer = r; });
    await act(async () => { showJoin({} as JoinOutcome); });
    await open();
    const sheet = () => !!screen.queryByText('The join sheet', HIDDEN);
    expect([sheet(), page(), asked()]).toEqual([true, null, false]);
    await act(async () => answer());
    await wait(20);
    expect([sheet(), !!screen.queryByTestId('tour-story', HIDDEN), asked()]).toEqual([true, true, false]);
    await fireEvent.press(screen.getByText('The join sheet', HIDDEN));
    await wait();
    expect([sheet(), page(), asked()]).toEqual([false, ONE, false]);
    await read();
    expect([page(), asked(), seen()]).toEqual([null, true, ['story']]);
  });

  it('A2 the name of the coach lands on page 2, and a coach comes while page 1 stands: the same page, new words, never back to page 1', async () => {
    mockCoach = null;
    await open();
    await tap('Next');
    expect(page()![0]).toBe('Your coach and Roman');
    mockCoach = 'Sam';
    await screen.rerender(<App />);
    expect(page()).toEqual(TWO);
    await again({ id: 'u2', firstName: 'Jordan' });
    expect(page()![1]).toContain('so I open once you join a coach');
    mockUser = { id: 'u2', firstName: 'Jordan', coach_id: 'c1' };
    await screen.rerender(<App />);
    await wait(20);
    expect(page()).toEqual(ONE);
  });

  it('A3 the start sheet: waits on a new phone, after a close on page 2 and after a late answer; free after Start and after Skip', async () => {
    const waits: boolean[] = [await storyDueAtStart('u1')];
    await open();
    await tap('Next');
    waits.push(await storyDueAtStart('u1'));
    await again();
    await read();
    waits.push(await storyDueAtStart('u1'));
    await again({ id: 'u2', firstName: 'Noor' });
    await tap('Skip');
    await tap('Skip tips');
    waits.push(await storyDueAtStart('u2'), await storyDueAtStart('u1'));
    expect(waits).toEqual([true, true, false, false, false]);
  });

  it('A4 an answer after 4 seconds: no page and no question for the whole of that opening, also when the app comes back to the front', async () => {
    let answer = () => {};
    mockAccount.held = new Promise<void>((r) => { answer = r; });
    await open();
    const then = Date.now();
    const now = jest.spyOn(Date, 'now').mockReturnValue(then + 4000);
    await act(async () => answer());
    await wait(20);
    const met = [[page(), asked()]];
    now.mockReturnValue(then + 3600_000);
    await act(async () => { await hydrateTour('u1', true); });
    await wait(20);
    met.push([page(), asked()]);
    now.mockRestore();
    mockAccount.held = null;
    await again();
    met.push([page()![0], asked()]);
    await read();
    met.push([page(), asked()]);
    expect(met).toEqual([[null, false], [null, false], [ONE[0], false], [null, true]]);
  });

  it('A5 the sheet of Skip stands, and another phone has skipped or read them meanwhile: both go', async () => {
    await open();
    await tap('Skip');
    mockAccount.tours.u1 = { skipped: true, seen: [] };
    await act(async () => { await hydrateTour('u1', true); });
    await wait(20);
    expect([page(), screen.queryByText('Skip the tips?', HIDDEN)]).toEqual([null, null]);
  });

  it('A6 a server that knows no tour, and one that never takes "story": Start is still for good on this phone', async () => {
    mockOlder = true;
    await open();
    expect(page()).toEqual(ONE);
    await read();
    expect(page()).toBeNull();
    await again();
    expect(page()).toBeNull();
    mockOlder = false;
    await close();
    await AsyncStorage.clear();
    mockAccount.tours = {};
    await open();
    mockAccount.up = false;
    await read();
    expect([page(), JSON.parse((await AsyncStorage.getItem(tourCopyKey('u1')))!)]).toEqual([null, { skipped: false, seen: ['story'], unsent: { restart: false, skipped: false, seen: ['story'] } }]);
    await again();
    expect([page(), asked()]).toEqual([null, true]);
    mockAccount.up = true;
    await again();
    expect([page(), seen()]).toEqual([null, ['story']]);
  });

  it('A7 "Show the tips again" without a connection, closed on page 2, opened again without one: page 1; Start; never again; the account learns it', async () => {
    mockAccount.tours.u1 = { skipped: true, seen: ['story', 'food'] };
    await open();
    mockAccount.up = false;
    await act(async () => { restartTour(); });
    await tap('Next');
    await again();
    expect(page()).toEqual(ONE);
    await read();
    await again();
    expect(page()).toBeNull();
    mockAccount.up = true;
    await again();
    expect([page(), mockAccount.tours.u1]).toEqual([null, { skipped: false, seen: ['story'] }]);
  });

  it('A8 the picture: face 72, dots 7, the current one leaf, forest ground, Skip underlined', async () => {
    await open();
    await tap('Next');
    const flat = (n: { props: { style?: unknown } }) => StyleSheet.flatten(n.props.style as never) as Record<string, unknown>;
    const dots = screen.getByTestId('tour-story-dots', HIDDEN).children as unknown as { props: { style: unknown } }[];
    expect(dots.map((d) => flat(d).backgroundColor)).toEqual([lightTokens.textOnMastheadMuted, lightTokens.data.leaf, lightTokens.textOnMastheadMuted]);
    expect(flat(screen.getByTestId('tour-story') as never).backgroundColor).toBe(lightTokens.surface.forestBand);
    expect(flat(screen.getByText('Skip') as never).textDecorationLine).toBe('underline');
  });
});
