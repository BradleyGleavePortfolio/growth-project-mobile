jest.mock('../CoachTeamProfileScreen', () => jest.requireActual('../R1CoachTeamProfileScreen'));
/**
 * LS seat, round 1 of growth-project-mobile#1228: the line about payouts on Business profile, seen and spoken, in the states in
 * which nobody knows, or in which Stripe has finished, that the coach would have to connect Stripe.
 */
import React from 'react';
import { act, render } from '@testing-library/react-native';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@react-navigation/native', () => ({ NavigationContext: jest.requireActual('react').createContext(undefined), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, addListener: () => () => undefined, isFocused: () => true }), useFocusEffect: () => undefined, useIsFocused: () => true }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
let mockStripe: () => Promise<object> = async () => ({ data: {} });
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: (url: string) => (url === '/coach/team'
      ? Promise.resolve({ data: { id: 't', business_name: 'Example Coaching', team_code: null, client_capacity: null, clients_assigned: 0, payouts_enabled: false } })
      : url === '/coach/connect/status' ? mockStripe()
      : Promise.resolve({ data: { code: 'TGP-LNKK234', url: 'https://app.example.test/join/TGP-LNKK234', share_needs_get_paid: true } })),
  },
}));

import CoachTeamProfileScreen from '../CoachTeamProfileScreen';

const open = async () => { const view = await render(<CoachTeamProfileScreen />); await act(async () => undefined); return view; };

it('BP1 Stripe could not be asked: the line does not ask a coach who may be connected to connect Stripe', async () => {
  mockStripe = () => Promise.reject(new Error('Network Error'));
  const view = await open();
  expect(view.getByText(/^Payouts are not enabled/)).toBeTruthy();
  expect(view.queryByText(/Connect Stripe/)).toBeNull();
});
it('BP2 before Stripe has answered: what is spoken is what is written', async () => {
  mockStripe = () => new Promise(() => undefined);
  const view = await open();
  expect(view.getByText('Payouts are not enabled.')).toBeTruthy();
  expect(view.queryByLabelText(/Connect Stripe/)).toBeNull();
});
it('BP3 this very answer says that Stripe has finished: nothing asks to connect it', async () => {
  mockStripe = async () => ({ data: { account_id: 'acct_1', state: 'active', charges_enabled: true, payouts_enabled: true, details_submitted: true, action_required: false, requirements: { currently_due: [], past_due: [], current_deadline: null } } });
  const view = await open();
  expect(view.queryByText(/Connect Stripe/)).toBeNull();
});
