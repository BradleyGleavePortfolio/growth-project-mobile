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
const mockAccount = { tours: {} as Record<string, Tour>, up: true, held: null as Promise<void> | null };
jest.mock('../../../services/api', () => {
  const answer = (change?: Partial<Tour> & { restart?: boolean }) => {
    if (!mockAccount.up) throw new Error('Network Error');
    const was = (!change?.restart && mockAccount.tours[mockUser!.id]) || { skipped: false, seen: [] };
    mockAccount.tours[mockUser!.id] = { skipped: was.skipped || !!change?.skipped, seen: [...new Set([...was.seen, ...(change?.seen ?? [])])] };
    return { data: { tour: mockAccount.tours[mockUser!.id] } };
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
import { restartTour, useTourStore } from '../../../tour/tourStore';
import { storyPages } from '../../../tour/tourTips';
import { initialTutorialState } from '../../../tutorial/tutorialMachine';
import { saveTutorial, tutorialStorageKey } from '../../../tutorial/tutorialStorage';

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

describe('the three pages', () => {
  it('first opening: Next, Next, Start, and Home stands there; never again after that', async () => {
    await open();
    expect(page()).toEqual(ONE);
    await tap('Next');
    expect(page()).toEqual(TWO);
    await tap('Next');
    expect([page(), screen.queryByText('Next')]).toEqual([THREE, null]);
    expect(seen()).toEqual([]);
    await tap('Start');
    expect([page(), !!screen.getByText('Home'), seen()]).toEqual([null, true, ['story']]);
    await again();
    expect(page()).toBeNull();
  });

  it('closed on page 2: page 1 at the next opening', async () => {
    await open();
    await tap('Next');
    await again();
    expect(page()).toEqual(ONE);
  });

  it('two quick taps on Next go one page on, and the finger that was on its way to Home turns none', async () => {
    await open();
    await fireEvent.press(screen.getByText('Next'));
    expect(page()).toEqual(ONE);
    await tap('Next');
    await fireEvent.press(screen.getByText('Next'));
    expect(page()).toEqual(TWO);
    await tap('Next');
    await fireEvent.press(screen.getByText('Start'));
    expect(page()).toEqual(THREE);
  });

  it.each([0, 1, 2])('Skip after %s taps on Next: "Keep going" goes back to that page, "Skip tips" is for good', async (taps) => {
    await open();
    for (let i = 0; i < taps; i++) await tap('Next');
    const stood = page();
    await tap('Skip');
    expect(screen.getByText('They will not come back on their own. You can see them again in Settings.')).toBeTruthy();
    await tap('Keep going');
    expect([page(), screen.queryByText('Skip the tips?')]).toEqual([stood, null]);
    await tap('Skip');
    await tap('Skip tips');
    expect([page(), mockAccount.tours.u1]).toEqual([null, { skipped: true, seen: [] }]);
    await again();
    expect(page()).toBeNull();
  });

  it('nothing else can be pressed: no Back, and the dots are not buttons', async () => {
    await open();
    await tap('Next');
    expect(within(screen.getByTestId('tour-story')).getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Next', 'Skip']);
  });
});

describe('who reads', () => {
  const ALONE = [
    ['Welcome, Jordan. I am Roman.', "I am the assistant in this app. I work from a coach's guidance, so I open once you join a coach.", 'Page 1 of 3'],
    ['Start on your own', 'Food, workouts and check-ins are open today. A coach can join you at any time.', 'Page 2 of 3'],
    THREE,
  ];
  const NAMELESS = ['Your coach and Roman', 'Your coach leads your plan, and I help you follow it. When you write to your coach in Messages, your coach reads it, not me.', 'Page 2 of 3'];
  it.each<[string, Person, string | null, boolean, unknown[][]]>([
    ['no coach', { ...JORDAN, coach_id: undefined }, null, true, ALONE],
    ['no name', { id: 'u1', name: 'jordan@example.com', email: 'jordan@example.com', coach_id: 'c1' }, 'Sam', true, [['Welcome. I am Roman.', HELLO, 'Page 1 of 3'], TWO, THREE]],
    ['a coach without a name', JORDAN, null, true, [ONE, NAMELESS, THREE]],
    ["Roman's chat is off", JORDAN, 'Sam', false, [[ONE[0], 'I show you around.', ONE[2]], TWO, THREE]],
    ["Roman's chat is off, no coach", { ...JORDAN, coach_id: undefined }, null, false, [[ONE[0], 'I show you around.', ONE[2]], ...ALONE.slice(1)]],
  ])('%s', async (_name, who, coach, chat, pages) => {
    mockCoach = coach;
    mockRomanChat = chat;
    await open(who);
    const met = [page()];
    for (let i = 0; i < 2; i++) { await tap('Next'); met.push(page()); }
    expect(met).toEqual(pages);
  });

  it('two people on one phone: each has the pages once, and the first name is never in the second title', async () => {
    await open();
    await tap('Skip');
    await tap('Skip tips');
    await again({ id: 'u2', firstName: 'Noor', coach_id: 'c1' });
    expect(page()![0]).toBe('Welcome, Noor. I am Roman.');
    await again(JORDAN);
    expect(page()).toBeNull();
  });
});

describe('when they come', () => {
  it.each<[string, Tour]>([['seen', { skipped: false, seen: ['story'] }], ['skipped', { skipped: true, seen: [] }]])('the account says %s: not at all', async (_name, tour) => {
    mockAccount.tours.u1 = tour;
    await open();
    expect(page()).toBeNull();
  });

  it('no answer: nothing is drawn, on a new phone and on one that knows they are due, for they may be skipped on another', async () => {
    mockAccount.up = false;
    await open();
    expect(page()).toBeNull();
    mockAccount.up = true;
    await again();
    expect(page()).toEqual(ONE);
    mockAccount.up = false;
    await again();
    expect(page()).toBeNull();
  });

  it('an answer 5 seconds after the opening waits for the next one, and one within 3 does not', async () => {
    expect(STORY_WAIT_MS).toBe(3000);
    for (const [late, comes] of [[5000, false], [2900, true]] as const) {
      let answer = () => {};
      mockAccount.held = new Promise<void>((r) => { answer = r; });
      const now = jest.spyOn(Date, 'now');
      await again();
      expect(page()).toBeNull();
      const then = Date.now();
      now.mockReturnValue(then + late);
      await act(async () => answer());
      await wait(20);
      now.mockRestore();
      expect([late, !!page()]).toEqual([late, comes]);
      mockAccount.held = null;
    }
    await again();
    expect(page()).toEqual(ONE);
  });

  it('"Show the tips again", long after the opening and without a connection: the pages first, from page 1', async () => {
    mockAccount.tours.u1 = { skipped: true, seen: ['story', 'food'] };
    await open();
    const later = Date.now() + 60_000;
    jest.spyOn(Date, 'now').mockImplementation(() => later);
    mockAccount.up = false;
    await act(async () => { restartTour(); });
    expect(page()).toEqual(ONE);
  });

  it('the same with a connection: page 1 stays when the account has confirmed', async () => {
    mockAccount.tours.u1 = { skipped: true, seen: ['story', 'food'] };
    await open();
    const later = Date.now() + 60_000;
    jest.spyOn(Date, 'now').mockImplementation(() => later);
    await act(async () => { restartTour(); });
    await wait(20);
    expect([useTourStore.getState().unsent.restart, mockAccount.tours.u1, page()]).toEqual([false, { skipped: false, seen: [] }, ONE]);
  });

  it('a tour of version 0.5 read to its end: no page shows while the phone still looks up how it ended, and none after', async () => {
    await saveTutorial('u1', { state: { ...initialTutorialState(), status: 'completed', stepIndex: 1 }, payload: null });
    let look = () => {};
    const held = new Promise<void>((r) => { look = r; });
    const read = AsyncStorage.getItem.bind(AsyncStorage);
    jest.spyOn(AsyncStorage, 'getItem').mockImplementation(async (key: string) => { if (key === tutorialStorageKey('u1')) await held; return read(key); });
    await open();
    expect([useTourStore.getState().answered, page()]).toEqual([true, null]);
    await act(async () => look());
    await wait(20);
    expect([seen(), page()]).toEqual([['story'], null]);
  });

  it('what the store holds of another person brings nothing up', async () => {
    mockAccount.tours.u1 = { skipped: false, seen: ['story'] };
    await open();
    await act(async () => { useTourStore.setState({ userId: 'u2', seen: [] }); });
    expect(page()).toBeNull();
  });

  it('due again in the middle of a day, because another phone brought them back: not before the next opening', async () => {
    mockAccount.tours.u1 = { skipped: false, seen: ['story'] };
    await open();
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);
    await act(async () => { useTourStore.setState({ seen: [] }); });
    expect(page()).toBeNull();
  });

  it('the join sheet opens over page 1, and page 1 is there when it closes', async () => {
    await open();
    await act(async () => { showJoin({} as JoinOutcome); });
    await fireEvent.press(screen.getByText('The join sheet', HIDDEN));
    expect([screen.queryByText('The join sheet', HIDDEN), page()]).toEqual([null, ONE]);
  });

  it('the question for notifications waits for them, never comes and goes, and is there after Start', async () => {
    let answer = () => {};
    mockAccount.held = new Promise<void>((r) => { answer = r; });
    await open();
    const asked = () => !!screen.queryByTestId('push-permission-card', HIDDEN);
    expect(asked()).toBe(false); // it is not known yet whether they are due
    await act(async () => answer());
    await tap('Next');
    await tap('Next');
    expect(asked()).toBe(false);
    await tap('Start');
    await wait(20);
    expect(asked()).toBe(true);
  });
});

describe('what stands around them', () => {
  it('the strip behind the clock is theirs, also after a page behind them came to the front; then it is that page\'s', async () => {
    const strip = () => StyleSheet.flatten(screen.getByTestId('status-bar-band', HIDDEN).props.style).backgroundColor;
    await open();
    expect(strip()).toBe(lightTokens.surface.forestBand);
    await screen.rerender(<App deep />);
    expect(strip()).toBe(lightTokens.surface.forestBand);
    await tap('Skip');
    await tap('Skip tips');
    expect(strip()).toBe(DEEP);
  });

  it('a screen reader finds the page alone, its title has the focus on each, and the picture and the dots are silent', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
    focus.mockClear();
    const keyboard = jest.spyOn(Keyboard, 'dismiss');
    await open();
    expect(keyboard).toHaveBeenCalledTimes(1); // of a chat behind them
    expect(screen.getByTestId('tour-story').props.accessibilityViewIsModal).toBe(true);
    const tabs = () => screen.getByText('Home', HIDDEN).parent!.props;
    expect([tabs().accessibilityElementsHidden, tabs().importantForAccessibility]).toEqual([true, 'no-hide-descendants']);
    expect([!!screen.queryByTestId('tour-story-dots'), !!screen.queryByTestId('tour-story-face')]).toEqual([false, false]);
    await tap('Next');
    await tap('Next');
    expect(focus.mock.calls.map(([title, event]) => [(title as unknown as { props: { children: string } }).props.children, event]))
      .toEqual([ONE, TWO, THREE].map(([title]) => [title, 'focus']));
    await tap('Start');
    expect([tabs().accessibilityElementsHidden, tabs().importantForAccessibility]).toEqual([false, 'auto']);
  });

  it('each page fades in from nothing over 200 ms, and stands there at once with Reduce Motion', async () => {
    const timing = jest.spyOn(Animated, 'timing');
    const pages = storyPages({ coached: true, coachFirst: 'Sam', firstName: 'Jordan' });
    const story = <TourStory pages={pages} onDone={jest.fn()} onSkip={jest.fn()} />;
    const drawn = () => { const { opacity } = StyleSheet.flatten(screen.getByTestId('tour-story-page').props.style); return typeof opacity === 'number' ? opacity : opacity.__getValue(); };
    await render(story);
    await tap('Next');
    expect(timing.mock.calls.map(([, how]) => how.duration)).toEqual([STORY_FADE_MS, STORY_FADE_MS]);
    expect(STORY_FADE_MS).toBe(200);
    await cleanup();
    timing.mockReturnValue({ start: () => undefined, stop: () => undefined, reset: () => undefined }); // a fade that takes its time
    await render(story);
    expect(drawn()).toBe(0);
    await cleanup();
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await render(story);
    await tap('Next');
    await screen.rerender(story); // the value is drawn with the next frame here
    expect(drawn()).toBe(1);
  });
});

describe('on a phone', () => {
  it('the band "You are offline" stays in sight above them: built as in RootNavigator, they start where it ends', async () => {
    mockOffline = true;
    const glass = { width: 390, height: 844, fontScale: 1 };
    Dimensions.set({ window: { ...glass, scale: 2 }, screen: { ...glass, scale: 2 } });
    const metrics = { insets: mockInsets, frame: { x: 0, y: 0, width: 390, height: 844 } };
    const view = await render(<SafeAreaProvider initialMetrics={metrics}><OfflineBanner /><ScreenArea><TourHost><Text>Home</Text></TourHost></ScreenArea></SafeAreaProvider>);
    await wait(20);
    const laid = onPhone(view.container.children as unknown as Part[], glass);
    const band = laid.find((p) => p.part.props.accessibilityRole === 'alert') as Placed;
    const story = laid.find((p) => p.part.props.testID === 'tour-story') as Placed;
    expect([band.y, band.height > mockInsets.top, story.y, story.y + story.height]).toEqual([0, true, band.height, 844]);
  });

  const LONG = 'Maximiliana-Josephin'; // 20 letters
  const READERS = [{ coached: true, coachFirst: LONG, firstName: LONG }, { coached: false, coachFirst: 'your coach', firstName: LONG }];
  const PHONES = [
    { width: 320, height: 568, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
    { width: 375, height: 667, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
    { width: 390, height: 844, insets: { top: 47, bottom: 34, left: 0, right: 0 } },
  ];
  it.each(PHONES)('$width by $height: words scroll, and dots, button and Skip stay whole at the foot, at three text sizes', async ({ insets, ...glass }) => {
    const wrong: string[] = [];
    for (const fontScale of [1, 1.3, 2]) for (const [who, reader] of READERS.entries()) for (const at of [0, 1, 2]) {
      const window = { ...glass, scale: 2, fontScale };
      Dimensions.set({ window, screen: window });
      const pages = storyPages(reader);
      const view = await render(
        <SafeAreaInsetsContext.Provider value={insets}>
          <View style={{ flex: 1 }}><TourStory pages={pages} onDone={jest.fn()} onSkip={jest.fn()} /></View>
        </SafeAreaInsetsContext.Provider>,
      );
      for (let i = 0; i < at; i++) await tap('Next');
      const laid = onPhone(view.container.children as unknown as Part[], { ...glass, fontScale });
      const by = (id: string) => laid.find((p) => p.part.props.testID === id) as Placed;
      const foot = (p: Placed) => p.y + p.height;
      const [ground, area, face, title, body, dots, go, skip] = ['', '-words', '-face', '-title', '-body', '-dots', '-next', '-skip'].map((part) => by(`tour-story${part}`));
      const edge = ground.x === 0 && ground.y === 0 && ground.width === glass.width && ground.height === glass.height;
      const order = area.y >= insets.top && foot(area) <= dots.y && foot(dots) < go.y && foot(go) <= skip.y && foot(skip) <= glass.height - insets.bottom - 8;
      const whole = face.width === 72 && face.height === 72 && go.height >= 44 && skip.height >= 44 && dots.height === 7 && dots.width === 33 && go.x >= 24 && go.x + go.width <= glass.width - 24;
      const words = [title, body].every((p) => p.x >= 24 && p.x + p.width <= glass.width - 24) && body.width <= 330 && title.y + title.height <= body.y && title.part.props.numberOfLines === undefined && body.part.props.numberOfLines === undefined;
      const reach = foot(by('tour-story-page')) + 1 >= foot(body) && by('tour-story-page').y >= area.y; // nothing above the start of the scroll or under its end (each place is rounded)
      if (!(edge && order && whole && words && reach)) wrong.push(`${fontScale} reader ${who} page ${at + 1}: ${JSON.stringify({ edge, order, whole, words, reach, area: [area.y, foot(area)], face: [face.width, face.height], dots: dots.y, go: [go.y, go.height], skip: [skip.y, skip.height], body: [body.x, body.width] })}`);
      await view.unmount();
    }
    expect(wrong).toEqual([]);
  });
});
