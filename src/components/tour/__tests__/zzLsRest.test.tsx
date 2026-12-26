/**
 * TOUR-STORIES-M, LS round 1, B1: the second of two quick taps on Start belongs to nobody. The pages are gone with the first
 * one, so what lies under that finger then is Home, and on a phone of 375 by 667 its button "+ 8 oz".
 * The same for quick taps through the pages, and for "Skip tips". The real host, pages and store, laid out as on the phone. What takes the tap is the last part drawn at that place.
 */
import React from 'react';
import { AccessibilityInfo, AppState, Dimensions, Pressable, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';

jest.mock('../../../config/featureFlags', () => ({
  featureFlags: { ...jest.requireActual('../../../config/featureFlags').featureFlags, clientTutorial: true, romanChat: true },
}));
jest.mock('@expo/vector-icons', () => {
  const { View: Box } = jest.requireActual('react-native');
  return { Ionicons: ({ size, name }: { size: number; name: string }) => <Box testID={`icon-${name}`} style={{ width: size, height: size }} /> };
});
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn() }) }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
const mockUser = { id: 'u1', firstName: 'Jordan', coach_id: 'c1' };
jest.mock('../../../hooks/useCommunity', () => ({ useMyCoachName: () => ({ name: 'Sam', settled: true }) }));
jest.mock('../../../hooks/useMacros', () => ({ useCurrentMacrosForSelf: () => ({ data: undefined }) }));
const mockTour = { skipped: false, seen: [] as string[] };
jest.mock('../../../services/api', () => {
  return {
    __esModule: true,
    default: {
      get: async () => ({ data: { tour: { ...mockTour } } }),
      patch: async (_path: string, { tour }: { tour: { skipped?: boolean; seen?: string[] } }) => { Object.assign(mockTour, { skipped: mockTour.skipped || !!tour.skipped, seen: [...mockTour.seen, ...(tour.seen ?? [])] }); return { data: { tour: { ...mockTour } } }; },
    },
  };
});

import TourHost from '../TourHost';
import { restartTour, useTourStore } from '../../../tour/tourStore';

const PHONES = [
  { width: 375, height: 667, insets: { top: 20, bottom: 0, left: 0, right: 0 } },
  { width: 390, height: 844, insets: { top: 47, bottom: 34, left: 0, right: 0 } },
];
const HIDDEN = { includeHiddenElements: true };
const wait = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

beforeEach(async () => {
  await AsyncStorage.clear();
  Object.assign(mockTour, { skipped: false, seen: [] });
  useTourStore.setState(useTourStore.getInitialState(), true);
});
afterEach(cleanup);

/** The parts a finger goes through: pointerEvents none with all in it, and box-none alone. */
function untouched(part: Part | string, none = false, found = new Set<Part>()): Set<Part> {
  if (typeof part === 'string') return found;
  const how = part.props.pointerEvents;
  if (none || how === 'none' || how === 'box-none') found.add(part);
  (part.children ?? []).forEach((child) => untouched(child, none || how === 'none', found));
  return found;
}

/** Home behind the pages, laid out as on the phone. `under`: what a finger at this place would press. */
async function stand(glass: (typeof PHONES)[number]) {
  const window = { width: glass.width, height: glass.height, scale: 2, fontScale: 1 };
  Dimensions.set({ window, screen: window });
  const view = await render(
    <SafeAreaInsetsContext.Provider value={glass.insets}>
      <View style={{ flex: 1 }}>
        <TourHost><Pressable testID="on-home" accessibilityLabel="Add 8 oz" onPress={() => undefined} style={{ flex: 1 }} /></TourHost>
      </View>
    </SafeAreaInsetsContext.Provider>,
  );
  await wait(20);
  const laid = () => onPhone(view.container.children as unknown as Part[], { width: glass.width, height: glass.height, fontScale: 1 });
  const under = (x: number, y: number) => {
    const through = new Set((view.container.children as unknown as Part[]).flatMap((part) => [...untouched(part)]));
    return laid().filter((p) => !through.has(p.part) && x >= p.x && x < p.x + p.width && y >= p.y && y < p.y + p.height).at(-1)?.part.props.testID;
  };
  const button = laid().find((p) => p.part.props.testID === 'tour-story-next')!; // at the same place on each page
  return { under, finger: [button.x + button.width * 0.75, button.y + button.height / 2] as const };
}
const tap = async (words: string) => { await wait(450); await fireEvent.press(screen.getByText(words)); };


const rest = () => screen.queryByTestId('tour-rest', HIDDEN);
const start = async () => { await tap('Next'); await tap('Next'); await wait(450); await fireEvent.press(screen.getByText('Start')); expect(screen.queryByTestId('tour-story')).toBeNull(); };
const touch = async () => { await fireEvent(rest()!, 'touchStart'); };

