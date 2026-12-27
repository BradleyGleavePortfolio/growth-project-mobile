/**
 * COACH-COMMUNITY-HOME-M: the two sheets of the coach's Community Home as an iPhone takes them, through React Native's own
 * Modal (testSupport/phoneWindows): a window asked for while another still leaves is refused and nobody asks again, so
 * what a row opens waits until its sheet has gone. Android opens it at once.
 */
import React from 'react';
import { fireEvent, render, type RenderResult } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { as, freshPhone, later, phone, say } from '../../../../testSupport/phoneWindows';

jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => jest.requireActual('../../../../testSupport/phoneWindows').HOST);
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
const mockGo = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockGo, goBack: jest.fn(), setParams: jest.fn(), getState: () => ({ routeNames: ['CoachCommunityInbox', 'CoachCommunityModeration'] }) }),
  useRoute: () => ({ params: {} }),
  useIsFocused: () => true,
  useFocusEffect: (run: () => void) => jest.requireActual('react').useEffect(run, [run]),
}));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', name: 'Sam Rivera' }) }));
jest.mock('../../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: {} }) }));
const mockSpace = { id: 'space-1', name: 'Morning Mobility', kind: 'chat', visibility: 'public', member_count: 3, unread_count: 0 };
const mockSpaces = [mockSpace];
jest.mock('../../../../hooks/useCoachCommunity', () => ({
  ...jest.requireActual('../../../../hooks/useCoachCommunity'),
  useCoachCohorts: () => ({ data: mockSpaces, isLoading: false, isRefetching: false, refetch: jest.fn() }),
  useCoachFlagged: () => ({ data: [], isError: false, refetch: jest.fn() }), useCoachInbox: () => ({ data: undefined, refetch: jest.fn() }),
}));
jest.mock('../../../../hooks/useCommunity', () => ({
  ...jest.requireActual('../../../../hooks/useCommunity'),
  useCommunityMe: () => ({ data: { feature_flag_state: 'enabled', workspace_id: 'ws-1' }, isLoading: false, refetch: jest.fn() }),
  useCommunityWorkspace: () => ({ data: { name: 'Northside' }, isLoading: false, refetch: jest.fn() }),
}));
jest.mock('../../../../screens/community/CoachActivityTab', () => ({ __esModule: true, default: () => null, useActivityCount: () => ({ count: 0, refetch: jest.fn() }) }));
const INVITE = 'the invite';
jest.mock('../PublicInviteSheet', () => ({
  __esModule: true,
  default: function Invite() { const { Modal, Text } = jest.requireActual('react-native'); return <Modal transparent visible testID="the invite"><Text>Invite</Text></Modal>; },
}));

import CoachSpacesHomeScreen from '../../../../screens/community/CoachSpacesHomeScreen';

const seen = () => phone.up?.props.testID ?? 'the page';
const tap = (view: RenderResult, id: string) => say(() => fireEvent.press(view.getByTestId(id, { includeHiddenElements: true })));
const open = async () => render(<QueryClientProvider client={new QueryClient()}><CoachSpacesHomeScreen /></QueryClientProvider>);
const hold = async (view: RenderResult) => { await say(() => fireEvent(view.getByTestId('coach-home-space-space-1'), 'longPress')); await later(600); };

beforeEach(() => { freshPhone(); mockGo.mockReset(); });
afterEach(() => jest.useRealTimers());

it('an iPhone: Invite to a public space comes up once the sheet of the press and hold has gone', async () => {
  const view = await open();
  await hold(view);
  expect(seen()).toBe('coach-home-held-window');
  await tap(view, 'coach-home-held-invite');
  await later(100);
  expect(seen()).toBe('coach-home-held-window');
  await later(300);
  expect(seen()).toBe(INVITE);
});

it('an iPhone: a page behind the name opens once the sheet has gone; Android opens it at once', async () => {
  const view = await open();
  await tap(view, 'coach-home-name');
  await later(600);
  await tap(view, 'coach-home-menu-inbox');
  expect(mockGo).not.toHaveBeenCalled();
  await later(300);
  expect([seen(), mockGo.mock.calls]).toEqual(['the page', [['CoachCommunityInbox', undefined]]]);
  as('android');
  await tap(view, 'coach-home-name');
  await later(600);
  await tap(view, 'coach-home-menu-reports');
  expect([seen(), mockGo.mock.calls[1]]).toEqual(['the page', ['CoachCommunityModeration', undefined]]);
});

it('an iPhone whose word never comes: nothing opens by itself, the page is free and the next try works', async () => {
  const view = await open();
  await hold(view);
  phone.slide = null;
  await tap(view, 'coach-home-held-invite');
  await later(5000);
  expect(mockGo).not.toHaveBeenCalled();
  phone.up = null;
  phone.slide = 300;
  await hold(view);
  expect(seen()).toBe('coach-home-held-window');
  await tap(view, 'coach-home-held-settings');
  await later(600);
  expect([seen(), mockGo.mock.calls]).toEqual(['the page', [['CoachCommunityCohortDetail', { cohortId: 'space-1', cohortName: 'Morning Mobility' }]]]);
});
