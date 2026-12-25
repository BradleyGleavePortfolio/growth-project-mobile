/**
 * TOUR-CARDS-C-M (sheet 49, panels 5 to 12): Roman's card by itself: its words, its two ways out, when it comes and when it
 * waits, and its size on a phone. The real store, card, sheet and theme; the page around it is ours. The six pages with the
 * real tabs are in navigation/__tests__/tourTips.nav.test.tsx.
 */
import React from 'react';
import { AccessibilityInfo, Animated, Dimensions, StyleSheet, View, type ScrollView } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react-native';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

let mockRomanChat = true;
jest.mock('../../../config/featureFlags', () => {
  const flags = { ...jest.requireActual('../../../config/featureFlags').featureFlags, clientTutorial: true };
  Object.defineProperty(flags, 'romanChat', { get: () => mockRomanChat });
  return { featureFlags: flags };
});
/** The page is in front, or not; `mockBlur` is what the navigator says when it is left. */
let mockInFront = true;
const mockBlur = new Set<() => void>();
const mockNavigation = { addListener: (_event: string, heard: () => void) => { mockBlur.add(heard); return () => mockBlur.delete(heard); } };
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => mockInFront, useNavigation: () => mockNavigation }));
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 20, bottom: 34, left: 0, right: 0 }),
}));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name }: { size: number; name: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size }} /> };
});
const mockHaptic = jest.fn();
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => mockHaptic }) }));
const mockSent: unknown[] = [];
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: async () => ({ data: { tour: { skipped: false, seen: ['story'] } } }), // the three pages are over
    patch: async (_path: string, { tour }: { tour: { seen?: string[]; skipped?: true } }) => {
      mockSent.push(tour);
      return { data: { tour: { skipped: tour.skipped === true, seen: ['story', ...(tour.seen ?? [])] } } };
    },
  },
}));

import TourTip, { TIP_FADE_MS, TipReaderContext } from '../TourTip';
import { TIP_IDS, tourTips, type TipId, type TipReader } from '../../../tour/tourTips';
import { hydrateTour, useTourStore } from '../../../tour/tourStore';
import { YOUR_COACH } from '../../../utils/userName';

const SAM: TipReader = { coached: true, coachFirst: 'Sam' };
const ALONE: TipReader = { coached: false, coachFirst: YOUR_COACH };
const flush = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); });
/** What the page around the card scrolls in, and what it was told. */
const scrollTo = jest.fn();
const area = { current: { scrollTo } as unknown as ScrollView };
const TOP = [{ y: 0, animated: false }];
const page = (who: TipReader | null | undefined, id: TipId = 'train', key = 'a') => (
  <TipReaderContext.Provider value={who}><TourTip key={key} id={id} page={area} /></TipReaderContext.Provider>
);
/** Compare it as `!!tip()`: a case that fails on the part itself prints the whole tree and the worker runs out of memory. */
const tip = (id: TipId = 'train') => screen.queryByTestId(`tour-tip-${id}`);
const leave = async (again: React.ReactElement) => {
  mockInFront = false;
  await screen.rerender(again);
  await act(async () => { [...mockBlur].forEach((heard) => heard()); });
};
const back = async (again: React.ReactElement) => { mockInFront = true; await screen.rerender(again); };

beforeEach(async () => {
  await AsyncStorage.clear();
  mockRomanChat = true;
  mockInFront = true;
  mockBlur.clear();
  mockSent.length = 0;
  mockHaptic.mockClear();
  scrollTo.mockClear();
  useTourStore.setState(useTourStore.getInitialState(), true);
  await hydrateTour('u1');
  useTourStore.setState({ fresh: false }); // as TourHost does once it has looked for a tour of version 0.5
});
afterEach(async () => { await cleanup(); jest.restoreAllMocks(); });

