/**
 * GOOGLE-FOLLOWUP-M (#ALM-E135): the wearables connect window (cloud providers
 * such as Oura) opens with WebBrowser.openAuthSessionAsync, Apple's secure
 * sign-in window on iPhone. preferEphemeralSession: true keeps Apple's
 * "Wants to Use ... to Sign In" box from showing before the provider's page.
 * The return still comes by redirect URL (the server callback's ticket).
 *
 *  t5  the connect window passes { preferEphemeralSession: true }.
 *  t7  its URL and redirect are unchanged.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const mockStartOauthMutateAsync = jest.fn();
const mockInvalidate = jest.fn();
jest.mock('../../../../hooks/useWearableConnections', () => ({
  useStartOauth: () => ({ mutateAsync: mockStartOauthMutateAsync, isPending: false }),
  useInvalidateWearableConnections: () => mockInvalidate,
}));

const mockOpenAuthSessionAsync = jest.fn();
jest.mock('expo-web-browser', () => ({
  openAuthSessionAsync: (...args: unknown[]) => mockOpenAuthSessionAsync(...args),
}));

jest.mock('../../../../services/health/onDeviceConnect', () => ({
  connectOnDeviceProvider: jest.fn(),
  openHealthConnectPermissions: jest.fn(async () => true),
  openHealthConnectStore: jest.fn(async () => true),
}));
jest.mock('../../../../services/authActions', () => ({ signOut: jest.fn(async () => undefined) }));
jest.mock('../../../../lib/consultation/report', () => ({ reportUnexpected: jest.fn() }));

import ConnectProviderSheet from '../ConnectProviderSheet';

const PROVIDER_URL = 'https://provider.example/oauth';

beforeEach(() => {
  mockStartOauthMutateAsync.mockReset();
  mockInvalidate.mockReset();
  mockOpenAuthSessionAsync.mockReset();
  mockStartOauthMutateAsync.mockResolvedValue({ authorizationUrl: PROVIDER_URL, state: 'csrf-1' });
  mockOpenAuthSessionAsync.mockResolvedValue({ type: 'success' });
});

async function connectOura() {
  const onClose = jest.fn();
  await render(<ConnectProviderSheet provider="OURA" visible onClose={onClose} onConnected={jest.fn()} />);
  await fireEvent.press(screen.getByLabelText('Continue connecting Oura'));
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(mockStartOauthMutateAsync).toHaveBeenCalledWith('OURA');
  expect(mockOpenAuthSessionAsync).toHaveBeenCalledTimes(1);
}

describe('GOOGLE-FOLLOWUP-M: the wearables connect window', () => {
  it('t5 the connect window passes preferEphemeralSession: true', async () => {
    await connectOura();
    expect(mockOpenAuthSessionAsync.mock.calls[0]).toHaveLength(3);
    expect(mockOpenAuthSessionAsync.mock.calls[0][2]).toEqual({ preferEphemeralSession: true });
  });

  it("t7 the connect window's URL and redirect are unchanged", async () => {
    await connectOura();
    expect(mockOpenAuthSessionAsync.mock.calls[0].slice(0, 2)).toEqual([
      PROVIDER_URL,
      'tgp://wearables/connected',
    ]);
  });
});
