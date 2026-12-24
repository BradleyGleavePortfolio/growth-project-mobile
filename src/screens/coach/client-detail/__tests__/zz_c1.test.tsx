/**
 * PROFILE-REOPEN-M: what the coach's file of a client says about food. Its one source is the client's row on the server
 * (GET /coach/clients/:id/summary), read with the real hook; nothing of the client's phone reaches it. "None" stands only
 * for an answer: the server keeps an empty list for a client nobody has asked yet, too.
 */
import React, { useEffect } from 'react';
import { act, render } from '@testing-library/react-native';
import { coachApi } from '../../../../services/api';
import { ALL_THREE, EATS_EVERYTHING, NEVER_ASKED, SIGNED_UP } from '../../../../lib/__fixtures__/savedProfileRows';
import type { ThemeColors } from '../../../../theme/ThemeProvider';
import { SummaryTab } from '../SummaryTab';
import { makeStyles } from '../styles';
import { useClientDetailData } from '../useClientDetailData';

jest.mock('../../../../utils/coach/clientSafetyContext', () => jest.requireActual('../../../../utils/coach/clientSafetyContext.c1'));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn() }, coachApi: { getClientSummary: jest.fn() } }));
jest.mock('../../../../hooks/useMacros', () => ({ useCurrentMacrosForClient: () => ({ data: null, isLoading: false, isError: false }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../../components/coach/CoachAiSection', () => () => null);
jest.mock('../ConsultationSummaryCard', () => ({ ConsultationSummaryCard: () => null }));
jest.mock('../ProfileRow', () => {
  const { Text } = jest.requireActual('react-native');
  return { ProfileRow: ({ label, value }: { label: string; value: string }) => jest.requireActual('react').createElement(Text, { testID: label }, value) };
});
jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: {} }) }));

const colors = {} as ThemeColors;
const styles = makeStyles(colors);
const noop = () => undefined;
let again: () => Promise<void> = async () => undefined;
function File() {
  const detail = useClientDetailData('client-1', colors);
  again = detail.loadData;
  useEffect(() => { void detail.loadData(); }, [detail.loadData]);
  return <SummaryTab {...detail} clientId="client-1" clientName="Client" nudgeSuccess={false} onOpenMessages={noop}
    onOpenMacrosReview={noop} onOpenWorkoutBuilder={noop} colors={colors} styles={styles} />;
}
const read = coachApi.getClientSummary as jest.Mock;
const answers = (profile: object | null) => read.mockResolvedValueOnce({ data: { client_name: 'Client', profile, today: {} } });
async function file(profile: object | null) {
  answers(profile);
  const view = await render(<File />);
  await act(async () => undefined);
  return () => ['Allergies', 'Restrictions'].map((label) => view.getByTestId(label).props.children);
}

it.each([
  ['sign-up finished, dairy', SIGNED_UP, 'dairy'],
  ['an allergy the server has, though the phone never got the answer', { ...SIGNED_UP, dietary_restrictions: ['Nut Allergy'] }, 'Nut Allergy'],
  ['sign-up finished with "Nothing"', { ...SIGNED_UP, ...EATS_EVERYTHING }, 'None'],
  ['the same with a home setup', { ...SIGNED_UP, ...ALL_THREE }, 'None'],
  ['None picked on Edit profile', { ...NEVER_ASKED, dietary_restrictions: ['None'] }, 'None'],
  ['nobody asked', NEVER_ASKED, 'Not asked'],
  ['in the middle of sign-up, the food question still to come', { ...SIGNED_UP, ...EATS_EVERYTHING, onboardingCompleted: false, dietary_pattern: null }, 'Not asked'],
  ['no row, or not shared', null, 'Not asked'],
])('%s', async (_who, profile, restrictions) => {
  expect((await file(profile))()).toEqual(['Not asked', restrictions]);
});

it('a read without an answer: never None. First nothing is known, and a list read before stays', async () => {
  jest.spyOn(console, 'error').mockImplementation(noop);
  read.mockRejectedValueOnce(new Error('Network Error'));
  const view = await render(<File />);
  await act(async () => undefined);
  const says = () => view.getByTestId('Restrictions').props.children;
  expect(says()).toBe('Not asked');
  answers(SIGNED_UP); await act(async () => again());
  expect(says()).toBe('dairy');
  read.mockRejectedValueOnce(new Error('Network Error')); await act(async () => again());
  expect(says()).toBe('dairy');
});
