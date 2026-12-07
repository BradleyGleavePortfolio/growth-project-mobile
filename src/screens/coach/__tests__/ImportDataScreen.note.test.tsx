/**
 * IMPORT-NOTE-M (#ALM-D84 op 3): with the import switch on, Import my records
 * opens a plain next-update note with its own back control instead of the
 * picker, the login trip and the pairing panel. The note reads no storage,
 * calls no pairing route, opens no link and sends no analytics event.
 *
 * Mocks follow ImportDataScreen.test.tsx (theme, analytics, navigation, roster
 * delta, insets, offer decision) and, for the pending-session case, the flag,
 * API and user mocks of ImportDataScreen.restore.test.tsx. The switch is set
 * here, never read from the env.
 */
import React from 'react';
import { Linking } from 'react-native';
import { render, fireEvent, act, cleanup } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('../../../theme/useTheme', () => ({
  useTheme: () => ({
    colors: {
      background: '#fff', surface: '#f5f5f5', border: '#ddd', primary: '#2c4a36',
      textPrimary: '#111', textSecondary: '#555', textMuted: '#999',
      textOnPrimary: '#fff', info: '#2b6cb0', error: '#c0392b',
      success: '#2e7d32', textTertiary: '#777',
    },
    semanticColors: {
      bgPrimary: '#fff', bgSurface: '#f5f5f5', textPrimary: '#111', textMuted: '#999',
      textOnAccent: '#fff', textOnDisabled: '#999', disabledBg: '#eee',
    },
  }),
}));

const mockTrack = jest.fn();
jest.mock('../../../analytics/posthog.service', () => ({
  track: (...a: unknown[]) => mockTrack(...a),
}));

const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: mockGoBack }),
}));
jest.mock('../../../hooks/useRosterReviewDelta', () => ({
  useRosterReviewDelta: () => ({ delta: 0, refresh: jest.fn() }),
}));
// The real module keeps Screen's SafeAreaInsetsContext (as DataExportScreen.test.tsx
// renders Screen); only the hook the old flow reads is stubbed.
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../../hooks/useImportOfferDecision', () => ({
  useImportOfferDecision: () => ({ status: 'ready', decision: null, recordDecision: jest.fn() }),
}));
jest.mock('../../../api/extensionPairApi', () => ({
  extensionPairApi: { init: jest.fn(), status: jest.fn(), current: jest.fn() },
}));

// The import switch is on for every case here (the state this job changes).
jest.mock('../../../config/featureFlags', () => ({
  get featureFlags() {
    return { extensionImport: true, importReview: false };
  },
}));

let mockUserId: string | null = null;
jest.mock('../../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => (mockUserId ? { id: mockUserId } : null),
}));

import ImportDataScreen from '../ImportDataScreen';
import { extensionPairApi } from '../../../api/extensionPairApi';
import { IMPORT_PAIRING_MIRROR_VERSION, importPairingMirrorKey } from '../../../storage/importPairingMirror';

const TITLE = 'Import your coaching data';
const NOTE = 'Importing from another app arrives in the next update.';

const mockInit = extensionPairApi.init as jest.Mock;
const mockStatus = extensionPairApi.status as jest.Mock;
const mockCurrent = extensionPairApi.current as jest.Mock;

async function seedMirror(userId: string, platformId = 'trainerize', code = '482913') {
  await AsyncStorage.setItem(
    importPairingMirrorKey(userId),
    JSON.stringify({
      version: IMPORT_PAIRING_MIRROR_VERSION,
      userId,
      platformId,
      code,
      expiresAt: '2026-07-27T10:15:00.000Z',
      idempotencyKey: 'seeded-key-0001',
      setupNonce: 'seeded-nonce-0001',
    }),
  );
}

/** Let async identity and storage reads settle without a real clock. */
async function settle() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(0);
  });
}

let canOpen: jest.SpyInstance;
let openUrl: jest.SpyInstance;

beforeEach(async () => {
  await AsyncStorage.clear();
  mockUserId = null;
  mockTrack.mockClear();
  mockGoBack.mockClear();
  mockInit.mockReset();
  mockStatus.mockReset();
  mockCurrent.mockReset();
  mockStatus.mockResolvedValue({ data: { status: 'pending' } });
  mockInit.mockResolvedValue({ data: { pairing_code: '000000', expires_at: 'x' } });
  mockCurrent.mockResolvedValue({ data: {} });
  canOpen = jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(true);
  openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  jest.useFakeTimers();
});

afterEach(async () => {
  jest.clearAllTimers();
  jest.useRealTimers();
  await cleanup();
  jest.restoreAllMocks();
});

describe('Import my records with the import switch on: the next-update note', () => {
  it('N1 shows the title as a header and the next-update note', async () => {
    const screen = await render(<ImportDataScreen />);
    await settle();
    expect(screen.getByRole('header', { name: TITLE })).toBeTruthy();
    expect(screen.getByText(NOTE)).toBeTruthy();
  });

  it('N2 shows no platform picker and no status banner', async () => {
    const screen = await render(<ImportDataScreen />);
    await settle();
    expect(screen.queryByText('Where are your records?')).toBeNull();
    expect(screen.queryByLabelText('Continue')).toBeNull();
    expect(screen.queryByText(/never sees or stores your other platform's password/i)).toBeNull();
    expect(screen.queryByTestId('import-status')).toBeNull();
  });

  it('N3 opens no link on mount', async () => {
    await render(<ImportDataScreen />);
    await settle();
    await settle();
    expect(canOpen).not.toHaveBeenCalled();
    expect(openUrl).not.toHaveBeenCalled();
  });

  it('N4 a pending pairing session for a signed-in coach: no mirror read, no pairing call', async () => {
    await seedMirror('coach-1', 'trainerize', '482913');
    mockUserId = 'coach-1';
    const getItem = jest.spyOn(AsyncStorage, 'getItem');
    const screen = await render(<ImportDataScreen />);
    await settle();
    await settle();
    expect(getItem).not.toHaveBeenCalledWith(importPairingMirrorKey('coach-1'));
    expect(mockInit).not.toHaveBeenCalled();
    expect(mockStatus).not.toHaveBeenCalled();
    expect(mockCurrent).not.toHaveBeenCalled();
    expect(screen.queryByTestId('pairing-waiting')).toBeNull();
    expect(screen.getByText(NOTE)).toBeTruthy();
  });

  it('N5 sends no analytics event', async () => {
    await render(<ImportDataScreen />);
    await settle();
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it('N6 "Go back" goes back once', async () => {
    const screen = await render(<ImportDataScreen />);
    await settle();
    await fireEvent.press(screen.getByLabelText('Go back'));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });
});
