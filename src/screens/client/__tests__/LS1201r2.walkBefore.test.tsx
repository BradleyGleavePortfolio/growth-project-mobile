jest.mock('../EditProfileScreen', () => jest.requireActual('../EditProfileScreen.LSold'));
/**
 * Review seat LS, round 2 of growth-project-mobile#1201: boxes made wrong and right again in every order, laid out by the
 * phone's own engine (testSupport/phoneScreen.ts). After each Save that is refused the page stands at the first wrong box
 * from the top, with its name, the box and its one reason in sight.
 */
import React from 'react';
import { Dimensions, ScrollView } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockUpdate = jest.fn();
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn() }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../services/api', () => ({ authApi: { me: jest.fn() }, profileApi: { update: (body: unknown) => mockUpdate(body) } }));
jest.mock('../../../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));

import EditProfileScreen from '../EditProfileScreen';
import { setUserCache } from '../../../lib/userCache';
import { SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import type { CurrentUser } from '../../../hooks/useCurrentUser';

jest.setTimeout(600000);
const TABS = 84;
/** From the top of the page: the name over the box, the box, right values, wrong ones, its reason. */
const BOXES: [string, string, string[], string[], RegExp][] = [
  ['Date of birth', 'Date of birth', ['1990-01-01', '1985-12-31', ''], ['1990-13-40', '1990-02-30', '2020-01-01', '19', '1890-01-01'], /^Enter a date as/],
  ['Current weight', 'Current weight in pounds', ['171', '60', ''], ['40', '701', '.', '0'], /^Enter a current weight/],
  ['Height', 'Height in centimetres', ['178', '250', ''], ['80', '251', '0'], /^Enter a height/],
  ['Target weight', 'Target weight in pounds', ['165', '50', ''], ['40', '701', '1.2.3'], /^Enter a weight/],
];
const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const save = async () => { await fireEvent.press(screen.getByLabelText('Save profile')); await settle(); };
const comesTo = jest.mocked(ScrollView.prototype.scrollTo);

async function laidOut([width, height, fontScale]: readonly number[]): Promise<Placed[]> {
  const tree = screen.toJSON() as unknown as Part | Part[];
  const all = onPhone(Array.isArray(tree) ? tree : [tree], { width, height, fontScale });
  const page = all[all.findIndex((a) => /ScrollView/.test(a.part.type)) + 1];
  for (const a of all) {
    const heard = a.part.props.onLayout as ((e: unknown) => void) | undefined;
    if (heard && a.y > page.y) await act(async () => heard({ nativeEvent: { layout: { x: a.x, y: a.y - page.y, width: a.width, height: a.height } } }));
  }
  return all;
}
const PHONES = [[390, 844], [375, 667], [360, 640], [320, 568]].flatMap((p) => [1, 1.3, 2].map((text) => [...p, text]));
async function opened([width, height, fontScale]: readonly number[]) {
  const window = { width, height, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
  await AsyncStorage.clear();
  comesTo.mockClear(); mockUpdate.mockReset(); mockUpdate.mockResolvedValue({ data: {} });
  await setUserCache({ id: 'client-1', email: 'client@example.test', profile: SIGNED_UP } as unknown as CurrentUser);
  const view = await render(<EditProfileScreen />);
  await settle(); await laidOut([width, height, fontScale]);
  return view;
}
let refusals = 0, saved = 0;
/** One Save, and what is wrong with where the page stands after it. */
async function pressed(phone: readonly number[], wrong: boolean[], story: string[]): Promise<string[]> {
  const before = comesTo.mock.calls.length, sentBefore = mockUpdate.mock.calls.length;
  await save();
  const all = await laidOut(phone), first = wrong.indexOf(true), off: string[] = [];
  const reasons = all.filter((a) => a.part.type === 'Text' && /^Enter a/.test(said(a.part)));
  const calls = comesTo.mock.calls.slice(before), at = `${phone.join(' ')} [${story.join('; ')}] `;
  if (first < 0) {
    saved += 1;
    if (reasons.length || calls.length || mockUpdate.mock.calls.length !== sentBefore + 1) off.push(`${at}all right: ${reasons.length} reasons, ${calls.length} moves, ${mockUpdate.mock.calls.length - sentBefore} sent`);
    return off;
  }
  refusals += 1;
  const [name, box, , , why] = BOXES[first];
  if (calls.length !== 1 || reasons.length !== 1 || !why.test(said(reasons[0].part)) || mockUpdate.mock.calls.length !== sentBefore) return [`${at}${name}: ${calls.length} moves, reasons ${reasons.map((r) => said(r.part))}`];
  const area = all.findIndex((a) => /ScrollView/.test(a.part.type)), top = all[area + 1].y + (calls[0][0] as { y: number }).y;
  const label = all.find((a) => a.part.type === 'Text' && said(a.part) === name)!, field = all.find((a) => a.part.props.accessibilityLabel === box)!;
  const places = [label, field, reasons[0]].map((p) => [Math.round(p.y - top), Math.round(p.y + p.height - top)]);
  if (places[0][0] !== 0 || places.some(([from, to]) => from < 0 || to > phone[1] - all[area].y - TABS)) off.push(`${at}${name}: ${JSON.stringify(places)}`);
  return off;
}
async function types(phone: readonly number[], i: number, value: string, story: string[]): Promise<string[]> {
  const had = BOXES.map(([, , , , why]) => screen.queryAllByText(why).length);
  await fireEvent.changeText(screen.getByLabelText(BOXES[i][1]), value);
  const has = BOXES.map(([, , , , why]) => screen.queryAllByText(why).length);
  story.push(`${BOXES[i][0]} "${value}"`);
  await laidOut(phone);
  return JSON.stringify(has) === JSON.stringify(had.map((n, at) => (at === i ? 0 : n))) ? [] : [`typed in ${BOXES[i][0]}: reasons ${had} then ${has}`];
}
describe.each([PHONES[0], PHONES[11]])('%i by %i, text %f', (...phone) => {
  it('every set of wrong boxes, mended from the top and from the foot', async () => {
    const off: string[] = [];
    for (let set = 1; set < 16; set += 1) for (const fromTop of [true, false]) {
      const view = await opened(phone), story: string[] = [], wrong = BOXES.map((_, i) => ((set >> i) & 1) === 1);
      for (const [i, w] of wrong.entries()) if (w) off.push(...await types(phone, i, BOXES[i][3][0], story));
      off.push(...await pressed(phone, wrong, story));
      while (wrong.includes(true)) {
        const i = fromTop ? wrong.indexOf(true) : wrong.lastIndexOf(true);
        off.push(...await types(phone, i, BOXES[i][2][0], story)); wrong[i] = false;
        off.push(...await pressed(phone, wrong, story));
      }
      await view.unmount();
    }
    expect(off).toEqual([]);
  });
  it('40 steps at random: a box right, wrong, wrong again in the same or another way, one above or under the one refused', async () => {
    const off: string[] = [], view = await opened(phone), wrong = BOXES.map(() => false);
    let x = phone[0] * 31 + phone[2] * 1009, story: string[] = [];
    const dice = (n: number) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor((x / 2147483648) * n); };
    for (let step = 0; step < 40; step += 1) {
      for (let n = dice(3); n > 0; n -= 1) {
        const i = dice(4), bad = dice(5) < 3, values = BOXES[i][bad ? 3 : 2];
        off.push(...await types(phone, i, values[dice(values.length)], story)); wrong[i] = bad;
      }
      off.push(...await pressed(phone, wrong, story));
      story = story.slice(-6); story.push('Save');
    }
    await view.unmount();
    expect(off).toEqual([]);
  });
});
it('the pages did refuse and save', () => { console.log(`refused ${refusals}, saved ${saved}`); expect([refusals > 100, saved > 50]).toEqual([true, true]); });
