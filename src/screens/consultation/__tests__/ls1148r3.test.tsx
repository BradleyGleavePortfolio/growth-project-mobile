/**
 * LS seat, round 3 of growth-project-mobile#1148. The part that holds the lines over Continue on the agreement
 * (FootLines): the fade goes away at the end of the lines, on an Android phone too, and on an iPhone a tap on the clock
 * brings the agreement itself back to its top. Cured by COACH-START-C-M.
 *
 * Android tells a page less than it scrolls. ReactScrollViewHelper.kt (emitScrollEvent) drops a scroll event that comes
 * within `scrollEventThrottle` of the last one, when that is 17 or more, and sends no other one when the lines stand
 * still. The place they stopped at comes with the end of the drag and of the momentum, which are never dropped.
 */
import React from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, fireEvent, render } from '@testing-library/react-native';
import QuestionScreen from '../QuestionScreen';
import { screenById } from '../../../lib/consultation/definitions';
import { NOW } from '../../../lib/consultation/__fixtures__/consultFixtures';
import { resetStores } from '../../../lib/consultation/__fixtures__/flowHarness';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';

const mockWindow = { width: 360, height: 640, scale: 3, fontScale: 2 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('expo-localization', () => ({ getLocales: () => [{ regionCode: 'US' }] }));
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, consultTilesV2: true } };
});
jest.setTimeout(120000);

const noop = () => undefined;
const PART = 'consult-foot-lines';

/** The agreement at 360 by 640 with text at 200 percent and the coach's sentence, laid out and told so. */
const open = async () => {
  const r = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 24, bottom: 48, left: 0, right: 0 }}>
      <QuestionScreen screen={screenById('P0')!} answers={{}} progress={null} ctx={{ firstName: 'Maya', coachName: null, now: NOW }} now={NOW}
        consent={{ error: null, coachSharing: { version: 'coach_sharing_join_v2', coachName: 'Sam Rivera' } }}
        onAnswer={noop} onNext={noop} onBack={noop} onFinishLater={null} />
    </SafeAreaInsetsContext.Provider>,
  );
  await act(async () => undefined);
  const all = onPhone([r.toJSON() as unknown as Part], mockWindow);
  const at = all.findIndex((p) => p.part.props.testID === PART);
  const [part, inside] = [all[at], all[at + 1]];
  await fireEvent(r.getByTestId(PART), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: part.width, height: part.height } } });
  await fireEvent(r.getByTestId(PART), 'contentSizeChange', inside.width, inside.height);
  return { r, end: inside.height - part.height };
};

beforeEach(async () => { await resetStores(); });

// A drag of 10 points a frame on a phone with 60 pictures a second, by how many frames it takes: every second frame is told.
it.each([20, 21])('Android, a drag to the end in %d frames: the last line stands there without a fade over it', async (frames) => {
  const { r, end } = await open();
  expect(r.queryByTestId('consult-foot-more', { includeHiddenElements: true })).toBeTruthy();
  const throttle = Number(r.getByTestId(PART).props.scrollEventThrottle ?? 0);
  const event = (y: number) => ({ nativeEvent: { contentOffset: { x: 0, y } } });
  let last = -Infinity;
  for (let i = 1; i <= frames; i++) {
    const now = i * (1000 / 60);
    if (throttle >= Math.max(17, now - last)) continue; // ReactScrollViewHelper.kt, emitScrollEvent
    await fireEvent(r.getByTestId(PART), 'scroll', event(end - (frames - i) * 10));
    last = now;
  }
  await fireEvent(r.getByTestId(PART), 'scrollEndDrag', event(end));
  await fireEvent(r.getByTestId(PART), 'momentumScrollEnd', event(end));
  expect(r.queryByTestId('consult-foot-more', { includeHiddenElements: true })).toBeNull();
});

// UIScrollView.scrollsToTop: "the scroll-to-top gesture has no effect if there is more than one scroll view on-screen
// that has scrollsToTop set to true", and React Native sets it on every ScrollView that does not say no.
it.each([1, 2])('iPhone, text times %d: a tap on the clock still brings the agreement back to its top', async (text) => {
  mockWindow.fontScale = text;
  const { r } = await open();
  const parts = r.root.queryAll((node) => /ScrollView$/.test(String(node.type)) && !node.props.horizontal);
  expect(parts.map((node) => node.props.testID)).toEqual(expect.arrayContaining(['consult-scroll', PART]));
  expect(parts.filter((node) => node.props.scrollsToTop !== false).map((node) => node.props.testID)).toEqual(['consult-scroll']);
});
