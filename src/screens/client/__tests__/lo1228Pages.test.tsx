/** LO lens, round 1 of growth-project-mobile#1228: the three goals and the refused date on small phones and with large text, in the phone's own layout engine. */
import React from 'react';
import { Dimensions } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn() }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
const mockUpdate = jest.fn(async (_b: Record<string, unknown>) => ({ data: {} }));
jest.mock('../../../services/api', () => ({ authApi: { me: jest.fn() }, profileApi: { update: (b: Record<string, unknown>) => mockUpdate(b) } }));
jest.mock('../../../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));

import EditProfileScreen from '../EditProfileScreen';
import { setUserCache } from '../../../lib/userCache';
import { SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import type { CurrentUser } from '../../../hooks/useCurrentUser';

jest.setTimeout(300000);
const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const WORDS = ['Up to 500 calories a day less than you burn', 'As many calories as you burn', 'Up to 300 calories a day more than you burn'];
const LABELS = ['Lose weight', 'Maintain', 'Build muscle'];

it.each([[390, 844, 1], [390, 844, 2], [375, 667, 1], [375, 667, 1.3], [375, 667, 2], [320, 568, 1], [320, 568, 2], [320, 568, 3.1]])('%i by %i at %f: each goal stands whole, inside the page and over the next', async (width, height, fontScale) => {
  const window = { width, height, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
  await setUserCache({ id: 'client-1', email: 'client@example.test', profile: SIGNED_UP } as unknown as CurrentUser);
  await render(<EditProfileScreen />); await settle();
  const tree = screen.toJSON() as unknown as Part | Part[];
  const all = onPhone(Array.isArray(tree) ? tree : [tree], { width, height, fontScale });
  const text = (words: string) => all.filter((a) => a.part.type === 'Text' && said(a.part) === words);
  const rows = LABELS.map((label, i) => [text(label)[0], text(WORDS[i])[0]]);
  const flat = rows.flat();
  expect(flat.every(Boolean)).toBe(true);
  expect(flat.filter((a) => a.x < 0 || a.x + a.width > width + 0.5 || a.height < 10)).toEqual([]);
  for (let i = 1; i < flat.length; i++) expect(flat[i].y).toBeGreaterThanOrEqual(flat[i - 1].y + flat[i - 1].height - 0.5);
  // eslint-disable-next-line no-console
  console.log(`LO ${width}x${height}@${fontScale}: ${flat.map((a) => `${Math.round(a.y)}+${Math.round(a.height)}`).join(' ')}`);
});

it('each goal picked and changed back: one row at a time, and what goes out is the goal the server knows', async () => {
  Dimensions.set({ window: { width: 390, height: 844, scale: 3, fontScale: 1 }, screen: { width: 390, height: 844, scale: 3, fontScale: 1 } });
  for (const [label, value] of [['Build muscle', 'gain'], ['Maintain', 'maintain'], ['Lose weight', 'lose_moderate']] as const) {
    await setUserCache({ id: 'client-1', email: 'client@example.test', profile: SIGNED_UP } as unknown as CurrentUser);
    const view = await render(<EditProfileScreen />); await settle();
    for (const other of LABELS) await fireEvent.press(screen.getByLabelText(other));
    await fireEvent.press(screen.getByLabelText(label));
    expect(LABELS.filter((l) => screen.getByLabelText(l).props.accessibilityState.selected)).toEqual([label]);
    mockUpdate.mockClear();
    await fireEvent.press(screen.getByLabelText('Save profile')); await settle(); await settle();
    expect(mockUpdate.mock.calls[0]?.[0].primary_goal).toBe(value);
    await view.unmount();
  }
});
