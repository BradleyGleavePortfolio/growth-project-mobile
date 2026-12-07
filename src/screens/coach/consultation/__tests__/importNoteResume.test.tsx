/**
 * IMPORT-NOTE-M (#ALM-D84 op 3): a setup draft saved on K7 reopens on a step
 * the coach can see (K6), and Later on K6 goes straight to K8, never K7.
 * Harness of practiceSteps.test.tsx ("K5-K8 in the flow"); importOn is set
 * here, never read from the env.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach_1' }) }));
const mockInviteLink = jest.fn();
jest.mock('../../../../api/coachSetupApi', () => ({ coachSetupApi: { inviteLink: () => mockInviteLink() } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('../../../../storage/mmkv', () => ({ prefsStorage: { set: jest.fn(async () => undefined) } }));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../../services/api', () => ({ __esModule: true, default: {} }));

import CoachConsultationFlow from '../CoachConsultationFlow';
import { draftKey } from '../../../../lib/coachConsultation/draft';
import type { CoachConsultApi } from '../../../../lib/coachConsultation/api';

const LINK = { code: 'GP-RS7K2Q', url: 'https://app.trygrowthproject.com/join/GP-RS7K2Q' };

async function openDraftOnK7() {
  await AsyncStorage.setItem(
    draftKey('c1'),
    JSON.stringify({ v: 1, step: 'K7', updatedAt: '2026-10-08T20:00:00.000Z', answers: { display_name: 'Jordan Reyes', clients_today: '1_10' } }),
  );
  const api: jest.Mocked<CoachConsultApi> = {
    load: jest.fn().mockResolvedValue(null),
    saveDraft: jest.fn().mockResolvedValue('unavailable'),
    complete: jest.fn().mockResolvedValue(undefined),
  };
  return render(
    <CoachConsultationFlow userId="c1" user={{ name: 'Jordan Reyes' }} api={api} onComplete={jest.fn()} importOn />,
  );
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockInviteLink.mockResolvedValue(LINK);
});

describe('a setup draft saved on K7, import switch on', () => {
  it('R1 a phone draft on K7 opens on K6', async () => {
    const ui = await openDraftOnK7();
    await waitFor(() => expect(ui.getByTestId('coach-step-K6')).toBeTruthy());
    expect(ui.queryByTestId('coach-step-K7')).toBeNull();
  });

  it('R2 Later on K6 then reaches K8, never K7', async () => {
    const ui = await openDraftOnK7();
    await waitFor(() => expect(ui.getByTestId('k6-url')).toBeTruthy());
    await fireEvent.press(ui.getByTestId('k6-later'));
    await waitFor(() => expect(ui.getByTestId('coach-step-K8')).toBeTruthy());
    expect(ui.queryByTestId('coach-step-K7')).toBeNull();
  });
});
