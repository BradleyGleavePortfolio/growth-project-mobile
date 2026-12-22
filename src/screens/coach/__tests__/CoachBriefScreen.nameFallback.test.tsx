/**
 * NAME-FALLBACK-M (t3, t6): the older brief screen (coachBriefGate off) names the coach in Roman's own greeting,
 * drawn when the brief has no words of its own. A saved name that is the address keeps the no-name word, "Coach";
 * a real saved name is the coach's first name.
 */
import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import type { CoachBrief } from '../../../api/coachBriefApi';

jest.mock('../../../config/featureFlags', () => ({
  featureFlags: { coachBrief: true, teamMode: false, romanChat: true, romanCheckInBackendLive: false, romanStreakBackendLive: false },
}));
let mockUser: Record<string, unknown> = {};
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }) }));
const mockToday = jest.fn();
jest.mock('../../../api/coachBriefApi', () => ({
  coachBriefApi: { today: () => mockToday(), regenerate: jest.fn(), markRead: jest.fn(async () => undefined) },
  CoachBriefApiError: class CoachBriefApiError extends Error {},
}));

import CoachBriefScreen from '../CoachBriefScreen';

const ADDRESS = 'coach.sam@example.org';
const wordless: CoachBrief = {
  id: 'b-1',
  brief_date: '2026-10-07',
  status: 'generated',
  summary: { date: '2026-10-07', brief_mode: 'solo_coach', narrative: '   ', generated_by: 'ai', action_items: [] },
};
const line = (name: string) => `Good morning, ${name}. Your brief is ready. 0 clients need attention today.`;

beforeEach(() => mockToday.mockResolvedValue(wordless));

it.each([
  ['the address', { name: ADDRESS }],
  ['the address in firstName too', { name: ADDRESS, firstName: ADDRESS }],
])('t3: a saved name that is %s greets "Coach", never the address', async (_l, names) => {
  mockUser = { id: 'c1', role: 'coach', email: ADDRESS, ...names };
  const view = await render(<CoachBriefScreen />);
  await waitFor(() => expect(view.getByText(line('Coach'))).toBeTruthy());
  expect(view.queryByText(/@/)).toBeNull();
});

it.each([
  ['a saved name', { name: 'Sam Carter' }],
  ['a first name on the phone', { firstName: 'Sam' }],
])("t6: %s greets the coach's first name", async (_l, names) => {
  mockUser = { id: 'c1', role: 'coach', email: ADDRESS, ...names };
  const view = await render(<CoachBriefScreen />);
  await waitFor(() => expect(view.getByText(line('Sam'))).toBeTruthy());
});
