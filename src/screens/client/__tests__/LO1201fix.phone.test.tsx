/**
 * LO round 1 of growth-project-mobile#1201 (LO lens): where Edit profile stands after Save has refused a box, laid out by
 * the phone's own engine. A phone tells a page the new place of a part after the words over it have gone; a browser moves
 * its scroll by itself then (scroll anchoring), so a web picture does not show the difference.
 */
jest.mock('../EditProfileScreen', () => jest.requireActual('../EditProfileScreen_fix'));
import React from 'react';
import { Dimensions, ScrollView } from 'react-native';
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
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import type { CurrentUser } from '../../../hooks/useCurrentUser';

jest.setTimeout(300000);
const PHONES = [[390, 844], [375, 667], [360, 640], [320, 568]] as const;
const TEXT = [1, 1.3, 2] as const;
const DAY = 'Date of birth';
const BOXES = { [DAY]: ['Date of birth', '1990-13-40'], 'Current weight': ['Current weight in pounds', '40'], Height: ['Height in centimetres', '80'], 'Target weight': ['Target weight in pounds', '40'] } as Record<string, [string, string]>;
const TABS = 84; // the tab bar of the app with the edge of an iPhone under it
const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const save = async () => { await fireEvent.press(screen.getByLabelText('Save profile')); await settle(); };
const types = (label: string, value: string) => fireEvent.changeText(screen.getByLabelText(label), value);

/** The page as it stands on that phone, and what the phone tells it: the place of every part that asked for its own. */
async function lay(width: number, height: number, fontScale: number) {
  const tree = screen.toJSON() as unknown as Part | Part[];
  const all = onPhone(Array.isArray(tree) ? tree : [tree], { width, height: height - TABS, fontScale, insets: { top: 47, bottom: 34, left: 0, right: 0 } });
  const at = all.findIndex((a) => /ScrollView/.test(a.part.type));
  const area = all[at], page = all[at + 1];
  const tell = async () => {
    for (const a of all.slice(at + 1)) {
      const heard = a.part.props.onLayout as ((e: unknown) => void) | undefined;
      if (heard && a !== page) await act(async () => heard({ nativeEvent: { layout: { x: a.x - page.x, y: a.y - page.y, width: a.width, height: a.height } } }));
    }
  };
  return { all, area, page, tell };
}
const ends = (p: Placed) => p.y + p.height;
/** From the top edge of the scroll area, once the page has come to `y`: the box and the reason; negative is over the edge. */
function sight({ all, area, page }: Awaited<ReturnType<typeof lay>>, label: string, y: number) {
  const top = Math.min(y, Math.max(0, page.height - area.height)) + page.y;
  const box = all.find((a) => a.part.props.accessibilityLabel === label)!, reason = all.filter((a) => a.part.type === 'Text' && /^Enter a/.test(said(a.part)));
  expect(reason).toHaveLength(1);
  const [b, r] = [box, reason[0]].map((p) => [Math.round(p.y - top), Math.round(ends(p) - top)]);
  return { box: b, reason: r, ok: b[0] >= 0 && r[0] >= 0 && r[1] <= area.height && b[1] <= area.height };
}
const comesTo = jest.mocked(ScrollView.prototype.scrollTo);
const lastY = () => (comesTo.mock.calls[comesTo.mock.calls.length - 1][0] as { y: number }).y;

async function open(width: number, height: number, fontScale: number) {
  Dimensions.set({ window: { width, height, scale: 3, fontScale }, screen: { width, height, scale: 3, fontScale } });
  await clearUserCache();
  await setUserCache({ id: 'client-1', email: 'client@example.test', profile: { ...SIGNED_UP, dob: '1990-01-01T00:00:00.000Z' } as CurrentUser['profile'] });
  const view = await render(<EditProfileScreen />);
  await settle();
  await (await lay(width, height, fontScale)).tell();
  return view;
}

it('one box is wrong: the box and its reason are in sight', async () => {
  const wrong: string[] = [];
  for (const [w, h] of PHONES) for (const t of TEXT) for (const [, [label, value]] of Object.entries(BOXES)) {
    const view = await open(w, h, t);
    await types(label, value); await save();
    const s = sight(await lay(w, h, t), label, lastY());
    if (!s.ok) wrong.push(`${w}x${h} at ${t * 100} percent, ${label}: ${JSON.stringify(s)}`);
    await view.unmount();
  }
  expect(wrong).toEqual([]);
});

it('two boxes are wrong, the date is mended: the other box and its reason are in sight', async () => {
  const wrong: string[] = [], seen: string[] = [];
  for (const [w, h] of PHONES) for (const t of TEXT) for (const [name, [label, value]] of Object.entries(BOXES)) {
    if (name === DAY) continue;
    const view = await open(w, h, t);
    await types(DAY, '1990-13-40'); await types(label, value); await save();
    await (await lay(w, h, t)).tell(); // the reason under the date has pushed the rest down
    await types(DAY, '1990-01-01');
    await (await lay(w, h, t)).tell(); // as the page stands when Save is pressed
    await save();
    const s = sight(await lay(w, h, t), label, lastY());
    const line = `${w}x${h} at ${t * 100} percent, ${label}: box ${s.box.join(' to ')}, reason ${s.reason.join(' to ')}`;
    seen.push(line); if (!s.ok) wrong.push(line);
    await view.unmount();
  }
  process.stdout.write(`${seen.join('\n')}\n`);
  expect(wrong).toEqual([]);
});
