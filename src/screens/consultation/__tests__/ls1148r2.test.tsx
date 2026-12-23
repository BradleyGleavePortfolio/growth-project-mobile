/**
 * LS seat, round 2 of growth-project-mobile#1148: two places a person can meet, laid out by the phone's own layout
 * engine (phoneScreen.ts). Both stand on main too. Red on purpose.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, render } from '@testing-library/react-native';
import QuestionScreen from '../QuestionScreen';
import { screenById } from '../../../lib/consultation/definitions';
import { chapterProgress } from '../../../lib/consultation/engine';
import { fullAnswers, NOW } from '../../../lib/consultation/__fixtures__/consultFixtures';
import { resetStores } from '../../../lib/consultation/__fixtures__/flowHarness';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import type { Answers, ScreenDef } from '../../../lib/consultation/types';

let mockWindow = { width: 390, height: 844, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {} }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('expo-localization', () => ({ getLocales: () => [{ regionCode: 'US' }] }));
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, consultTilesV2: true } };
});

const noop = () => undefined;
type Phone = { width: number; height: number; insets: { top: number; right: number; bottom: number; left: number } };
const SMALL_ANDROID: Phone = { width: 360, height: 640, insets: { top: 24, right: 0, bottom: 48, left: 0 } };
const HOME_BUTTON: Phone = { width: 375, height: 667, insets: { top: 20, right: 0, bottom: 0, left: 0 } };
const TALL: Phone = { width: 390, height: 844, insets: { top: 47, right: 0, bottom: 34, left: 0 } };

/** The tool knows no border on one side alone: it takes the room of a padding there. */
const known = (part: Part): Part => {
  const style = { ...(StyleSheet.flatten(part.props.style as object) as Record<string, number> | undefined) };
  if (style.borderLeftWidth != null) {
    style.paddingLeft = Number(style.paddingLeft ?? style.paddingHorizontal ?? style.padding ?? 0) + style.borderLeftWidth - Number(style.borderWidth ?? 0);
    delete style.borderLeftWidth;
  }
  return { ...part, props: { ...part.props, style }, children: part.children?.map((c) => (typeof c === 'string' ? c : known(c))) ?? null };
};
const lay = async (id: string, answers: Answers, phone: Phone, fontScale: number, consent?: object): Promise<Placed[]> => {
  mockWindow = { width: phone.width, height: phone.height, scale: 3, fontScale };
  const screen = screenById(id) as ScreenDef;
  const r = await render(
    <SafeAreaInsetsContext.Provider value={phone.insets}>
      <QuestionScreen screen={screen} answers={answers} progress={screen.chapter ? chapterProgress(id, fullAnswers()) : null} ctx={{ firstName: 'Maya', coachName: 'Bradley', now: NOW }} now={NOW}
        consent={consent as never} onAnswer={noop} onNext={noop} onBack={noop} onFinishLater={screen.chapter ? noop : null} />
    </SafeAreaInsetsContext.Provider>,
  );
  await act(async () => undefined);
  const tree = known(r.toJSON() as unknown as Part);
  await r.unmount();
  return onPhone([{ type: 'View', props: { style: { flex: 1 } }, children: [tree] }], { ...phone, fontScale });
};
const at = (placed: Placed[], testID: string) => placed.find((p) => p.part.props.testID === testID)!;

beforeEach(async () => { await resetStores(); });

describe('the agreement with the coach sharing sentence over Continue', () => {
  const consent = { error: null, coachSharing: { version: 'coach_sharing_join_v2', coachName: 'Sam Rivera' } };
  it.each([
    ['360 by 640', 1, SMALL_ANDROID], ['360 by 640', 1.3, SMALL_ANDROID], ['360 by 640', 2, SMALL_ANDROID],
    ['375 by 667', 1, HOME_BUTTON], ['375 by 667', 1.3, HOME_BUTTON], ['375 by 667', 2, HOME_BUTTON],
    ['390 by 844', 1, TALL], ['390 by 844', 1.3, TALL], ['390 by 844', 2, TALL],
  ] as const)('%s, text times %f: Continue ends over the lower edge and the agreement can be read over it', async (_name, fontScale, phone) => {
    const placed = await lay('P0', {}, phone, fontScale, consent);
    const go = at(placed, 'consult-continue');
    expect(go.y + go.height).toBeLessThanOrEqual(phone.height - phone.insets.bottom);
    expect(at(placed, 'consult-scroll').height).toBeGreaterThanOrEqual(80);
  });
});

describe('a pill taken back with two quick taps', () => {
  // The check goes, the pill is narrower and moves back a line, and its neighbour stands under the finger.
  it.each([
    ['T3', 'hip', 'T3_areas', { T3: 'yes' }, 'consult-detail-chip-', SMALL_ANDROID],
    ['T3', 'knee', 'T3_areas', { T3: 'yes' }, 'consult-detail-chip-', { ...TALL, width: 430 }],
    ['G2', 'strength', 'G2', {}, 'consult-chip-', TALL],
  ] as [string, string, string, Answers, string, Phone][])('%s, "%s": the second tap meets no other pill', async (id, chosen, key, base, prefix, phone) => {
    const before = at(await lay(id, { ...base, [key]: [chosen] }, phone, 1), `${prefix}${chosen}`);
    const [x, y] = [before.x + before.width / 2, before.y + before.height / 2];
    const under = (await lay(id, { ...base, [key]: [] }, phone, 1))
      .filter((p) => String(p.part.props.testID ?? '').startsWith(prefix))
      .find((p) => x >= p.x && x <= p.x + p.width && y >= p.y && y <= p.y + p.height);
    expect([undefined, `${prefix}${chosen}`]).toContain(under?.part.props.testID);
  });
});
