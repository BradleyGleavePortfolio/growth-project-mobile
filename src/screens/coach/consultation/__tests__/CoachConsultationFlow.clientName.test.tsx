/**
 * CLIENT-NAME-M (t2, t3): the coach setup card K1 pre-fills "Your name" from the saved sign-up name (the server's
 * answers for a fresh start, or the cached user). The server saves the email address as the name for a Google or
 * Apple sign-up with no name, and the part before the at sign for an adopted email sign-up; K1's answer then becomes
 * the coach's name. So K1 never pre-fills an address: the field starts empty, as for a coach with no saved name, and
 * Continue waits for a typed name. A real name is unchanged. Harness: CoachConsultationFlow.test.tsx's. Made-up
 * addresses on a reserved example domain.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import CoachConsultationFlow from '../CoachConsultationFlow';
import { draftKey } from '../../../../lib/coachConsultation/draft';
import type { CoachConsultApi } from '../../../../lib/coachConsultation/api';

jest.mock('../../../../services/api', () => ({ __esModule: true, default: {} }));

const EMAIL = 'sam.carter@example.org';
const RELAY = 'x7k2q9@privaterelay.example.org';
type Load = Awaited<ReturnType<CoachConsultApi['load']>>;
const makeApi = (load: Load = null): jest.Mocked<CoachConsultApi> =>
  ({ load: jest.fn().mockResolvedValue(load), saveDraft: jest.fn().mockResolvedValue('unavailable'), complete: jest.fn() }) as unknown as jest.Mocked<CoachConsultApi>;
const fresh = (displayName: string) => ({ status: 'not_started', step: null, updatedAt: null, answers: { display_name: displayName } }) as unknown as Load;

async function k1Name(user: { name?: string; firstName?: string }, api = makeApi()) {
  const utils = await render(<CoachConsultationFlow userId="c1" user={{ email: EMAIL, ...user }} api={api} onComplete={jest.fn()} />);
  await waitFor(() => expect(utils.queryByTestId('coach-consult-loading')).toBeNull());
  const k0 = utils.queryByTestId('coach-consult-K0-cta');
  if (k0) await fireEvent.press(k0);
  const value = utils.getByTestId('coach-consult-K1-name').props.value as string;
  const disabled = utils.getByTestId('coach-consult-K1-cta').props.accessibilityState.disabled as boolean;
  await utils.unmount();
  await AsyncStorage.clear(); // the next case starts with no phone draft
  return { value, disabled };
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('t2: K1 never pre-fills an address as the coach\'s name', () => {
  it.each([
    ['the address', { name: EMAIL }],
    ['the part before the at sign', { name: 'sam.carter' }],
    ['a relay address', { name: RELAY }],
  ])('the cached user\'s saved name is %s: "Your name" starts empty', async (_l, user) => {
    expect(await k1Name(user)).toEqual({ value: '', disabled: true });
  });

  it.each([EMAIL, 'sam.carter', RELAY])('the server\'s fresh-start answers carry "%s": "Your name" starts empty', async (saved) => {
    expect(await k1Name({ name: saved }, makeApi(fresh(saved)))).toEqual({ value: '', disabled: true });
  });

  it('a phone draft that kept an earlier address pre-fill: "Your name" starts empty', async () => {
    await AsyncStorage.setItem(draftKey('c1'), JSON.stringify({ v: 1, step: 'K1', updatedAt: '2026-12-21T20:00:00.000Z', answers: { display_name: EMAIL }, synced: false }));
    expect(await k1Name({ name: EMAIL })).toEqual({ value: '', disabled: true });
  });
});

describe('t3: a real name is unchanged', () => {
  it('pre-fills the saved name from the user or the server', async () => {
    expect(await k1Name({ name: 'Sam Carter' })).toEqual({ value: 'Sam Carter', disabled: false });
    expect(await k1Name({ name: EMAIL }, makeApi(fresh('Sam Carter')))).toEqual({ value: 'Sam Carter', disabled: false });
    expect(await k1Name({})).toEqual({ value: '', disabled: true });
  });
});
