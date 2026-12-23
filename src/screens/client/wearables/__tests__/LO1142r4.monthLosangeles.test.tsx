/**
 * @jest-environment ./src/__tests__/helpers/lo1142Zone.cjs
 * @jest-environment-options {"zone": "America/Los_Angeles"}
 */
const mockSamples = jest.fn();
jest.mock('../../../../hooks/useWearableSamples', () => ({ useWearableSamples: (o: unknown) => mockSamples(o) }));
jest.mock('../../../../hooks/useWearablePreference', () => ({
  useWearablePreference: () => ({ mutate: jest.fn(), isPending: false }),
  useOptimisticPreferredProvider: () => null,
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true }),
  useRoute: () => ({ params: { metric: 'BODY_WEIGHT_KG', bucket: 'HEALTH_FITNESS' } }),
}));
jest.mock('../components/useReduceMotion', () => ({ useReduceMotion: () => true }));

import { months } from './lo1142r4Month';

jest.setTimeout(600000);
months('America/Los_Angeles', mockSamples);
