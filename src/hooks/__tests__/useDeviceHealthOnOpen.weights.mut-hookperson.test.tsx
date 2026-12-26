(globalThis as unknown as { MUT?: string }).MUT = 'hookperson';
/** HEALTH-WEIGHT-GONE-M, point 6: Home reads the pages again when weights followed Apple Health, also when nothing was added. */
import React from 'react';
import { render, waitFor } from '@testing-library/react-native';

const mockInvalidate = jest.fn();
jest.mock('../useWearableConnections', () => ({ useInvalidateWearableConnections: () => mockInvalidate }));
const mockRefresh = jest.fn();
jest.mock('../../services/health/onDeviceSync', () => ({
  deviceSourceForPlatform: () => 'APPLE_HEALTHKIT',
  refreshOnDevice: (...a: unknown[]) => mockRefresh(...a),
}));
let mockGeneration = 1;
jest.mock('../../services/health/sessionFence', () => ({ currentAuthGeneration: () => mockGeneration }));

import { useDeviceHealthOnOpen } from '../useDeviceHealthOnOpen';

const CONNECTED = [{ id: 'conn-1', provider: 'APPLE_HEALTHKIT' as const, status: 'connected' as const }];
function Home() {
  useDeviceHealthOnOpen(CONNECTED);
  return null;
}
const outcome = (over: object) => ({ kind: 'imported', source: 'APPLE_HEALTHKIT', connectionId: 'conn-1', postedCount: 0, complete: true, ...over });
const settled = async () => {
  await waitFor(() => expect(mockRefresh).toHaveBeenCalledTimes(1));
  await Promise.resolve();
  await Promise.resolve();
};

beforeEach(() => {
  jest.clearAllMocks();
  mockGeneration = 1;
});

it('6. a removal alone: the pages are read again', async () => {
  mockRefresh.mockResolvedValue(outcome({ weightsChanged: true }));
  await render(<Home />);
  await settled();
  expect(mockInvalidate).toHaveBeenCalledTimes(1);
});

it('6. nothing added and nothing removed: they are not', async () => {
  mockRefresh.mockResolvedValue(outcome({}));
  await render(<Home />);
  await settled();
  expect(mockInvalidate).not.toHaveBeenCalled();
});

it('6. another account meanwhile: they are not', async () => {
  mockRefresh.mockImplementation(async () => {
    mockGeneration = 2;
    return outcome({ weightsChanged: true });
  });
  await render(<Home />);
  await settled();
  expect(mockInvalidate).not.toHaveBeenCalled();
});
