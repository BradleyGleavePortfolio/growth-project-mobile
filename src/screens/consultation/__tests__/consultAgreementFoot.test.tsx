/**
 * FIX-1148-2: the agreement can always be ticked and left. The lines over Continue (the coach sharing sentence, "Tick the
 * first box") grow with the text; past 35 percent of the phone they scroll in themselves. Laid out by the phone's own
 * layout engine (testSupport/phoneScreen.ts), with and without the app's offline band over the page (RootNavigator).
 */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, fireEvent, render } from '@testing-library/react-native';
import OfflineBanner from '../../../components/OfflineBanner';
import QuestionScreen from '../QuestionScreen';
import { screenById } from '../../../lib/consultation/definitions';
import { NOW } from '../../../lib/consultation/__fixtures__/consultFixtures';
import { resetStores } from '../../../lib/consultation/__fixtures__/flowHarness';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

let mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => false }));
jest.mock('expo-localization', () => ({ getLocales: () => [{ regionCode: 'US' }] }));
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, consultTilesV2: true } };
});
jest.setTimeout(120000); // the engine is built once, by the first case

type R = Awaited<ReturnType<typeof render>>;
type State = 'not ticked' | 'ticked' | 'refused';
const noop = () => undefined;
const SHORT = 'Sam Rivera';
const LONG = 'Alexandria Montgomery-Fitzgerald';
/** Width, height, and what the phone keeps at the top and at the bottom. */
const PHONES = { '320 by 568': [320, 568, 20, 0], '360 by 640': [360, 640, 24, 48], '375 by 667': [375, 667, 20, 0], '390 by 844': [390, 844, 47, 34] } as const;
type Phone = keyof typeof PHONES;

/** The agreement as RootNavigator shows it: the offline band, when there is no signal, and under it the screen area. */
const open = async (phone: Phone, fontScale: number, coachName: string | null, state: State = 'not ticked', band = false): Promise<R> => {
  const [width, height, top, bottom] = PHONES[phone];
  mockWindow = { width, height, scale: 3, fontScale };
  const edges = { top, bottom, left: 0, right: 0 };
  const r = await render(
    <View style={{ flex: 1 }}>
      {band ? <SafeAreaInsetsContext.Provider value={edges}><OfflineBanner /></SafeAreaInsetsContext.Provider> : null}
      <View style={{ flex: 1 }}>
        <SafeAreaInsetsContext.Provider value={band ? { ...edges, top: 0 } : edges}>
          <QuestionScreen screen={screenById('P0')!} answers={{}} progress={null} ctx={{ firstName: 'Maya', coachName, now: NOW }} now={NOW}
            consent={{ error: state === 'refused' ? 'version_mismatch' : null, coachSharing: coachName ? { version: 'coach_sharing_join_v2', coachName } : null }}
            onAnswer={noop} onNext={noop} onBack={noop} onFinishLater={null} />
        </SafeAreaInsetsContext.Provider>
      </View>
    </View>,
  );
  await act(async () => undefined);
  if (state === 'ticked') await fireEvent.press(r.getByTestId('consent-checkbox'));
  return r;
};
const lay = (r: R): Placed[] => onPhone([r.toJSON() as unknown as Part], { ...mockWindow });
const at = (all: Placed[], testID: string) => all.find((p) => p.part.props.testID === testID);
const laid = async (...what: Parameters<typeof open>): Promise<Placed[]> => {
  const r = await open(...what);
  const all = lay(r);
  await r.unmount();
  return all;
};

beforeEach(async () => { await resetStores(); });

