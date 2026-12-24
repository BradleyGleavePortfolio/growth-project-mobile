// @ts-nocheck
jest.mock('../EditProfileScreen', () => jest.requireActual('../EditProfileScreen.LSA2'));
/**
 * PROFILE-DATE-M: a box that Save refuses, laid out by the phone's own engine (testSupport/phoneScreen.ts). A reason that
 * stands under one box pushes every box under it down, and they come up again when it goes; the phone tells the page the
 * new places only after that. A browser moves its scroll by itself, so no web picture shows it. From the LS audit, round 1
 * of growth-project-mobile#1201 (its C2, the C1 of the LO audit).
 */
import React from 'react';
import { Dimensions, ScrollView } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn() }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../services/api', () => ({ authApi: { me: jest.fn() }, profileApi: { update: jest.fn() } }));
jest.mock('../../../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));

import EditProfileScreen from '../EditProfileScreen';
import { setUserCache } from '../../../lib/userCache';
import { SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import type { CurrentUser } from '../../../hooks/useCurrentUser';

jest.setTimeout(300000);
const DAY = 'Date of birth', TABS = 84; // the tab bar with the edge of an iPhone under it
const WRONG: Record<string, [string, string]> = { 'Current weight': ['Current weight in pounds', '40'], Height: ['Height in centimetres', '80'], 'Target weight': ['Target weight in pounds', '40'] };
const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const save = async () => { await fireEvent.press(screen.getByLabelText('Save profile')); await settle(); };
const comesTo = jest.mocked(ScrollView.prototype.scrollTo);

/** Lays the page out as that phone does and tells each part that asks its place on the page. */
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

describe.each([['alone', false], ['after a wrong date that was mended', true]] as const)('a wrong box, %s', (_name, before) => {
  it.each(Object.keys(WRONG))('%s: the page stands at its label, with the box and the reason under it, on every phone', async (name) => {
    const off: string[] = [];
    for (const phone of [[390, 844], [375, 667], [320, 568]].flatMap((p) => [1, 1.3, 2].map((text) => [...p, text]))) {
      const [width, height, fontScale] = phone, window = { width, height, scale: 3, fontScale }, [box, value] = WRONG[name];
      Dimensions.set({ window, screen: window });
      await setUserCache({ id: 'client-1', email: 'client@example.test', profile: SIGNED_UP } as unknown as CurrentUser);
      const view = await render(<EditProfileScreen />);
      const types = async (label: string, text: string) => { await fireEvent.changeText(screen.getByLabelText(label), text); await laidOut(phone); };
      await settle(); await laidOut(phone);
      if (before) { await types(DAY, '1990-13-40'); await save(); await laidOut(phone); await types(DAY, '1990-01-01'); }
      await types(box, value); await save();
      const all = await laidOut(phone), area = all.findIndex((a) => /ScrollView/.test(a.part.type));
      const top = all[area + 1].y + (comesTo.mock.calls.at(-1)?.[0] as { y: number }).y;
      const label = all.find((a) => a.part.type === 'Text' && said(a.part) === name)!, field = all.find((a) => a.part.props.accessibilityLabel === box)!;
      const reasons = all.filter((a) => a.part.type === 'Text' && /^Enter a/.test(said(a.part)));
      const places = [label, field, ...reasons].map((p) => [Math.round(p.y - top), Math.round(p.y + p.height - top)]);
      if (reasons.length !== 1 || places.some(([from, to]) => from < 0 || to > height - all[area].y - TABS)) off.push(`${phone.join(' ')}: ${JSON.stringify(places)}`);
      await view.unmount();
    }
    expect(off).toEqual([]);
  });
});