describe('the words', () => {
  it('each id is one the account keeps: 2 to 32 letters, digits or underscores, first a small letter, and fewer than 60', () => {
    for (const id of [...TIP_IDS, 'story']) expect(id).toMatch(/^[a-z][A-Za-z0-9_]{1,31}$/);
    expect(new Set(TIP_IDS).size).toBe(TIP_IDS.length);
    expect(TIP_IDS.length).toBeLessThan(60);
  });

  it.each<[TipId, string, string, string | null]>([
    ['train', "This is Train. Sam's workouts appear here, one day at a time. Quick workout works any time.",
      "This is Train. Your coach's workouts appear here, one day at a time. Quick workout works any time.",
      'This is Train. Quick workout works any time. Your own routines live here too.'],
    ['food', 'This is Food. Meals Sam plans for you appear here, ready to log. You can also search for any food.',
      'This is Food. Meals your coach plans for you appear here, ready to log. You can also search for any food.',
      'This is Food. Search for a food, or enter it by hand.'],
    ['calendar', 'This is Calendar. Your sessions with Sam and your workouts live here.',
      'This is Calendar. Your sessions with your coach and your workouts live here.',
      'This is Calendar. Your workouts and check-ins live here, day by day.'],
    ['you', 'This is You. Your coach, your plan and Settings live here.', 'This is You. Your coach, your plan and Settings live here.',
      'This is You. Join a coach from here when you are ready.'],
    ['community', "This is Community. Sam's spaces live here. Read first, and post when you like.",
      "This is Community. Your coach's spaces live here. Read first, and post when you like.", 'This is Community. Spaces you join live here.'],
    ['home', "Ask me about your plan any time. I answer from Sam's guidance.", "Ask me about your plan any time. I answer from your coach's guidance.", null],
  ])('%s: with a coach, with a coach nobody knows the name of, without one', (id, sam, nameless, alone) => {
    expect([tourTips[id](SAM), tourTips[id]({ coached: true, coachFirst: YOUR_COACH }), tourTips[id](ALONE)]).toEqual([sam, nameless, alone]);
  });

  it('Home says nothing while the chat with Roman is off', () => {
    mockRomanChat = false;
    expect(tourTips.home(SAM)).toBeNull();
  });
});

describe('the card', () => {
  it('reads as it stands: From Roman, the sentence, Got it, Skip tips; no haptic of its own', async () => {
    await render(page(SAM));
    const card = tip()!;
    expect(within(card).getByRole('header', { name: 'From Roman' })).toBeTruthy();
    const order: string[] = [];
    const walk = (part: Part | string) => {
      if (typeof part === 'string' || part.props.accessibilityElementsHidden) return;
      if (part.type === 'Text' || part.props.accessibilityRole === 'button') order.push(String(part.props.accessibilityLabel ?? part.children));
      if (part.props.accessibilityRole !== 'button') (part.children ?? []).forEach(walk);
    };
    walk(card as unknown as Part);
    expect(order).toEqual(['From Roman', tourTips.train(SAM), 'Got it', 'Skip tips']);
    await fireEvent.press(within(card).getByText('Got it'));
    expect(!!tip()).toBe(false);
    expect(mockHaptic).not.toHaveBeenCalled();
  });

  it('is seen the moment it is shown, and says so once', async () => {
    await render(page(SAM));
    await flush();
    expect(useTourStore.getState()).toMatchObject({ open: 'train', seen: ['story', 'train'] });
    expect(mockSent).toEqual([{ seen: ['train'] }]);
  });

  it('Skip tips asks first: Keep going goes back, Skip tips ends them all', async () => {
    await render(page(SAM));
    await fireEvent.press(within(tip()!).getByText('Skip tips'));
    expect(screen.getByText('Skip the tips?')).toBeTruthy();
    await fireEvent.press(screen.getByText('Keep going'));
    expect(screen.queryByText('Skip the tips?')).toBeNull();
    expect(useTourStore.getState()).toMatchObject({ open: 'train', skipped: false });
    await fireEvent.press(within(tip()!).getByText('Skip tips'));
    await fireEvent.press(within(screen.getByText('Skip the tips?').parent!).getByText('Skip tips'));
    await flush();
    expect(!!tip()).toBe(false);
    expect(useTourStore.getState()).toMatchObject({ open: null, skipped: true });
  });

  it('fades in over 180 ms, and stands there at once with Reduce Motion', async () => {
    const timing = jest.spyOn(Animated, 'timing');
    await render(page(SAM));
    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing.mock.calls[0][1]).toMatchObject({ toValue: 1, duration: TIP_FADE_MS });
    expect(TIP_FADE_MS).toBe(180);
    await cleanup();
    useTourStore.setState({ seen: ['story'], visit: null, open: null, line: null });
    timing.mockReturnValue({ start: () => undefined, stop: () => undefined, reset: () => undefined }); // a fade that takes its time
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await render(page(SAM));
    await flush();
    await screen.rerender(page(SAM)); // the value is drawn with the next frame here
    const opacity = StyleSheet.flatten(tip()!.props.style).opacity;
    expect(typeof opacity === 'number' ? opacity : opacity.__getValue()).toBe(1);
  });
});

