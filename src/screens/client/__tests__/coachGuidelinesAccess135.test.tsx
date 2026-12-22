/**
 * B-SMALLFIX-135 (m#650 review U1): a read the server refuses for access (402)
 * says so, with the plans action the rest of the app uses. The connection line
 * is kept only for a real failed read.
 * LEARN-OFF-M (#LEARN-LOCK): the server answers every client, so the page asks
 * it whatever the plan is: a lapsed plan reads the coach's guidelines.
 */
import React from 'react';
import { AxiosHeaders, type AxiosResponse } from 'axios';
import { fireEvent, render } from '@testing-library/react-native';
import CoachGuidelinesScreen, {
  GUIDELINES_ACCESS_BODY,
  GUIDELINES_ACCESS_TITLE,
} from '../CoachGuidelinesScreen';
import { coachApi } from '../../../services/api';

const mockOpenPlans = jest.fn();
const mockMessageCoach = jest.fn();
let mockStatus = 'unknown';
let mockHidden = false;
let mockSignedIn = true;
jest.mock('../../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ status: mockStatus, openPlans: mockOpenPlans, messageCoach: mockMessageCoach }),
}));
jest.mock('../../../config/purchaseSurfaces', () => ({ nonP2PPurchasesHidden: () => mockHidden }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn() }) }));
jest.mock('../../../hooks/useCurrentUser', () => {
  const user = { id: 'student', coach_id: 'coach-1' };
  return { useCurrentUser: () => (mockSignedIn ? user : null) };
});
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: {}, semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }),
}));
jest.mock('../../../services/api', () => ({ coachApi: { getMyGuidelines: jest.fn() } }));
jest.mock('../../../ui/skeletons/Skeleton', () => ({ SkeletonScreen: () => null }));

const getGuidelines = jest.mocked(coachApi.getMyGuidelines);
const CONNECTION = 'Guidelines did not load. Check your connection and try again.';
function ok<T>(data: T): AxiosResponse<T> {
  return { data, status: 200, statusText: 'OK', headers: {}, config: { headers: new AxiosHeaders() } };
}
function accessError() {
  return Object.assign(new Error('Request failed with status code 402'), {
    response: { status: 402, data: { error: 'CLIENT_ENTITLEMENT_REQUIRED', message: 'Choose a plan to continue.' } },
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  getGuidelines.mockReset();
  mockStatus = 'unknown';
  mockHidden = false;
  mockSignedIn = true;
});

it.each(['inactive', 'checking', 'unknown', 'active'])("plan %s: the coach's guidelines are read and shown, with no lock", async (status) => {
  mockStatus = status;
  getGuidelines.mockResolvedValueOnce(ok({ title: 'Training notes', description: 'Use a steady pace.' }));
  const screen = await render(<CoachGuidelinesScreen />);
  expect(await screen.findByText('Use a steady pace.')).toBeTruthy();
  expect(screen.queryByText(GUIDELINES_ACCESS_TITLE)).toBeNull();
  expect(screen.queryByText('View plans')).toBeNull();
  expect(getGuidelines).toHaveBeenCalledTimes(1);
});

it('an inactive plan before the app has read who is signed in: no lock words, then the guidelines', async () => {
  mockStatus = 'inactive';
  mockSignedIn = false;
  const screen = await render(<CoachGuidelinesScreen />);
  expect(screen.queryByText(GUIDELINES_ACCESS_TITLE)).toBeNull();
  getGuidelines.mockResolvedValueOnce(ok({ title: 'Training notes', description: 'Use a steady pace.' }));
  mockSignedIn = true;
  await screen.rerender(<CoachGuidelinesScreen />);
  expect(await screen.findByText('Use a steady pace.')).toBeTruthy();
});

it('a plan that lapses while the page is open leaves the guidelines on it', async () => {
  mockStatus = 'active';
  getGuidelines.mockResolvedValueOnce(ok({ title: 'Training notes', description: 'Use a steady pace.' }));
  const screen = await render(<CoachGuidelinesScreen />);
  expect(await screen.findByText('Use a steady pace.')).toBeTruthy();
  mockStatus = 'inactive';
  await screen.rerender(<CoachGuidelinesScreen />);
  expect(screen.getByText('Use a steady pace.')).toBeTruthy();
  expect(screen.queryByText(GUIDELINES_ACCESS_TITLE)).toBeNull();
});

it('a lapsed plan the server refuses (402): the access line and View plans, never the connection line', async () => {
  mockStatus = 'inactive';
  getGuidelines.mockRejectedValueOnce(accessError());
  const screen = await render(<CoachGuidelinesScreen />);
  expect(await screen.findByText(GUIDELINES_ACCESS_TITLE)).toBeTruthy();
  expect(screen.getByText(GUIDELINES_ACCESS_BODY)).toBeTruthy();
  expect(GUIDELINES_ACCESS_BODY).toBe("Your coach's guidelines open when your plan with them is active.");
  expect(screen.queryByText(CONNECTION)).toBeNull();
  expect(screen.queryByText('Retry')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'View plans' }));
  expect(mockOpenPlans).toHaveBeenCalledTimes(1);
});

