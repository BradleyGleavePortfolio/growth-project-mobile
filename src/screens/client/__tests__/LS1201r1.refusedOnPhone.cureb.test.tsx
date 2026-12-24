/**
 * Review seat LS, round 1 of growth-project-mobile#1201: a box that Save refuses, laid out by the phone's own engine
 * (testSupport/phoneScreen.ts). A phone tells a part its place again whenever that place changes, so a reason that stands
 * under the date of birth moves every box under it down, and up again when it goes.
 */
jest.mock('../EditProfileScreen', () => jest.requireActual('../EditProfileScreen.cureb'));
import React from 'react';
import { Dimensions, ScrollView } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockBack = jest.fn(), mockUpdate = jest.fn();
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: mockBack }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../services/api', () => ({ authApi: { me: jest.fn() }, profileApi: { update: (body: unknown) => mockUpdate(body) } }));
jest.mock('../../../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { warning: jest.fn(), success: jest.fn(), error: jest.fn(), light: jest.fn(), medium: jest.fn() } }));

import EditProfileScreen from '../EditProfileScreen';
import { setUserCache } from '../../../lib/userCache';
import { SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import type { CurrentUser } from '../../../hooks/useCurrentUser';

jest.setTimeout(300000);
const DAY = 'Date of birth';
const BOXES: Record<string, [string, string, RegExp]> = { // the box: its name, a wrong value, the reason
  'Current weight': ['Current weight in pounds', '40', /current weight between/],
  Height: ['Height in centimetres', '80', /height between/],
  'Target weight': ['Target weight in pounds', '40', /^Enter a weight/],
};
const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const comesTo = jest.mocked(ScrollView.prototype.scrollTo);

/** Lays the page out as that phone does and tells each part its place, as the phone does. */
async function laidOut(phone: { width: number; height: number; fontScale: number }) {
  const json = screen.toJSON() as unknown as Part | Part[];
  const all = onPhone(Array.isArray(json) ? json : [json], phone);
  const area = all.find((a) => /ScrollView/.test(a.part.type))!;
  const start = all[all.indexOf(area) + 1].y; // the content begins here
  const sectionOf = (label: string): Placed => {
    const at = all.findIndex((a) => a.part.type === 'Text' && said(a.part) === label);
    return all.slice(0, at).reverse().find((a) => a.part.type === 'View' && said(a.part).startsWith(label))!;
  };
  for (const label of [DAY, ...Object.keys(BOXES), 'Allergies and restrictions']) {
    const s = sectionOf(label);
    await fireEvent(screen.getByText(label), 'layout', { nativeEvent: { layout: { x: s.x, y: s.y - start, width: s.width, height: s.height } } });
  }
  return { all, area, start, sectionOf };
}
async function open(width: number, height: number, fontScale: number) {
  const window = { width, height, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
  await AsyncStorage.clear();
  await setUserCache({ id: 'client-1', email: 'client@example.test', profile: SIGNED_UP } as unknown as CurrentUser);
  const page = await render(<EditProfileScreen />);
  await settle();
  comesTo.mockClear();
  return page;
}
const types = (label: string, value: string) => fireEvent.changeText(screen.getByLabelText(label), value);
const save = async () => { await fireEvent.press(screen.getByLabelText('Save profile')); await settle(); };

describe.each([['alone', false], ['after a wrong date that was mended', true]] as const)('a wrong box, %s', (_name, before) => {
  it.each(Object.keys(BOXES))('%s: the page stands at its label, box and reason under it', async (label) => {
    const wrong: string[] = [];
    for (const [width, height] of [[390, 844], [375, 667], [320, 568]]) for (const fontScale of [1, 1.3, 2]) {
      const phone = { width, height, fontScale };
      const page = await open(width, height, fontScale);
      await laidOut(phone);
      if (before) {
        await types(DAY, '1990-13-40'); await laidOut(phone);
        await save(); await laidOut(phone);
        await types(DAY, '1990-01-01'); await laidOut(phone);
      }
      const [box, value, why] = BOXES[label];
      await types(box, value); await laidOut(phone);
      await save();
      const { all, area, start, sectionOf } = await laidOut(phone);
      const y = (comesTo.mock.calls.at(-1)?.[0] as { y: number }).y;
      const from = area.y;
      const on = (p: Placed) => Math.round(p.y - start - y); // over the upper edge of the page when under 0
      const field = all.find((a) => a.part.props.accessibilityLabel === box)!;
      const reason = all.find((a) => a.part.type === 'Text' && why.test(said(a.part)))!;
      const room = height - from - 84;
      if (on(sectionOf(label)) < 0 || on(field) < 0 || on(reason) < 0 || on(reason) + reason.height > room) wrong.push(`${width}x${height} at ${fontScale * 100}: label ${on(sectionOf(label))}, box ${on(field)} to ${on(field) + Math.round(field.height)}, reason ${on(reason)} to ${on(reason) + Math.round(reason.height)}`);
      await page.unmount();
    }
    expect(wrong).toEqual([]);
  });
});
