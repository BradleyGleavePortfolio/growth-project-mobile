/**
 * TOUR-STORIES-M (sheet 49, panels 1 to 4): the three pages at the first opening, as a client meets them: the real host around
 * the tabs, the pages, the store with its copy on the phone, the strip behind the clock, the join sheet and the question for
 * notifications. Only the account's answers and the page behind are ours. With the real tabs: navigation/__tests__/tourTips.nav.test.tsx.
 */
import React from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react-native';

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
const mockAccount = { tours: {} as Record<string, Tour>, up: true, held: null as Promise<void> | null, asked: [] as unknown[] };
jest.mock('../../../services/api', () => {
  const answer = (change?: Partial<Tour> & { restart?: boolean }) => {
    if (!mockAccount.up) throw new Error('Network Error');
    const was = (!change?.restart && mockAccount.tours[mockUser!.id]) || { skipped: false, seen: [] };
    mockAccount.tours[mockUser!.id] = { skipped: was.skipped || !!change?.skipped, seen: [...new Set([...was.seen, ...(change?.seen ?? [])])] };
    mockAccount.asked.push(change ?? 'read');
    return { data: { tour: mockAccount.tours[mockUser!.id] } };
  };
  return {
    __esModule: true, usersApi: {},
    default: { get: async () => { await mockAccount.held; return answer(); }, patch: async (_path: string, { tour }: { tour: Tour }) => answer(tour) },
  };
});

import TourHost from '../TourHost';
import { StatusBarBand, useStatusBarBandWhile } from '../../StatusBarBand';
import JoinPackageHost from '../../join/JoinPackageHost';
import PushPermissionCard from '../../home/PushPermissionCard';
import { restartTour, useTourStore } from '../../../tour/tourStore';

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

const ears = new Set<(s: string) => void>();
const front = async () => { await act(async () => { ears.forEach((hear) => { hear('background'); hear('active'); }); }); await wait(20); };
const asked = () => !!screen.queryByTestId('push-permission-card', HIDDEN);
const signOutStore = () => act(async () => { useTourStore.setState(useTourStore.getInitialState(), true); });
beforeEach(async () => {
  ears.clear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_t: string, hear: (s: string) => void) => { ears.add(hear); return { remove: () => ears.delete(hear) }; }) as never);
  await close();
  await AsyncStorage.clear();
  mockRomanChat = true;
  mockOffline = false;
  mockUser = JORDAN;
  mockCoach = 'Sam';
  Object.assign(mockAccount, { tours: {}, up: true, held: null, asked: [] });
});
afterEach(async () => { await cleanup(); jest.restoreAllMocks(); });