it('a 402 from the guard while access is still unknown shows the access line, not the connection line', async () => {
  getGuidelines.mockRejectedValueOnce(accessError());
  const screen = await render(<CoachGuidelinesScreen />);
  expect(await screen.findByText(GUIDELINES_ACCESS_TITLE)).toBeTruthy();
  expect(screen.queryByText(CONNECTION)).toBeNull();
  expect(screen.queryByText('Could not load guidelines')).toBeNull();
});

it('hidden iOS build: the action is Message your coach, as on every other coach-managed gate', async () => {
  mockStatus = 'inactive';
  mockHidden = true;
  getGuidelines.mockRejectedValueOnce(accessError());
  const screen = await render(<CoachGuidelinesScreen />);
  expect(await screen.findByText(GUIDELINES_ACCESS_TITLE)).toBeTruthy();
  expect(screen.queryByText('View plans')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Message your coach' }));
  expect(mockMessageCoach).toHaveBeenCalledTimes(1);
  expect(mockOpenPlans).not.toHaveBeenCalled();
});

it('a real failed read keeps the connection line and Retry, with no access line', async () => {
  getGuidelines.mockRejectedValueOnce(new Error('Network Error'));
  getGuidelines.mockResolvedValueOnce(ok({ title: 'Training notes', description: 'Use a steady pace.' }));
  const screen = await render(<CoachGuidelinesScreen />);
  expect(await screen.findByText(CONNECTION)).toBeTruthy();
  expect(screen.queryByText(GUIDELINES_ACCESS_TITLE)).toBeNull();
  await fireEvent.press(screen.getByText('Retry'));
  expect(await screen.findByText('Training notes')).toBeTruthy();
});

it('after a 402, once the plan is active again the guidelines load in place', async () => {
  mockStatus = 'inactive';
  getGuidelines.mockRejectedValueOnce(accessError());
  const screen = await render(<CoachGuidelinesScreen />);
  expect(await screen.findByText(GUIDELINES_ACCESS_TITLE)).toBeTruthy();
  mockStatus = 'checking';
  await screen.rerender(<CoachGuidelinesScreen />);
  expect(screen.getByText(GUIDELINES_ACCESS_TITLE)).toBeTruthy();
  expect(getGuidelines).toHaveBeenCalledTimes(1);
  getGuidelines.mockResolvedValueOnce(ok({ title: 'Training notes', description: 'Use a steady pace.' }));
  mockStatus = 'active';
  await screen.rerender(<CoachGuidelinesScreen />);
  expect(await screen.findByText('Use a steady pace.')).toBeTruthy();
  expect(getGuidelines).toHaveBeenCalledTimes(2);
});
