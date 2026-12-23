/** LS lens: Edit profile and Profile with the longest food answers, laid out by the phone's own engine (testSupport/phoneScreen.ts of #1175). */
import React from 'react';
import { act, render, screen } from '@testing-library/react-native';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

jest.setTimeout(180000);
let mockWindow = { width: 390, height: 844, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
let mockUser: unknown;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }), useFocusEffect: jest.fn() }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn() }, authApi: { me: jest.fn() }, profileApi: { get: jest.fn(), update: jest.fn() } }));
jest.mock('../../../api/macrosApi', () => ({ macrosApi: { currentForSelf: jest.fn() } }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn(), prepareSignOutConfirm: jest.fn() }));
jest.mock('../../../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../../../hooks/useIdentity', () => ({ useFoundingNumber: () => ({ data: null }) }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../components/community/MilestoneCabinet', () => () => null);

import EditProfileScreen from '../EditProfileScreen';
import ProfileScreen from '../ProfileScreen';
import { SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';

const LONG = ['nuts', 'peanuts', 'shellfish', 'halal', 'kosher', 'other', 'kiwi_fruit'];
const words = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(words).join(''));
const lay = async (page: React.ReactElement, width: number, fontScale: number) => {
  mockWindow = { width, height: 844, scale: 2, fontScale };
  mockUser = { id: 'client', name: 'Jo Smith', email: 'jo@example.test', profile: { ...SIGNED_UP, dietary_restrictions: LONG, gym_membership: 'yes_occasional' } };
  await render(page);
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return onPhone([screen.toJSON() as unknown as Part], { width, height: 844, fontScale, insets: { top: 47, bottom: 34, left: 0, right: 0 } });
};
const SIZES = [320, 360, 390].flatMap((w) => [1, 1.3, 2].map((f) => [w, f] as const));

it.each(SIZES)('Edit profile, %i wide, text times %f: every choice is whole, at least 44 by 44, and inside the page', async (width, fontScale) => {
  const all = await lay(<EditProfileScreen />, width, fontScale);
  const labelled = (name: string) => all.filter((p) => p.part.props.accessibilityLabel === name);
  const names = ['None', 'Nut Allergy', 'Peanut Allergy', 'Shellfish Allergy', 'No Spicy', 'Halal only', 'Kosher only', 'Something else', 'Kiwi fruit', 'A gym', 'A gym, now and then', 'Home setup', 'Bodyweight only', 'Save profile'];
  for (const name of names) {
    const [box] = labelled(name);
    expect([name, !!box]).toEqual([name, true]);
    expect([name, box.width >= 44, box.height >= 44, box.x >= 0, box.x + box.width <= width + 0.01]).toEqual([name, true, true, true, true]);
  }
  // no word of a choice breaks by letters: a text is never taller than its words, one on each line
  const texts = all.filter((p): p is Placed => p.part.type === 'Text' && names.includes(words(p.part)));
  expect(texts.length).toBeGreaterThanOrEqual(names.length - 1);
  for (const t of texts) {
    const line = Number(Object.assign({}, ...[t.part.props.style].flat(9)).lineHeight) * fontScale;
    expect([words(t.part), Math.round(t.height / line) <= words(t.part).split(' ').length]).toEqual([words(t.part), true]);
  }
});

it.each(SIZES)('Profile, %i wide, text times %f: the food and equipment rows keep label and answer whole', async (width, fontScale) => {
  const all = await lay(<ProfileScreen />, width, fontScale);
  for (const said of ['Allergies and restrictions', 'Nut Allergy, Peanut Allergy, Shellfish Allergy, Halal only, Kosher only, Something else, Kiwi fruit', 'Equipment', 'A gym, now and then']) {
    const [t] = all.filter((p) => p.part.type === 'Text' && words(p.part) === said);
    expect([said, !!t]).toEqual([said, true]);
    const line = Number(Object.assign({}, ...[t.part.props.style].flat(9)).lineHeight) * fontScale;
    expect([said, t.x >= 0, t.x + t.width <= width, Math.round(t.height / line) <= said.split(' ').length]).toEqual([said, true, true, true]);
  }
});