describe.each([['with a signal', false], ['under the offline band', true]] as const)('%s', (_name, band) => {
  const sizes = (Object.keys(PHONES) as Phone[]).flatMap((phone) => [1, 1.3, 2, 3.1].map((text) => [phone, text] as const));
  it.each(sizes)('%s, text times %d: Continue ends on the screen and the box can be brought into sight, in every state', async (phone, text) => {
    const wrong: string[] = [];
    const bottom = PHONES[phone][1] - PHONES[phone][3];
    for (const coach of [null, SHORT, LONG]) for (const state of ['not ticked', 'ticked', 'refused'] as State[]) {
      const all = await laid(phone, text, coach, state, band);
      const go = at(all, 'consult-continue')!;
      const page = at(all, 'consult-scroll')!;
      const lines = at(all, 'consult-foot-lines');
      const say = (what: string) => wrong.push(`${coach ?? 'no coach'}, ${state}: ${what}`);
      if (go.y + go.height > bottom) say(`Continue ends at ${Math.round(go.y + go.height)} of ${bottom}`);
      // Twice the height of the box itself (22): it stands in the part that scrolls, so it can be brought into that room.
      if (page.height < 44) say(`the page has ${Math.round(page.height)}`);
      if (coach && text >= 2 && !lines) say('the lines over Continue stand in no part of their own');
      if (lines && lines.height > 0.35 * PHONES[phone][1] + 0.5) say(`the lines take ${Math.round(lines.height)}`);
    }
    expect(wrong).toEqual([]);
  });
});

describe('where the lines fit, they stand as on the approved head (60e550fb)', () => {
  // Measured there: the height of the page over the foot, the top of the sentence, of the hint and of Continue.
  it.each([
    ['320 by 568', 1, SHORT, 204, 296, 448, 490],
    ['320 by 568', 1, LONG, 204, 296, 448, 490],
    ['360 by 640', 1, SHORT, 262, 358, 488, 530],
    ['360 by 640', 1, LONG, 240, 336, 488, 530],
    ['360 by 640', 1.15, SHORT, 217, 313, 485, 530],
    ['360 by 640', 1.15, LONG, 217, 313, 485, 530],
    ['360 by 640', 1.3, SHORT, 194, 290, 481, 530],
    ['375 by 667', 1, SHORT, 325, 417, 547, 589],
    ['375 by 667', 1, LONG, 303, 395, 547, 589],
    ['375 by 667', 1.3, SHORT, 257, 349, 540, 589],
    ['390 by 844', 1, SHORT, 457, 576, 706, 748],
    ['390 by 844', 1, LONG, 435, 554, 706, 748],
    ['390 by 844', 1.3, SHORT, 389, 508, 699, 748],
    ['390 by 844', 1.3, LONG, 360, 479, 699, 748],
  ] as [Phone, number, string, number, number, number, number][])('%s, text times %d, %s', async (phone, text, coach, ...places) => {
    const all = await laid(phone, text, coach);
    const [page, sentence, hint, go] = ['consult-scroll', 'consent-coach-sharing', 'consent-tick-hint', 'consult-continue'].map((id) => at(all, id)!);
    expect([page.height, sentence.y, hint.y, go.y].map(Math.round)).toEqual(places);
  });
});

it.each(Object.keys(PHONES) as Phone[])('%s: with nothing to say over it, ticked and no coach, Continue has no empty part over it', async (phone) => {
  const all = await laid(phone, 1, null, 'ticked');
  expect(at(all, 'consult-foot-lines')).toBeUndefined();
  // The foot is Continue with 12 over it, as on the approved head.
  expect(at(all, 'consult-continue')!.y - at(all, 'consult-footer')!.y).toBe(12);
});