describe('LS r2', () => {
  afterEach(() => jest.restoreAllMocks());
  it('S0 the usual opening, pages seen long ago: no layer at any moment, Home answers all along', async () => {
    Object.assign(mockTour, { seen: ['story'] });
    const window = { width: 390, height: 844, scale: 2, fontScale: 1 };
    Dimensions.set({ window, screen: window });
    const met: boolean[] = [];
    await render(<SafeAreaInsetsContext.Provider value={PHONES[1].insets}><View style={{ flex: 1 }}><TourHost><Pressable testID="on-home" onPress={() => undefined} /></TourHost></View></SafeAreaInsetsContext.Provider>);
    for (let i = 0; i < 12; i++) { met.push(!!rest()); await wait(50); }
    expect(met.some(Boolean)).toBe(false);
  });
  it('S1 a finger that rests on the layer: Home answers after 0.4 s all the same', async () => {
    const { under, finger } = await stand(PHONES[0]);
    await start();
    await wait(200);
    await touch(); // and no touchEnd
    await wait(300);
    expect(under(...finger)).not.toBe('on-home');
    await wait(250);
    expect([under(...finger), rest()]).toEqual(['on-home', null]);
  });
  it('S2 two fingers at once, moving and lifting: the same', async () => {
    const { under, finger } = await stand(PHONES[0]);
    await start();
    await touch(); await touch();
    for (let i = 0; i < 4; i++) { await wait(100); if (rest()) await fireEvent(rest()!, 'touchMove'); }
    if (rest()) await fireEvent(rest()!, 'touchEnd');
    await wait(200);
    expect(under(...finger)).toBe('on-home');
  });
  it('S3 a tap each 0.3 s for 3 s keeps it, and 0.5 s of rest gives Home back; a tap each 0.5 s: the second one is for Home', async () => {
    const { under, finger } = await stand(PHONES[0]);
    await start();
    for (let i = 0; i < 10; i++) { await wait(300); expect(under(...finger)).not.toBe('on-home'); await touch(); }
    await wait(500);
    expect(under(...finger)).toBe('on-home');
    await cleanup();
    Object.assign(mockTour, { skipped: false, seen: [] });
    useTourStore.setState(useTourStore.getInitialState(), true);
    const again = await stand(PHONES[0]);
    await start();
    await wait(200); await touch(); await wait(500);
    expect(again.under(...again.finger)).toBe('on-home');
  });
  it('S4 the app goes to the back while it lies there and comes back', async () => {
    const heard: ((state: string) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, f: (state: string) => void) => { heard.push(f); return { remove: () => undefined }; }) as never);
    const { under, finger } = await stand(PHONES[0]);
    await start();
    await act(async () => heard.forEach((f) => f('background')));
    await wait(100);
    await act(async () => heard.forEach((f) => f('active')));
    await wait(600);
    expect([heard.length > 0, under(...finger), rest()]).toEqual([true, 'on-home', null]);
  });
  it('S5 reduced motion', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const { under, finger } = await stand(PHONES[1]);
    await start();
    expect(under(...finger)).not.toBe('on-home');
    await wait(600);
    expect(under(...finger)).toBe('on-home');
  });
  it('S6 a slow phone: nothing runs for 1.5 s after Start, taps wait in the line; Home answers then', async () => {
    const { under, finger } = await stand(PHONES[0]);
    await start();
    const until = Date.now() + 1500; while (Date.now() < until) { /* busy */ }
    await wait(60);
    expect([under(...finger), rest()]).toEqual(['on-home', null]);
  });
  it('S7 "Show the tips again" while it lies there: the pages are on top and take the finger; the layer comes once more after them', async () => {
    const { under, finger } = await stand(PHONES[0]);
    await start();
    await wait(100);
    await act(async () => { restartTour(); });
    expect([!!screen.queryByTestId('tour-story'), rest()]).toEqual([true, null]);
    await wait(700);
    expect([!!screen.queryByTestId('tour-story'), rest(), under(...finger)]).toEqual([true, null, expect.stringMatching(/^tour-story/)]);
    await start();
    expect(rest()).not.toBeNull();
    await wait(600);
    expect(under(...finger)).toBe('on-home');
  });
  it('S8 the store is emptied (sign-out) while the pages or the layer stand: neither stays', async () => {
    const { under, finger } = await stand(PHONES[0]);
    await act(async () => { useTourStore.setState(useTourStore.getInitialState(), true); });
    await wait(600);
    expect([screen.queryByTestId('tour-story'), rest(), under(...finger)]).toEqual([null, null, 'on-home']);
  });
  it('S9 a screen reader or a switch: Home is not hidden while the layer lies there, the layer is no element and no modal', async () => {
    await stand(PHONES[0]);
    await start();
    const layer = rest()!;
    expect(screen.queryByTestId('tour-rest')).toBeNull();
    expect([layer.props.accessible, layer.props.accessibilityViewIsModal, layer.props.accessibilityLabel, layer.props.accessibilityRole, layer.props.focusable]).toEqual([undefined, undefined, undefined, undefined, undefined]);
    expect([layer.props.accessibilityElementsHidden, layer.props.importantForAccessibility, layer.props.collapsable]).toEqual([true, 'no-hide-descendants', false]);
    expect(screen.getByLabelText('Add 8 oz')).toBeTruthy(); // hidden parts are left out here
  });
});
