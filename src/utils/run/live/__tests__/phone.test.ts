/** LIVE-RUN: what we ask of the phone, with the two packages stood in for. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { phone } from '../phone';

const mockParts = { here: true };
const mockLocation = {
  Accuracy: { Highest: 5 }, ActivityType: { Fitness: 3 },
  hasServicesEnabledAsync: jest.fn(async () => true),
  getForegroundPermissionsAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  startLocationUpdatesAsync: jest.fn(async () => undefined),
  stopLocationUpdatesAsync: jest.fn(async () => undefined),
  hasStartedLocationUpdatesAsync: jest.fn(async () => true),
};
const mockTasks = { defineTask: jest.fn() };
jest.mock('expo', () => ({ requireOptionalNativeModule: () => (mockParts.here ? {} : null) }));
jest.mock('expo-location', () => mockLocation, { virtual: true });
jest.mock('expo-task-manager', () => mockTasks, { virtual: true });

const YES = { granted: true, status: 'granted', canAskAgain: true };
const NO = { granted: false, status: 'denied', canAskAgain: false };
beforeEach(async () => { mockParts.here = true; jest.clearAllMocks(); await AsyncStorage.clear(); });

it('reads the answers: yes, no, not exact, off, never asked, and a yes that was for one time', async () => {
  const says = async (answer: object) => { mockLocation.getForegroundPermissionsAsync.mockResolvedValueOnce(answer); return phone.look(); };
  expect(await says({ ...NO, status: 'undetermined' })).toBe('ask');
  expect(await says(NO)).toBe('no');
  expect(await says({ ...YES, ios: { accuracy: 'reduced' } })).toBe('rough');
  expect(await says({ ...YES, android: { accuracy: 'coarse' } })).toBe('rough');
  expect(await says({ ...YES, android: { accuracy: 'fine' } })).toBe('yes');
  expect(await says(NO)).toBe('ask');
  mockLocation.hasServicesEnabledAsync.mockResolvedValueOnce(false);
  expect(await phone.look()).toBe('off');
  mockLocation.requestForegroundPermissionsAsync.mockResolvedValueOnce(NO);
  expect(await phone.ask()).toBe('no');
  expect(await says(NO)).toBe('no');
});

it('starts with a point every second, no pause of its own, and a notice without a number', async () => {
  expect(await phone.begin('walk')).toBe(true);
  expect(mockLocation.startLocationUpdatesAsync).toHaveBeenCalledWith('live-run', expect.objectContaining({
    distanceInterval: 0, timeInterval: 1000, pausesUpdatesAutomatically: false, showsBackgroundLocationIndicator: true,
    foregroundService: { notificationTitle: 'TGP is measuring your walk', notificationBody: 'Tap to see how far.', killServiceOnDestroy: false },
  }));
});

it('an app file without the packages: the clock alone, and nothing throws', async () => {
  mockParts.here = false;
  expect(() => phone.listen(async () => undefined)).not.toThrow();
  expect([await phone.look(), await phone.ask(), await phone.begin('run'), await phone.isOn()]).toEqual(['missing', 'missing', false, false]);
  await phone.end();
});

it('a delivery hands over points, and an error in it stays here, without its words', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  const take = jest.fn(async (): Promise<void> => { throw new Error('at 45.123, -30.456'); });
  phone.listen(take);
  const [, task] = mockTasks.defineTask.mock.calls[0];
  const coords = { latitude: 45, longitude: -30, accuracy: 5, speed: -1, altitude: 3, heading: 1, altitudeAccuracy: 1 };
  await expect(task({ data: { locations: [{ coords, timestamp: 9 }] }, error: null })).resolves.toBeUndefined();
  expect(take).toHaveBeenCalledWith([{ latitude: 45, longitude: -30, accuracy: 5, speed: null, at: 9 }]);
  expect(warn.mock.calls.flat().join(' ')).not.toMatch(/45|30/);
});
