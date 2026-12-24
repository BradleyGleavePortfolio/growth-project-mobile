/**
 * LO round 2 of growth-project-mobile#1201 (LO lens): where Edit profile stands after Save has refused a box, laid out by
 * the phone's own engine (testSupport/phoneScreen.ts). Boxes wrong, mended and wrong again at random.
 */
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

const ALL: Size[] = ([[390, 844], [375, 667], [360, 640], [320, 568]] as const).flatMap(([w, h]) => ([1, 1.3, 2] as const).map((t) => [w, h, t] as const));

it.each(ALL)('boxes typed wrong, wrong in another way, right and wrong again at random, %i by %i, text %f', async (...size) => {
  const bad: string[] = [];
  for (const seed of [1, 2, 3]) {
    let x = seed * 7907 + size[0] * 13 + size[2] * 100;
    const dice = (n: number) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor((x / 2147483648) * n); };
    const view = await open(size);
    const now = Object.fromEntries(NAMES.map((name) => [name, false])) as Record<Name, boolean>, story: string[] = [];
    for (let step = 0; step < 10; step += 1) {
      const name = NAMES[dice(4)], right = dice(5) < 2, value = right ? BOX[name].right : BOX[name].wrong[dice(3)];
      const was = await lay(size), had = reasons(was).map((r) => said(r.part));
      const box = part(was, BOX[name].label).y;
      await types(name, value); now[name] = !right; story.push(`${name} ${value}`);
      const then = await lay(size), has = reasons(then).map((r) => said(r.part));
      // Only the reason of the box typed in goes, and that box stays where it was under the finger.
      const stays = had.filter((r) => !BOX[name].reason.test(r));
      if (has.join() !== stays.join() || Math.round(part(then, BOX[name].label).y - box)) bad.push(`${story.join(', ')}: ${JSON.stringify([had, has])}`);
      const wrong = first(now);
      if (!wrong || dice(3) === 0) continue; // a good Save would close the page
      for (let press = 1 + dice(2); press > 0; press -= 1) await save();
      const what = off(await lay(size), wrong);
      story.push(`Save: ${wrong}`);
      if (what || mockUpdate.mock.calls.length) bad.push(`${size.join(' ')}: ${story.join(', ')}: ${what || 'sent'}`);
    }
    await view.unmount();
  }
  expect(bad).toEqual([]);
});

it('after a mended date, None is tapped, and an allergy comes in while Save waits for its read: the page stands at the food answers, with the allergy picked in sight, on every phone', async () => {
  const bad: string[] = [];
  for (const size of ALL) {
    const view = await open(size, { diet_restrictions: undefined, dietary_restrictions: [] });
    await types('Date of birth', '1990-13-40'); await save(); await lay(size);
    await types('Date of birth', '1990-01-01'); await lay(size);
    await fireEvent.press(screen.getByLabelText('Soy')); await fireEvent.press(screen.getByLabelText('None'));
    await lay(size);
    let give: (r: unknown) => void = () => undefined;
    mockMe.mockImplementation(() => new Promise((resolve) => { give = resolve; }));
    comesTo.mockClear();
    await save();
    await act(async () => { await patchUserCache({ profile: { dietary_restrictions: ['nuts'], diet_restrictions: ['nuts'] } as CurrentUser['profile'] }); });
    await lay(size);
    await act(async () => { give({ data: {} }); }); await settle();
    const laid = await lay(size), title = from(laid, text(laid, 'Allergies and restrictions'), lastY()), nuts = from(laid, part(laid, 'Nut Allergy'), lastY());
    process.stdout.write(`SEEN food ${size.join(' ')}: title ${title.join(' to ')}, Nut Allergy ${nuts.join(' to ')}, room ${laid.area.height}\n`);
    const picked = (part(laid, 'Nut Allergy').part.props.accessibilityState as { selected?: boolean }).selected;
    if (mockUpdate.mock.calls.length || comesTo.mock.calls.length !== 1 || !picked || title[0] < 0 || title[0] > 4) bad.push(`${size.join(' ')}: ${JSON.stringify({ title, nuts, picked, sent: mockUpdate.mock.calls.length })}`);
    await view.unmount();
  }
  expect(bad).toEqual([]);
});
