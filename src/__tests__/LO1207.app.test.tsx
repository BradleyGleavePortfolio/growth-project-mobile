/* LO lens, growth-project-mobile#1207 round 1. Throwaway: never merge. What else the start of the app waits for. */
const mockLoad = { fonts: async (): Promise<void> => undefined, db: async (): Promise<void> => undefined, channels: async (): Promise<void> => undefined };
jest.mock('expo-font', () => ({ ...jest.requireActual('expo-font'), loadAsync: () => mockLoad.fonts() }));
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn(async () => true), hideAsync: jest.fn(async () => undefined) }));
jest.mock('react-native-safe-area-context', () => ({ ...jest.requireActual('react-native-safe-area-context'), SafeAreaProvider: ({ children }: { children: unknown }) => children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('posthog-react-native', () => ({ PostHogProvider: ({ children }: { children: unknown }) => children }));
jest.mock('../navigation/RootNavigator', () => { const React = jest.requireActual('react'); const { Text } = jest.requireActual('react-native'); return { __esModule: true, default: () => React.createElement(Text, { testID: 'root' }, 'root') }; });
jest.mock('../theme/ThemeProvider', () => ({ ...jest.requireActual('../theme/ThemeProvider'), ThemeProvider: ({ children }: { children: unknown }) => children }));
jest.mock('../components/BiometricUnlockGate', () => ({ __esModule: true, default: ({ children }: { children: unknown }) => children }));
jest.mock('../services/sentry', () => ({ initSentry: jest.fn(), wrap: (c: unknown) => c, captureError: jest.fn() }));
jest.mock('../services/otaUpdateTags', () => ({ reportOtaUpdateLaunch: jest.fn() }));
jest.mock('../services/pushNotifications', () => ({ registerForPushNotifications: jest.fn(async () => ({})), installForegroundHandler: jest.fn(), installNotificationResponseHandler: jest.fn(() => () => undefined) }));
jest.mock('../services/timezoneSync', () => ({ installTimezoneResyncOnForeground: jest.fn(() => () => undefined), syncDeviceTimezone: jest.fn(async () => undefined) }));
jest.mock('../services/pushTapRouter', () => ({ routePushTap: jest.fn() }));
jest.mock('../services/api', () => ({ __esModule: true, default: {}, usersApi: {} }));
jest.mock('../services/secureStorage', () => ({ secureStorage: { getItem: jest.fn(async () => null) } }));
jest.mock('../db/database', () => ({ initDatabase: () => mockLoad.db() }));
jest.mock('../notifications/push-channels', () => ({ registerPushChannels: () => mockLoad.channels() }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../services/appLifecycleEvents', () => ({ installBackgroundedEvent: jest.fn(() => () => undefined), trackInstallOrUpdate: jest.fn(async () => undefined) }));
jest.mock('../screenshots', () => ({ installAxiosMockAdapter: jest.fn(), isScreenshotMode: () => false, seedDemoUser: jest.fn(), ScreenshotNavigator: () => null }));

import React from 'react';
import { act, cleanup, render } from '@testing-library/react-native';
import * as SplashScreen from 'expo-splash-screen';
import App from '../../App';

const no = async () => { throw new Error('no'); };
const never = () => new Promise<void>(() => undefined);
const well = async () => undefined;
const lines: string[] = [];
afterAll(() => { process.stdout.write(`${lines.join('\n')}\n`); });
afterEach(async () => { await cleanup(); jest.useRealTimers(); });
it.each<[string, Partial<typeof mockLoad>]>([
  ['all is well', {}], ['one font fails', { fonts: no }], ['the fonts never answer', { fonts: never }],
  ['the database fails', { db: no }], ['the database never answers', { db: never }],
  ['the notification channels fail', { channels: no }], ['the notification channels never answer', { channels: never }],
])('%s', async (what, change) => {
  Object.assign(mockLoad, { fonts: well, db: well, channels: well }, change);
  (SplashScreen.hideAsync as jest.Mock).mockClear();
  jest.useFakeTimers();
  const r = await render(<App />);
  for (let i = 0; i < 240; i += 1) await act(async () => { await jest.advanceTimersByTimeAsync(250); });
  lines.push(`LOOUT app | ${what} | after 60 s: ${r.queryByTestId('root') ? 'open' : r.toJSON() === null ? 'nothing drawn' : r.queryByText('TGP Fitness') ? 'the opening mark' : r.queryByTestId('error-boundary') ? 'the error page' : 'other ' + JSON.stringify(r.toJSON()).slice(0, 200)} | the phone's opening picture taken away: ${(SplashScreen.hideAsync as jest.Mock).mock.calls.length > 0}`);
  if (what === 'all is well') expect(r.queryByTestId('root')).not.toBeNull();
});
