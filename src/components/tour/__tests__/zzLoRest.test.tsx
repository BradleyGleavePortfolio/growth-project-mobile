/**
 * TOUR-STORIES-M, LS round 1, B1: the second of two quick taps on Start belongs to nobody. The pages are gone with the first
 * one, so what lies under that finger then is Home, and on a phone of 375 by 667 its button "+ 8 oz".
 * The same for quick taps through the pages, and for "Skip tips". The real host, pages and store, laid out as on the phone. What takes the tap is the last part drawn at that place.
 */
import React from 'react';
import { Dimensions, Pressable, View } from 'react-native';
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


const layer = () => screen.queryByTestId('tour-rest', HIDDEN);
const touch = async () => { await fireEvent(layer()!, 'touchStart'); };
const atHome = async () => { const s = await stand(PHONES[0]); await tap('Next'); await tap('Next'); await tap('Start'); return s; };
const busy = (ms: number) => { const until = performance.now() + ms; while (performance.now() < until) { /* the phone is busy */ } };

describe('LO 2', () => {
  it('a finger that comes down and rests, and never lifts: Home is free 0.4 seconds after it came', async () => {
    const { under, finger } = await atHome();
    await wait(200);
    await touch();
    await wait(300);
    expect(under(...finger)).toBe('tour-rest');
    await wait(180);
    expect([layer(), under(...finger)]).toEqual([null, 'on-home']);
  });

  it('two fingers, the second one while the first rests: free 0.4 seconds after the second', async () => {
    const { under, finger } = await atHome();
    await touch();
    await wait(250);
    await touch();
    await wait(480);
    expect([layer(), under(...finger)]).toEqual([null, 'on-home']);
  });

  it('a tap each 0.3 seconds: held as long as it goes on, free after the first pause of 0.4 seconds', async () => {
    const { under, finger } = await atHome();
    let held = 0;
    for (let i = 0; i < 10; i++) { await wait(290); if (layer()) { held += 1; await touch(); } }
    await wait(480);
    expect([held, layer(), under(...finger)]).toEqual([10, null, 'on-home']);
  });

  it('a tap each half second: only the first can be lost', async () => {
    const { under, finger } = await atHome();
    await wait(100);
    await touch();
    await wait(500);
    expect(under(...finger)).toBe('on-home');
  });

  it('a slow phone: busy for a second right after Start, and again after a touch: free with the next free moment', async () => {
    const { under, finger } = await atHome();
    busy(1000);
    await wait(30);
    expect([layer(), under(...finger)]).toEqual([null, 'on-home']);
    await act(async () => { restartTour(); });
    await tap('Next');
    await tap('Next');
    await tap('Start');
    await touch();
    busy(1000);
    await wait(30);
    expect([layer(), under(...finger)]).toEqual([null, 'on-home']);
  });

  it('the pages come back while it lies there: they are on top, and it is gone after them too', async () => {
    const { under, finger } = await atHome();
    await act(async () => { restartTour(); });
    expect([layer(), under(...finger)]).toEqual([null, 'tour-story-next']);
    await tap('Skip');
    await tap('Skip tips');
    expect(!!layer()).toBe(true);
    await wait(480);
    expect([layer(), under(...finger)]).toEqual([null, 'on-home']);
  });

  it('a client who has read the pages never meets it, not for one frame', async () => {
    mockTour.seen = ['story'];
    const window = { width: 375, height: 667, scale: 2, fontScale: 1 };
    Dimensions.set({ window, screen: window });
    await render(<View style={{ flex: 1 }}><TourHost><View testID="on-home" style={{ flex: 1 }} /></TourHost></View>);
    const met: boolean[] = [];
    for (let i = 0; i < 12; i++) { met.push(!!layer()); await wait(40); }
    expect(met.includes(true)).toBe(false);
  });
});
