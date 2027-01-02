/**
 * NAME-FALLBACK-M (t3, t6): the brief's greeting never names an address.
 *
 * The server writes the brief's first sentence as "Good morning, <first word of the saved name>."
 * (backend coach-brief.service.ts), and the saved name is the address after a Google or Apple sign-up with no name.
 * The phone then keeps its own no-name greeting, "Good morning.", and the brief's words without the broken pieces of
 * the address. A real name keeps the server's greeting, and the phone's own greeting names the coach.
 */
import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import type { CoachBrief } from '../../../../api/coachBriefApi';

jest.mock('../../../../config/featureFlags', () => ({
  featureFlags: { coachBrief: true, coachBriefGate: true, teamMode: false, romanChat: true },
}));
let mockUser: Record<string, unknown> = {};
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../../services/commandCenterApi', () => ({ __USING_MOCK_DATA: false }));
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../../../ui/haptics/haptics.service', () => ({
  HapticService: { softImpact: jest.fn(), error: jest.fn(), selection: jest.fn() },
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, getParent: () => ({ navigate: jest.fn() }) }),
  useIsFocused: () => true,
}));
const mockToday = jest.fn();
jest.mock('../../../../api/coachBriefApi', () => ({
  coachBriefApi: { today: () => mockToday(), regenerate: jest.fn(), markRead: jest.fn(async () => undefined) },
  CoachBriefApiError: class CoachBriefApiError extends Error {},
}));

import CoachBriefLightScreen from '../CoachBriefLightScreen';

const ADDRESS = 'coach.sam@example.org';
const BODY = '$1,240 came in from 4 payments since midnight. 3 messages are waiting for a reply.';
const brief = (narrative: string): CoachBrief => ({
  id: 'b-1',
  brief_date: '2026-10-13',
  status: 'generated',
  summary: { date: '2026-10-13', brief_mode: 'solo_coach', narrative, generated_by: 'ai', action_items: [] },
});
const LOAD_FAILED = 'Today\u2019s brief could not load. Check the connection, then try again.';
const noAddress = (view: Awaited<ReturnType<typeof render>>) => {
  expect(view.queryByText(/@/)).toBeNull();
  expect(view.queryByText(/coach\.sam|^org\./)).toBeNull();
};

let hour = 8; // the clock of this phone
beforeEach(() => {
  jest.clearAllMocks();
  hour = 8;
  jest.spyOn(Date.prototype, 'getHours').mockImplementation(() => hour);
});
afterAll(() => jest.restoreAllMocks());

describe('the brief greeting for a coach whose saved name is the address (t3)', () => {
  it.each([
    ['the address', `Good morning, ${ADDRESS}. ${BODY}`],
    ['the part before the @ the server saved from the address', `Good morning, coach.sam. ${BODY}`],
  ])('the server greets with %s: the phone says "Good morning." and keeps the brief words whole', async (_l, narrative) => {
    mockUser = { id: 'c1', role: 'coach', email: ADDRESS, name: ADDRESS };
    mockToday.mockResolvedValue(brief(narrative));
    const view = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(view.getByText(BODY)).toBeTruthy());
    expect(view.getByText('Good morning.')).toBeTruthy();
    noAddress(view);
  });

  it("with no brief to read, the phone's own greeting is the no-name one", async () => {
    mockUser = { id: 'c1', role: 'coach', email: ADDRESS, name: ADDRESS, firstName: ADDRESS };
    mockToday.mockRejectedValue(new Error('offline'));
    const view = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(view.getByText(LOAD_FAILED)).toBeTruthy());
    expect(view.getByText('Good morning.')).toBeTruthy();
    noAddress(view);
  });
});

describe('the brief greeting for a coach with a real name (t6)', () => {
  it("the server's greeting is kept", async () => {
    mockUser = { id: 'c1', role: 'coach', email: ADDRESS, name: 'Sam Carter' };
    mockToday.mockResolvedValue(brief(`Good morning, Sam. ${BODY}`));
    const view = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(view.getByText(BODY)).toBeTruthy());
    expect(view.getByText('Good morning, Sam.')).toBeTruthy();
  });

  it.each([
    ['a saved name', { name: 'Sam Carter' }],
    ['a first name on the phone', { firstName: 'Sam' }],
  ])("with no brief to read, the phone's own greeting names the coach from %s", async (_l, names) => {
    mockUser = { id: 'c1', role: 'coach', email: ADDRESS, ...names };
    mockToday.mockRejectedValue(new Error('offline'));
    const view = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(view.getByText(LOAD_FAILED)).toBeTruthy());
    expect(view.getByText('Good morning, Sam.')).toBeTruthy();
  });
});

describe('the greeting follows the hour on the phone (COACH-MENDS-M 10)', () => {
  beforeEach(() => { mockUser = { id: 'c1', role: 'coach', email: ADDRESS, name: 'Sam Carter' }; });
  it.each([
    [11, 'Good morning'],
    [12, 'Good afternoon'],
    [17, 'Good evening'],
  ])('at %i the server\'s "Good morning, Sam." reads "%s, Sam."', async (at, hello) => {
    hour = at;
    mockToday.mockResolvedValue(brief(`Good morning, Sam. ${BODY}`));
    const view = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(view.getByText(BODY)).toBeTruthy()); // the brief's own words stay as they came
    expect(view.getByText(`${hello}, Sam.`)).toBeTruthy();
  });

  it("the phone's own greeting too, with a name and without", async () => {
    hour = 17;
    mockToday.mockRejectedValue(new Error('offline'));
    const named = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(named.getByText('Good evening, Sam.')).toBeTruthy());
    await named.unmount();
    mockUser = { id: 'c1', role: 'coach', email: ADDRESS, name: ADDRESS };
    const bare = await render(<CoachBriefLightScreen />);
    await waitFor(() => expect(bare.getByText('Good evening.')).toBeTruthy());
  });
});
