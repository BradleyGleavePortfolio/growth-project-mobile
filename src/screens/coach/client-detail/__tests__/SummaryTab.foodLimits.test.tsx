/**
 * PROFILE-REOPEN-M: what the coach's file of a client says about food. Its one source is the client's row on the server
 * (GET /coach/clients/:id/summary), read with the real hook; nothing of the client's phone reaches it. "None named" stands
 * only for an answer: the server keeps an empty list for a client nobody has asked yet, too. FOOD-LIMITS-M: one row in
 * place of two, in the names of the client's own Profile.
 */
import React, { useEffect } from 'react';
import { act, render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api, { coachApi } from '../../../../services/api';
import { ALL_THREE, EATS_EVERYTHING, NEVER_ASKED, SIGNED_UP } from '../../../../lib/__fixtures__/savedProfileRows';
import type { ThemeColors } from '../../../../theme/ThemeProvider';
import { SummaryTab } from '../SummaryTab';
import { makeStyles } from '../styles';
import { useClientDetailData } from '../useClientDetailData';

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
  const view = await render(<QueryClientProvider client={new QueryClient()}><File /></QueryClientProvider>);
  await act(async () => undefined);
  return () => ['Food limits', 'Allergies', 'Restrictions'].map((label) => view.queryByTestId(label)?.props.children);
}

it.each([
  ['sign-up finished, dairy', SIGNED_UP, 'Dairy allergy'],
  ['an allergy the server has, though the phone never got the answer', { ...SIGNED_UP, dietary_restrictions: ['Nut Allergy'] }, 'Nut allergy'],
  ['a nut allergy and dairy, in the words of sign-up', { ...SIGNED_UP, dietary_restrictions: ['nuts', 'dairy'] }, 'Nut allergy, dairy allergy'],
  ['a list that cannot be read', { ...SIGNED_UP, dietary_restrictions: undefined }, 'Could not be read'],
  ['sign-up finished with "Nothing"', { ...SIGNED_UP, ...EATS_EVERYTHING }, 'None named'],
  ['the same with a home setup', { ...SIGNED_UP, ...ALL_THREE }, 'None named'],
  ['None picked on Edit profile', { ...NEVER_ASKED, dietary_restrictions: ['None'] }, 'None named'],
  ['vegan, and "Nothing" at the second question', { ...SIGNED_UP, ...EATS_EVERYTHING, dietary_pattern: 'vegan' }, 'Vegan'],
  ['vegetarian and dairy', { ...SIGNED_UP, dietary_pattern: 'vegetarian' }, 'Vegetarian, dairy allergy'],
  ['a way of eating and the second question still to come', { ...NEVER_ASKED, dietary_pattern: 'keto' }, 'Has not said yet'],
  ['nobody asked', NEVER_ASKED, 'Has not said yet'],
  ['in the middle of sign-up, the food question still to come', { ...SIGNED_UP, ...EATS_EVERYTHING, onboardingCompleted: false, dietary_pattern: null }, 'Has not said yet'],
  ['no row, or not shared', null, 'Has not said yet'],
])('%s', async (_who, profile, limits) => {
  expect((await file(profile))()).toEqual([limits, undefined, undefined]);
});

it.each([
  ['what the client wrote, from the answers the card under it reads too', 'Dairy, Something else. "kiwi"', 'Dairy allergy, something else (“kiwi”)'],
  ['whom to ask when there is no text', 'Something else', 'Dairy allergy, something else, ask Client what it is'],
])('something else: %s', async (_, answer_label, limits) => {
  (api.get as jest.Mock).mockResolvedValue({ data: {
    version: 'v1', revision: 1, revision_cause: 'submit', submitted_at: null, saved_at: '2026-12-01T00:00:00.000Z', consent: { version: null, agreed_at: null },
    chapters: [{ key: 'nutrition', title: 'Nutrition', answers: [{ screen: 'N2', question: 'q', answer_label }] }], screening: { any_yes: false, items: [] },
  } });
  const says = await file({ ...SIGNED_UP, dietary_restrictions: ['dairy', 'other'] });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  expect(says()[0]).toBe(limits);
  expect(api.get).toHaveBeenLastCalledWith('/coach/clients/client-1/consultation');
});

it('a read without an answer: never None. First nothing is known, and a list read before stays, marked', async () => {
  jest.spyOn(console, 'error').mockImplementation(noop);
  read.mockRejectedValueOnce(new Error('Network Error'));
  const view = await render(<File />);
  await act(async () => undefined);
  const says = () => view.getByTestId('Food limits').props.children;
  expect(says()).toBe('Could not be read');
  answers(SIGNED_UP); await act(async () => again());
  expect(says()).toBe('Dairy allergy');
  read.mockRejectedValueOnce(new Error('Network Error')); await act(async () => again());
  expect(says()).toBe('Dairy allergy. This may be out of date.');
  answers({ ...SIGNED_UP, dietary_restrictions: undefined }); await act(async () => again());
  read.mockRejectedValueOnce(new Error('Network Error')); await act(async () => again());
  expect(says()).toBe('Could not be read');
  answers(SIGNED_UP); await act(async () => again());
  expect(says()).toBe('Dairy allergy');
});
