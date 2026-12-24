/**
 * LO round 2 of growth-project-mobile#1201 (LO lens): where Edit profile stands after Save has refused a box, laid out by
 * the phone's own engine (testSupport/phoneScreen.ts). Two, three and four wrong boxes, mended in every order.
 */
jest.mock('../EditProfileScreen', () => jest.requireActual('../EditProfileScreen.m0'));
import React from 'react';
import { Dimensions, ScrollView } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockUpdate = jest.fn(), mockMe = jest.fn();
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn() }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../services/api', () => ({ authApi: { me: () => mockMe() }, profileApi: { update: (body: unknown) => mockUpdate(body) } }));
jest.mock('../../../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));

import EditProfileScreen from '../EditProfileScreen';
import { clearUserCache, patchUserCache, setUserCache } from '../../../lib/userCache';
import { SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import type { CurrentUser } from '../../../hooks/useCurrentUser';

jest.setTimeout(600000);
type Size = readonly [number, number, number];
const TABS = 84; // the tab bar of the app with the edge of an iPhone under it
const NAMES = ['Date of birth', 'Current weight', 'Height', 'Target weight'] as const; // as they stand on the page
type Name = (typeof NAMES)[number];
const BOX: Record<Name, { label: string; right: string; wrong: string[]; reason: RegExp }> = {
  'Date of birth': { label: 'Date of birth', right: '1990-01-01', wrong: ['1990-13-40', '1990-02-30', '2020-01-01'], reason: /^Enter a date as/ },
  'Current weight': { label: 'Current weight in pounds', right: '171', wrong: ['40', '901', '5'], reason: /^Enter a current weight/ },
  Height: { label: 'Height in centimetres', right: '178', wrong: ['80', '300', '9'], reason: /^Enter a height/ },
  'Target weight': { label: 'Target weight in pounds', right: '165', wrong: ['40', '701', '7'], reason: /^Enter a weight/ },
};
const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const comesTo = jest.mocked(ScrollView.prototype.scrollTo);
const lastY = () => (comesTo.mock.calls[comesTo.mock.calls.length - 1][0] as { y: number }).y;

/** The page as it stands on that phone, and what the phone tells it: the place of every part that asked for its own. */
async function lay([width, height, fontScale]: Size) {
  const tree = screen.toJSON() as unknown as Part | Part[];
  const all = onPhone(Array.isArray(tree) ? tree : [tree], { width, height: height - TABS, fontScale, insets: { top: 47, bottom: 34, left: 0, right: 0 } });
  const at = all.findIndex((a) => /ScrollView/.test(a.part.type));
  const area = all[at], page = all[at + 1];
  for (const a of all.slice(at + 2)) {
    const heard = a.part.props.onLayout as ((e: unknown) => void) | undefined;
    if (heard) await act(async () => heard({ nativeEvent: { layout: { x: a.x - page.x, y: a.y - page.y, width: a.width, height: a.height } } }));
  }
  return { all, area, page };
}
type Laid = Awaited<ReturnType<typeof lay>>;
const text = ({ all }: Laid, words: string) => all.find((a) => a.part.type === 'Text' && said(a.part) === words)!;
const part = ({ all }: Laid, label: string) => all.find((a) => a.part.props.accessibilityLabel === label)!;
const reasons = ({ all }: Laid) => all.filter((a) => a.part.type === 'Text' && /^Enter a/.test(said(a.part)));
/** From the top edge of the scroll area once the page has come to `y`; negative is over the edge. */
function from({ area, page }: Laid, p: Placed, y: number): [number, number] {
  const top = Math.min(y, Math.max(0, page.height - area.height)) + page.y;
  return [Math.round(p.y - top), Math.round(p.y + p.height - top)];
}
/** What is wrong with the page after a refused Save: it stands at the title of the first wrong box, that box and its one reason in sight. */
function off(laid: Laid, name: Name): string {
  const why = reasons(laid);
  if (why.length !== 1 || !BOX[name].reason.test(said(why[0].part))) return `reasons ${JSON.stringify(why.map((r) => said(r.part)))}`;
  const [title, field, reason] = [text(laid, name), part(laid, BOX[name].label), why[0]].map((p) => from(laid, p, lastY()));
  const ok = title[0] >= 0 && title[0] <= 4 && field[0] > title[0] && reason[0] >= field[1] && reason[1] <= laid.area.height;
  return ok ? '' : JSON.stringify({ title, field, reason, area: laid.area.height });
}

async function open([width, height, fontScale]: Size, over: object = {}) {
  const window = { width, height, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
  await clearUserCache();
  comesTo.mockClear(); mockUpdate.mockReset().mockResolvedValue({}); mockMe.mockReset().mockResolvedValue({ data: {} });
  await setUserCache({ id: 'client-1', email: 'client@example.test', profile: { ...SIGNED_UP, dob: '1990-01-01T00:00:00.000Z', ...over } as CurrentUser['profile'] });
  const view = await render(<EditProfileScreen />);
  await settle();
  await lay([width, height, fontScale]);
  return view;
}
const types = (name: Name, value: string) => fireEvent.changeText(screen.getByLabelText(BOX[name].label), value);
const save = async () => { await fireEvent.press(screen.getByLabelText('Save profile')); await settle(); };
const first = (now: Record<Name, boolean>) => NAMES.find((n) => now[n]);

const orders = <X,>(xs: X[]): X[][] => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((rest) => [x, ...rest])));
const WALKS = [0b0011, 0b0101, 0b1001, 0b0110, 0b1010, 0b1100, 0b0111, 0b1011, 0b1101, 0b1110, 0b1111]
  .flatMap((bits) => orders(NAMES.filter((_, i) => bits & (1 << i)))); // 12 of two, 24 of three, 24 of four boxes
const ALL: Size[] = ([[390, 844], [375, 667], [360, 640], [320, 568]] as const).flatMap(([w, h]) => ([1, 1.3, 2] as const).map((t) => [w, h, t] as const));

/** Several boxes wrong, mended in this order, Save pressed after each: what was off. */
async function walk(size: Size, order: Name[], n: number): Promise<string[]> {
  const bad: string[] = [];
  const view = await open(size);
  const now = Object.fromEntries(NAMES.map((name) => [name, order.includes(name)])) as Record<Name, boolean>;
  for (const [i, name] of order.entries()) await types(name, BOX[name].wrong[(n + i) % 3]);
  await lay(size);
  for (const name of ['', ...order] as (Name | '')[]) {
    if (name) { await types(name, BOX[name].right); now[name] = false; await lay(size); }
    const wrong = first(now);
    await save();
    const laid = await lay(size);
    const what = wrong ? off(laid, wrong) : mockUpdate.mock.calls.length === 1 && reasons(laid).length === 0 ? '' : 'not saved';
    if (what || (wrong && mockUpdate.mock.calls.length)) bad.push(`${size.join(' ')}, ${order.join(', ')}, after ${name || 'the first Save'}: ${what || 'sent'}`);
  }
  await view.unmount();
  return bad;
}
it.each([[390, 844, 1], [375, 667, 1.3], [360, 640, 2], [320, 568, 2]] as Size[])('two and three wrong boxes, mended in every order, %i by %i, text %f', async (...size) => {
  const bad: string[] = [];
  for (const [n, order] of WALKS.filter((w) => w.length < 4).entries()) bad.push(...(await walk(size, order, n)));
  expect(bad).toEqual([]);
});
it('four wrong boxes, mended in every order, each size twice', async () => {
  const bad: string[] = [];
  for (const [n, order] of WALKS.filter((w) => w.length === 4).entries()) bad.push(...(await walk(ALL[n % 12], order, n)));
  expect(bad).toEqual([]);
});
it('there are 60 walks', () => { expect(WALKS.length).toBe(60); });