describe('when it comes', () => {
  /** What stood in the page at the moment its first content did, before anything else was drawn. */
  const frames: { tip: boolean; told: unknown[] }[] = [];
  function Content({ who }: { who: TipReader }) {
    React.useLayoutEffect(() => { frames.push({ tip: !!screen.queryByTestId('tour-tip-train'), told: [...scrollTo.mock.calls] }); });
    return <>{page(who)}<View testID="content" /></>;
  }

  it('with the first frame of the content, not after it', async () => {
    frames.length = 0;
    await render(<View />);
    await screen.rerender(<Content who={SAM} />);
    expect(frames[0].tip).toBe(true);
  });

  it('the page stands at its top in that same frame, without an animation', async () => {
    frames.length = 0;
    await render(<View />);
    await screen.rerender(<Content who={SAM} />);
    expect(frames[0]).toEqual({ tip: true, told: [TOP] });
  });

  it('and moves for nothing else: not when it is drawn again, not for a later name, not at "Got it", not when it is left or opened again', async () => {
    await render(page({ coached: true, coachFirst: YOUR_COACH }));
    await screen.rerender(page(SAM));
    await screen.rerender(page(SAM, 'train', 'drawn again'));
    expect(!!tip()).toBe(true);
    expect(scrollTo.mock.calls).toEqual([TOP]);
    await fireEvent.press(within(tip()!).getByText('Got it'));
    await leave(page(SAM, 'train', 'drawn again'));
    await back(page(SAM, 'train', 'drawn again'));
    expect(!!tip()).toBe(false);
    expect(scrollTo.mock.calls).toEqual([TOP]);
  });

  it('without a host around the tabs there is none, and nothing is counted', async () => {
    await render(page(undefined));
    expect([!!tip(), useTourStore.getState().visit]).toEqual([false, null]);
  });

  it.each<[string, Partial<ReturnType<typeof useTourStore.getState>>]>([
    ['nobody has answered yet', { known: false, answered: false }],
    ['only a copy on this phone says "not skipped"', { answered: false }],
    ['it is not settled how a tour of version 0.5 ended here', { fresh: true }],
    ['skipped', { skipped: true }],
    ['seen', { seen: ['story', 'train'] }],
    ['the three pages are still due', { seen: [] }],
  ])('%s: none, and what is learned during the visit waits for the next one', async (_name, state) => {
    useTourStore.setState(state);
    await render(page(SAM));
    expect(!!tip()).toBe(false);
    await act(async () => { useTourStore.setState({ known: true, answered: true, fresh: false, skipped: false, seen: ['story'] }); });
    expect(!!tip()).toBe(false);
    await screen.rerender(page(SAM, 'train', 'drawn again')); // the page is drawn anew in the same visit
    expect(!!tip()).toBe(false);
    expect(scrollTo).not.toHaveBeenCalled(); // a visit without a tip leaves the page where it is
    await leave(page(SAM, 'train', 'drawn again'));
    await back(page(SAM, 'train', 'drawn again'));
    expect(tip()).toBeTruthy();
    expect(scrollTo.mock.calls).toEqual([TOP]);
  });

  it('the client or the coach\'s name is known only later: the first waits, the second does not change the sentence', async () => {
    await render(page(null));
    await screen.rerender(page(SAM));
    expect(!!tip()).toBe(false);
    await leave(page(SAM));
    await back(page({ coached: true, coachFirst: YOUR_COACH }));
    expect(screen.getByText(/^This is Train\. Your coach's workouts/)).toBeTruthy();
    await screen.rerender(page(SAM));
    expect(screen.getByText(/^This is Train\. Your coach's workouts/)).toBeTruthy();
    await screen.rerender(page(SAM, 'train', 'drawn again'));
    expect(screen.getByText(/^This is Train\. Your coach's workouts/)).toBeTruthy();
  });

  it('the page stood there before the phone knew whose it is: the answer about that person brings nothing up in this visit', async () => {
    await render(page(null));
    await act(async () => { await hydrateTour('u2'); useTourStore.setState({ fresh: false }); });
    await screen.rerender(page(SAM));
    expect(useTourStore.getState()).toMatchObject({ userId: 'u2', answered: true, open: null });
    expect(!!tip()).toBe(false);
    await leave(page(SAM));
    await back(page(SAM));
    expect(tip()).toBeTruthy();
  });

  it('the page is on its skeleton when the client leaves: the tip is over all the same', async () => {
    await render(page(SAM));
    await screen.rerender(<View />); // the card is away, the visit is not
    expect(useTourStore.getState().open).toBe('train');
    mockInFront = false;
    await act(async () => { [...mockBlur].forEach((heard) => heard()); });
    expect(useTourStore.getState().open).toBeNull();
    expect(mockBlur.size).toBe(0);
    await back(page(SAM));
    expect(!!tip()).toBe(false);
  });

  it('a page that is not in front shows none and has none counted', async () => {
    mockInFront = false;
    await render(page(SAM));
    expect([!!tip(), useTourStore.getState().seen]).toEqual([false, ['story']]);
  });

  it('Home\'s comes only after another one, and "story" is none', async () => {
    useTourStore.setState({ seen: ['story'] });
    await render(page(SAM, 'home'));
    expect(!!tip('home')).toBe(false);
    useTourStore.setState({ seen: ['story', 'food'] });
    await leave(page(SAM, 'home'));
    await back(page(SAM, 'home'));
    expect(tip('home')).toBeTruthy();
  });

  it('offline right after "Show the tips again": they are back at once', async () => {
    useTourStore.setState({ answered: false, unsent: { restart: true, skipped: false, seen: [] } });
    await render(page(SAM));
    expect(tip()).toBeTruthy();
  });
});

describe('on a phone', () => {
  const GUTTER: Record<TipId, number> = { train: 24, food: 24, calendar: 24, you: 24, home: 24, community: 16 };
  const say = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(say).join(''));
  const right = (p: Placed) => p.x + p.width;
  const foot = (p: Placed) => p.y + p.height;

  it.each(TIP_IDS)('%s: the sentence is whole, and both buttons are 44 high, whole and apart, on three widths at three text sizes', async (id) => {
    const wrong: string[] = [];
    for (const width of [320, 375, 390]) for (const fontScale of [1, 1.3, 2]) for (const who of [{ coached: true, coachFirst: 'Christopher' }, ALONE]) {
      const size = { width, height: 844, scale: 3, fontScale };
      Dimensions.set({ window: size, screen: size });
      useTourStore.setState({ seen: id === 'home' ? ['story', 'train'] : ['story'], visit: null, open: null, line: null });
      if (tourTips[id](who) === null) continue;
      const view = await render(<View style={{ paddingHorizontal: GUTTER[id] }}>{page(who, id)}</View>);
      const laid = onPhone(view.container.children as unknown as Part[], size);
      const by = (testID: string) => laid.find((p) => p.part.props.testID === testID) as Placed;
      const card = by(`tour-tip-${id}`);
      const [ok, skip] = [by('tour-tip-ok'), by('tour-tip-skip')];
      const texts = laid.filter((p) => p.part.type === 'Text');
      const line = texts.find((p) => say(p.part) === tourTips[id](who)) as Placed;
      const apart = right(skip) <= ok.x || foot(ok) <= skip.y || foot(skip) <= ok.y;
      const inside = skip.x >= card.x + 12 && [line, ok, ...texts].every((p) => p.x >= card.x + 16 && right(p) <= right(card) - 16 + 0.5 && p.y >= card.y + 16 && foot(p) <= foot(card) - 16 + 0.5);
      const whole = line.part.props.numberOfLines === undefined && Math.min(ok.y, skip.y) >= foot(line);
      const touch = ok.height >= 44 && skip.height >= 44 && ok.width >= 44 && skip.width >= 44;
      if (!(apart && inside && whole && touch) || (fontScale === 1 && ok.y !== skip.y)) {
        wrong.push(`${width} at ${fontScale}: card ${card.x} to ${right(card)}, line to ${foot(line)}, Got it ${ok.x},${ok.y} ${ok.width} by ${ok.height}, Skip tips ${skip.x},${skip.y} ${skip.width} by ${skip.height}`);
      }
      await view.unmount();
    }
    expect(wrong).toEqual([]);
  });
});
