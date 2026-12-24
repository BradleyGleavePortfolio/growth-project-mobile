/** LS seat, round 1 of growth-project-mobile#1228: the three goal rows laid out by the phone's own engine, and what a save sends. */
import React from 'react';
import { Dimensions } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

const mockUpdate = jest.fn();
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn() }) }));
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../services/api', () => ({ authApi: { me: jest.fn() }, profileApi: { update: (b: unknown) => mockUpdate(b) } }));
jest.mock('../../../services/queryClient', () => ({ queryClient: { invalidateQueries: jest.fn() } }));
jest.mock('../../../services/sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));

import EditProfileScreen from '../EditProfileScreen';
import { setUserCache } from '../../../lib/userCache';
import { SIGNED_UP } from '../../../lib/__fixtures__/savedProfileRows';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import type { CurrentUser } from '../../../hooks/useCurrentUser';

jest.setTimeout(300000);
const ROWS = [['Lose weight', 'Up to 500 calories a day less than you burn'], ['Maintain', 'As many calories as you burn'], ['Build muscle', 'Up to 300 calories a day more than you burn']];
const said = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(said).join(''));
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const open = async (over: object) => {
  await setUserCache({ id: 'client-1', email: 'client@example.test', profile: { ...SIGNED_UP, ...over } } as unknown as CurrentUser);
  const view = await render(<EditProfileScreen />);
  await settle();
  return view;
};
beforeEach(() => { mockUpdate.mockReset().mockResolvedValue({}); });

it('GL1 every goal row is whole on every phone, each one picked in turn, no word cut and none over another', async () => {
  const off: string[] = [], lines: string[] = [];
  for (const goal of ['fat_loss', 'maintenance', 'muscle_gain', 'performance']) for (const [width, height, fontScale] of [[320, 568, 1], [320, 568, 2], [375, 667, 1], [375, 667, 2], [390, 844, 1], [390, 844, 3.1]]) {
    const window = { width, height, scale: 3, fontScale };
    Dimensions.set({ window, screen: window });
    const view = await open({ goal_type: goal });
    const tree = screen.toJSON() as unknown as Part | Part[];
    const all = onPhone(Array.isArray(tree) ? tree : [tree], { width, height, fontScale });
    let before = -1;
    for (const [label, words] of ROWS) {
      const row = all.find((a) => a.part.props.accessibilityLabel === label)!;
      const text = all.find((a) => a.part.type === 'Text' && said(a.part) === words)!;
      const name = all.find((a) => a.part.type === 'Text' && said(a.part) === label)!;
      const where = `${goal} ${width}x${height} at ${fontScale} ${label}`;
      if (!row || !text || !name) { off.push(`${where}: not drawn`); continue; }
      if (row.height < 44 || row.y < before || name.y + name.height > text.y + 0.5 || text.y + text.height > row.y + row.height + 0.5 || text.x < 0 || text.x + text.width > width || row.x + row.width > width) off.push(where);
      if (text.part.props.numberOfLines) off.push(`${where}: cut`);
      if (goal === 'fat_loss') lines.push(`${width}@${fontScale} ${label}: text ${Math.round(text.width)}x${Math.round(text.height)}`);
      before = row.y + row.height;
    }
    await view.unmount();
  }
  expect(lines).toHaveLength(18);
  expect(off).toEqual([]);
});

const save = async () => { await fireEvent.press(screen.getByLabelText('Save profile')); await settle(); };
it.each([
  ['fat_loss', undefined, 'lose_moderate'], ['maintenance', undefined, 'maintain'], ['muscle_gain', undefined, 'gain'], ['performance', undefined, undefined], [null, undefined, undefined],
  ['fat_loss', 'lose_fast', 'lose_moderate'], ['muscle_gain', 'gain_fast', 'gain'], ['maintenance', 'mobility', 'maintain'], [null, 'constructor', undefined],
])('GL2 server goal %s, older word %s: only the weight is typed, and the goal goes as the server keeps it', async (goal_type, primary_goal, sent) => {
  await open({ goal_type, primary_goal });
  await fireEvent.changeText(screen.getByLabelText('Current weight in pounds'), '171');
  await save();
  const body = mockUpdate.mock.calls[0][0] as Record<string, unknown>;
  expect(body.primary_goal).toBe(sent);
  expect(body).toMatchObject({ dob: '1992-04-15', current_weight: 171, height_cm: 178, target_weight: 165, sex: 'female', activity_level: 'moderate', workout_days_per_week: 3 });
  expect('calorie_target' in body).toBe(sent !== undefined);
});