describe('a sign that more follows', () => {
  /** What the phone tells the part after it is laid out. */
  const told = async (r: R) => {
    const all = lay(r);
    const part = at(all, 'consult-foot-lines')!;
    const inside = all[all.indexOf(part) + 1];
    await fireEvent(r.getByTestId('consult-foot-lines'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: part.width, height: part.height } } });
    await fireEvent(r.getByTestId('consult-foot-lines'), 'contentSizeChange', inside.width, inside.height);
    return { room: part.height, all: inside.height, places: all.map((p) => [p.x, p.y, p.width, p.height]) };
  };
  const scrollTo = (r: R, y: number) => fireEvent.scroll(r.getByTestId('consult-foot-lines'), { nativeEvent: { contentOffset: { x: 0, y } } });
  const more = (r: R) => r.queryByTestId('consult-foot-more', { includeHiddenElements: true });

  it('the last line fades out until the end is in sight, and the fade moves nothing', async () => {
    const r = await open('360 by 640', 2, SHORT);
    const size = await told(r);
    expect(size.all).toBeGreaterThan(size.room + 100);
    expect(more(r)).toBeTruthy();
    const drawn = lay(r).filter((p) => !/^RNSVG/.test(p.part.type) && p.part.props.testID !== 'consult-foot-more');
    expect(drawn.map((p) => [p.x, p.y, p.width, p.height])).toEqual(size.places);
    await scrollTo(r, (size.all - size.room) / 2);
    expect(more(r)).toBeTruthy();
    await scrollTo(r, size.all - size.room);
    expect(more(r)).toBeNull();
    await scrollTo(r, 0);
    expect(more(r)).toBeTruthy();
  });

  it('the fade meets words wherever the part ends, also between the sentence and the hint', async () => {
    const wrong: string[] = [];
    let shown = 0;
    for (const phone of Object.keys(PHONES) as Phone[]) for (const text of [1.15, 1.3, 1.5, 2, 3.1]) for (const coach of [SHORT, LONG]) {
      const r = await open(phone, text, coach);
      await told(r);
      const all = lay(r);
      const part = at(all, 'consult-foot-lines')!;
      const end = part.y + part.height;
      const fade = at(all, 'consult-foot-more');
      await r.unmount();
      if (!fade) continue;
      shown += 1;
      // The last line of words that begins over the end of the part, 22 high at normal text.
      const line = 22 * text;
      const tops = ['consent-coach-sharing', 'consent-tick-hint'].map((id) => at(all, id)!)
        .flatMap((words) => Array.from({ length: Math.round(words.height / line) }, (_, i) => words.y + i * line));
      const last = Math.max(...tops.filter((top) => top < end - 1));
      const where = `${phone}, times ${text}, ${coach}`;
      if (fade.y > last + 1) wrong.push(`${where}: the fade begins ${Math.round(fade.y - last)} under the top of the last line`);
      if (Math.abs(fade.y + fade.height - end) > 0.5) wrong.push(`${where}: the fade does not end with the part`);
    }
    expect(wrong).toEqual([]);
    expect(shown).toBeGreaterThan(20);
  });

  it('the scroll bar shows itself when more follows, and stays on Android', async () => {
    const flash = jest.spyOn(ScrollView.prototype as unknown as { flashScrollIndicators: () => void }, 'flashScrollIndicators').mockClear();
    const small = await open('360 by 640', 1, SHORT);
    await told(small);
    expect(flash).not.toHaveBeenCalled();
    await small.unmount();
    const r = await open('360 by 640', 2, SHORT);
    await told(r);
    expect(flash).toHaveBeenCalledTimes(1);
    expect(r.getByTestId('consult-foot-lines').props.persistentScrollbar).toBe(true);
    flash.mockRestore();
  });

  it.each(['360 by 640', '375 by 667'] as Phone[])('%s: no fade where all of it fits, at normal text and times 1.3', async (phone) => {
    for (const text of [1, 1.3]) {
      const r = await open(phone, text, SHORT);
      const size = await told(r);
      expect(size.all).toBeCloseTo(size.room, 0);
      expect(more(r)).toBeNull();
      await r.unmount();
    }
  });

  it('a screen reader meets a part that scrolls with both lines in it, whole, and never the fade', async () => {
    const r = await open('360 by 640', 2, SHORT);
    await told(r);
    const part = r.getByTestId('consult-foot-lines');
    expect(part.type).toMatch(/ScrollView/);
    expect(part.props.showsVerticalScrollIndicator).not.toBe(false);
    for (const id of ['consent-coach-sharing', 'consent-tick-hint']) {
      const line = r.getByTestId(id); // a hidden one is not found
      expect(line.props.numberOfLines).toBeUndefined();
      const over = [];
      for (let n = line.parent; n; n = n.parent) { over.push(n.props.testID); expect(n.props.accessible).not.toBe(true); }
      expect(over).toEqual(expect.arrayContaining(['consult-foot-lines', 'consult-footer']));
    }
    expect(r.queryByTestId('consult-foot-more')).toBeNull();
    // A finger that comes down on the fade moves the lines under it.
    expect(more(r)!.props.pointerEvents).toBe('none');
  });
});
