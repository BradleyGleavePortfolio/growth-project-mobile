/** LO round 1 on growth-project-mobile#1162: the changed pages laid out by the phone's own engine. */
import React from 'react';
import { StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render, screen } from '@testing-library/react-native';

let mockWindow = { width: 390, height: 844, fontScale: 1, scale: 3 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('@react-navigation/native', () => {
  const R = require('react');
  return { NavigationContext: R.createContext(undefined), useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn() }), useFocusEffect: (cb: () => void | (() => void)) => R.useEffect(cb, [cb]) };
});
let mockRow: Record<string, unknown> = {};
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => { throw new Error('no'); }) }, authApi: { me: jest.fn() }, profileApi: { get: async () => ({ data: mockRow }), update: jest.fn() } }));
jest.mock('../../../api/macrosApi', () => ({ macrosApi: { currentForSelf: async () => ({ data: null }) } }));
jest.mock('../../../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn(), prepareSignOutConfirm: jest.fn() }));
jest.mock('../../../hooks/useIdentity', () => ({ useFoundingNumber: () => ({ data: null }) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../components/community/MilestoneCabinet', () => () => null);

import EditProfileScreen from '../EditProfileScreen';
import ProfileScreen from '../ProfileScreen';
import { HomeNoticeSlot } from '../../../components/home/HomeNoticeSlot';
import ProfileNudge from '../../../components/home/ProfileNudge';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { NEVER_ASKED, SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import type { CurrentUser } from '../../../hooks/useCurrentUser';

jest.setTimeout(240000);
const PHONES = [[320, 568], [360, 640], [375, 667], [390, 844]] as const;
const TEXT = [1, 1.3, 2];
const words = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(words).join(''));
const flat = (part: Part) => (StyleSheet.flatten(part.props.style as object) ?? {}) as Record<string, unknown>;
const memo = new Map<string, number>();
/** How wide one word is in this text's own style. */
const wide = (word: string, part: Part, fontScale: number) => {
  const { fontSize, fontFamily, fontWeight, letterSpacing, lineHeight, textTransform, fontVariant } = flat(part);
  const key = JSON.stringify([word, fontSize, fontFamily, fontWeight, letterSpacing, textTransform, fontScale, part.props.maxFontSizeMultiplier]);
  if (!memo.has(key)) {
    const style = { fontSize, fontFamily, fontWeight, letterSpacing, lineHeight, textTransform, fontVariant };
    const tree = { type: 'View', props: { style: { width: 9000, flexDirection: 'row', alignItems: 'flex-start' } }, children: [{ type: 'Text', props: { style, maxFontSizeMultiplier: part.props.maxFontSizeMultiplier }, children: [word] }] } as Part;
    memo.set(key, onPhone([tree], { width: 9000, height: 900, fontScale })[2].width);
  }
  return memo.get(key)!;
};
async function check(what: string, page: React.ReactElement, only: (p: Placed) => boolean) {
  const bad: string[] = [], seen = new Set<string>();
  for (const [width, height] of PHONES) for (const fontScale of TEXT) {
    mockWindow = { width, height, fontScale, scale: 3 };
    const view = await render(page);
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    const placed = onPhone([screen.toJSON() as unknown as Part], { width, height, fontScale, insets: { top: 47, bottom: 34, left: 0, right: 0 } });
    await view.unmount();
    for (const p of placed) {
      const at = `${what} ${width}x${height} text ${fontScale}`;
      if (p.part.props.accessibilityRole === 'button') {
        const name = String(p.part.props.accessibilityLabel);
        seen.add(name);
        if (p.width < 44 || p.height < 44) bad.push(`${at}: button "${name}" is ${p.width} x ${p.height}`);
        if (p.x < 0 || p.x + p.width > width + 0.5) bad.push(`${at}: button "${name}" runs from ${p.x} to ${p.x + p.width}`);
      }
      if (p.part.type !== 'Text' || !only(p)) continue;
      const said = words(p.part);
      if (p.x < 0 || p.x + p.width > width + 0.5) bad.push(`${at}: "${said}" runs from ${p.x} to ${p.x + p.width}`);
      for (const w of said.split(/\s+/).filter(Boolean)) if (wide(w, p.part, fontScale) > p.width + 0.5) bad.push(`${at}: "${said}" breaks inside "${w}" (${wide(w, p.part, fontScale)} in ${p.width})`);
    }
  }
  console.log(`${what}: buttons seen ${[...seen].join(' | ')}\n${bad.length ? bad.join('\n') : 'all right'}`);
  return bad;
}
const user = (row: object) => ({ id: 'client-1', name: 'Alexandra Hale', email: 'client@example.test', role: 'student', profile: row }) as unknown as CurrentUser;
beforeEach(async () => { await clearUserCache(); await AsyncStorage.clear(); });

it('Edit profile: the choices with every answer that has none of its own', async () => {
  await setUserCache(user({ ...SIGNED_UP, dietary_restrictions: ['nuts', 'halal', 'kosher', 'other'] }));
  expect(await check('Edit profile', <EditProfileScreen />, () => true)).toEqual([]);
});
it('Profile: long food answers and each equipment name', async () => {
  for (const extra of [{ gym_membership: 'yes_occasional' }, { has_gym_membership: false, equipment_access: ['bodyweight_only'] }]) {
    mockRow = { ...SIGNED_UP, ...extra, dietary_restrictions: ['nuts', 'shellfish', 'halal', 'kosher', 'other'] };
    await setUserCache(user(mockRow));
    expect(await check('Profile', <ProfileScreen />, () => true)).toEqual([]);
  }
});
it('Home: the notice', async () => {
  await setUserCache(user({ ...NEVER_ASKED, target_weight_lbs: null }));
  expect(await check('Home', <HomeNoticeSlot><ProfileNudge hasCoachPlan={false} hasTargets /></HomeNoticeSlot>, () => true)).toEqual([]);
});