describe('LS attack: make them come back, come twice, come over something, or never go', () => {
  it.each<[string, Tour]>([['skipped them', { skipped: true, seen: [] }], ['read them to the end', { skipped: false, seen: ['story'] }]])('the other phone %s while this one stands on page 2: they go at the return to the front, and never come again', async (_n, tour) => {
    await open();
    await tap('Next');
    mockAccount.tours.u1 = tour;
    await front();
    expect(page()).toBeNull();
    await front();
    await again();
    expect(page()).toBeNull();
  });

  it('the other phone skipped, and the sheet of Skip stands open here: both go', async () => {
    await open();
    await tap('Skip');
    mockAccount.tours.u1 = { skipped: true, seen: [] };
    await front();
    expect([page(), screen.queryByText('Skip the tips?', HIDDEN)]).toEqual([null, null]);
  });

  it('an answer that comes twice, one that fails, on page 2: page 2 stays', async () => {
    await open();
    await tap('Next');
    await front();
    await front();
    expect(page()).toEqual(TWO);
    mockAccount.up = false;
    await front();
    expect(page()).toEqual(TWO);
  });

  it('sent to the back on page 3 for three hours: page 3, and Start still ends them', async () => {
    await open();
    await tap('Next');
    await tap('Next');
    const later = Date.now() + 3 * 3600_000;
    const now = jest.spyOn(Date, 'now').mockImplementation(() => later);
    await front();
    expect(page()).toEqual(THREE);
    await tap('Start');
    await front();
    now.mockRestore();
    expect([page(), seen()]).toEqual([null, ['story']]);
  });

  it('Start while a question of the return to the front is on its way: its older answer does not bring them back', async () => {
    await open();
    await tap('Next');
    await tap('Next');
    let answer = () => {};
    mockAccount.held = new Promise<void>((r) => { answer = r; });
    await act(async () => { ears.forEach((hear) => hear('active')); });
    await tap('Start');
    expect([page(), seen()]).toEqual([null, []]);
    mockAccount.held = null;
    await act(async () => answer());
    await wait(20);
    expect([page(), seen()]).toEqual([null, ['story']]);
  });

  it('two presses on Start and two on "Skip tips" in one go: told once', async () => {
    await open();
    await tap('Next');
    await tap('Next');
    await wait(450);
    const start = screen.getByText('Start');
    await act(async () => { fireEvent.press(start); fireEvent.press(start); });
    await wait(20);
    expect(mockAccount.asked).toEqual(['read', { seen: ['story'] }]);
    await close();
    Object.assign(mockAccount, { tours: {}, asked: [] });
    await AsyncStorage.clear();
    await open();
    await tap('Skip');
    const skip = screen.getByText('Skip tips');
    await act(async () => { fireEvent.press(skip); fireEvent.press(skip); });
    await wait(20);
    expect([mockAccount.asked, page()]).toEqual([['read', { skipped: true }], null]);
  });

  it('"seen" can be saved nowhere: Home stands there for this visit; once more at the next opening, and then never', async () => {
    await open();
    await tap('Next');
    await tap('Next');
    mockAccount.up = false;
    const set = jest.spyOn(AsyncStorage, 'setItem').mockRejectedValue(new Error('full'));
    await tap('Start');
    await front();
    expect(page()).toBeNull();
    set.mockRestore();
    mockAccount.up = true;
    await again();
    expect(page()).toEqual(ONE);
    await tap('Next'); await tap('Next'); await tap('Start');
    await again();
    expect([page(), seen()]).toEqual([null, ['story']]);
  });

  it('"seen" kept on the phone alone: never again, and told at the next opening', async () => {
    await open();
    await tap('Next'); await tap('Next');
    mockAccount.up = false;
    await tap('Start');
    await again();
    expect(page()).toBeNull();
    mockAccount.up = true;
    await again();
    expect([page(), seen()]).toEqual([null, ['story']]);
  });

  it('a sign-out on page 1: they go at once, a new name or the front brings nothing back; the same person signs in again: page 1', async () => {
    await open();
    await signOutStore();
    expect(page()).toBeNull();
    mockUser = { ...JORDAN, firstName: 'Jo', coach_id: undefined };
    await screen.rerender(<App />);
    await front();
    expect([page(), useTourStore.getState().userId, asked()]).toEqual([null, null, true]);
    await close();
    await open(JORDAN);
    expect(page()).toEqual(ONE);
  });

  it('a second account at once, under the same host: its own pages from page 1, not the place of the first', async () => {
    await open();
    await tap('Next');
    await signOutStore();
    mockUser = { id: 'u2', firstName: 'Noor', coach_id: 'c1' };
    await screen.rerender(<App />);
    await wait(20);
    expect(page()?.[0]).toBe('Welcome, Noor. I am Roman.');
    expect(mockAccount.tours.u1.seen).toEqual([]);
  });

  it('"Show the tips again" twice in one go, over a question on its way: page 1 once, and Start ends it', async () => {
    mockAccount.tours.u1 = { skipped: false, seen: ['story', 'train'] };
    await open();
    let answer = () => {};
    mockAccount.held = new Promise<void>((r) => { answer = r; });
    await act(async () => { ears.forEach((hear) => hear('active')); });
    await act(async () => { restartTour(); restartTour(); });
    expect(page()).toEqual(ONE);
    mockAccount.held = null;
    await act(async () => answer());
    await wait(20);
    expect([page(), mockAccount.tours.u1]).toEqual([ONE, { skipped: false, seen: [] }]);
    await tap('Next'); await tap('Next'); await tap('Start');
    await front();
    await again();
    expect([page(), seen()]).toEqual([null, ['story']]);
  });

  it('a coach joins while page 2 stands there: the words follow, the page stays', async () => {
    mockCoach = 'Sam';
    await open({ ...JORDAN, coach_id: undefined });
    await tap('Next');
    expect(page()?.[0]).toBe('Start on your own');
    mockUser = JORDAN;
    await screen.rerender(<App />);
    await wait(20);
    expect(page()).toEqual(TWO);
  });
});

describe('LS more', () => {
  it('"Show the tips again" ten minutes after the opening, with a connection: the pages stay when the account has confirmed it', async () => {
    mockAccount.tours.u1 = { skipped: true, seen: ['story'] };
    await open();
    const later = Date.now() + 600_000;
    const now = jest.spyOn(Date, 'now').mockImplementation(() => later);
    await act(async () => { restartTour(); });
    await wait(50);
    now.mockRestore();
    expect([page(), useTourStore.getState().unsent.restart]).toEqual([ONE, false]);
  });
});

describe('LS finding: an opening whose answer was late or never came', () => {
  it('F1: the answer came after 5 seconds; the app comes back to the front three hours later: the pages or the question for notifications', async () => {
    let answer = () => {};
    mockAccount.held = new Promise<void>((r) => { answer = r; });
    await open();
    const then = Date.now();
    const now = jest.spyOn(Date, 'now').mockReturnValue(then + 5000);
    mockAccount.held = null;
    await act(async () => answer());
    await wait(20);
    expect([page(), asked()]).toEqual([null, false]);
    now.mockReturnValue(then + 3 * 3600_000);
    await front();
    await front();
    now.mockRestore();
    expect(!!page() || asked()).toBe(true);
  });

  it('F2: no answer at three openings of a new phone (no connection, or the payment lock): the question for notifications', async () => {
    mockAccount.up = false;
    for (let i = 0; i < 3; i++) { await again(); await front(); }
    expect(asked()).toBe(true);
  });
});
