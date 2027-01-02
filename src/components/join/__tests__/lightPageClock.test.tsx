/**
 * PHONE-LOOKS-3-M: on Android a page sheet is a window of its own from the very top of the phone. It copies the clock's
 * colour once, as it opens (react-native ReactModalHostView.updateSystemAppearance), so over a green page a light page had a
 * light clock that nobody could see: "This package is free", the first page of a new client. The phone's stack of clocks is
 * played here as react-native's StatusBar keeps it: the one that came last counts.
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { Platform, StyleSheet, Text } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

const mockClocks: { style: string }[] = [];
const mockOpened: string[] = [];
jest.mock('expo-status-bar', () => {
  const { useEffect: effect } = jest.requireActual('react');
  return { StatusBar: ({ style }: { style: string }) => {
    effect(() => {
      const one = { style };
      mockClocks.push(one);
      return () => { mockClocks.splice(mockClocks.indexOf(one), 1); };
    }, [style]);
    return null;
  } };
});
jest.mock('react-native/Libraries/Modal/Modal', () => jest.requireActual('react-native/Libraries/Modal/Modal'));
jest.mock('react-native/Libraries/Modal/RCTModalHostViewNativeComponent', () => {
  const { createElement, useEffect: effect } = jest.requireActual('react');
  return { __esModule: true, default: ({ children }: { children: unknown }) => {
    effect(() => { // the phone draws it a frame later, and copies then
      const frame = setTimeout(() => mockOpened.push(mockClocks[mockClocks.length - 1]?.style ?? 'dark'), 16);
      return () => clearTimeout(frame);
    }, []);
    return createElement('window', null, children);
  } };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../screens/join/JoinPackageScreen', () => ({ __esModule: true, default: () => null }));

import { StatusBarBand, useStatusBarBandWhile } from '../../StatusBarBand';
import { showJoin } from '../../../lib/joinPackage';
import ReportMessageSheet from '../../messaging/ReportMessageSheet';
import JoinPackageHost from '../JoinPackageHost';

const INSETS = { top: 40, bottom: 20, left: 0, right: 0 };
const FOREST = '#1F3026';
/** A green page of the app: it takes the strip behind the clock. */
function GreenPage() {
  useStatusBarBandWhile(FOREST, true);
  return <Text>Home</Text>;
}
const app = (page: React.ReactElement) => render(<SafeAreaInsetsContext.Provider value={INSETS}>{page}<StatusBarBand /></SafeAreaInsetsContext.Provider>);
/** Frame after frame, each one drawn at its end. */
const later = async (ms: number) => { for (let t = 0; t < ms; t += 20) await act(async () => { await jest.advanceTimersByTimeAsync(20); }); };

const real = Platform.OS;
beforeEach(() => {
  jest.useFakeTimers();
  mockClocks.length = 0; mockOpened.length = 0;
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
});
afterEach(() => {
  jest.useRealTimers();
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => real });
});

const free = { status: 'granted', package: { id: 'p1', name: 'Strength' } } as never;
const join = () => act(async () => { showJoin(free); });

it.each([
  ['stands already', async () => { await app(<><GreenPage /><JoinPackageHost /></>); await later(200); await join(); }],
  ['comes in the same moment, as right after signing up', async () => { await join(); await app(<><GreenPage /><JoinPackageHost /></>); }],
])('the page of a package has a dark clock when the green page under it %s, and the green page has its light one back', async (_how, open) => {
  await open();
  await later(200);
  expect(mockOpened).toEqual(['dark']);
  expect(StyleSheet.flatten(screen.getByTestId('status-bar-band').props.style).backgroundColor).toBe(FOREST); // the strip stays green
  await screen.rerender(<SafeAreaInsetsContext.Provider value={INSETS}><GreenPage /><StatusBarBand /></SafeAreaInsetsContext.Provider>);
  await later(200);
  expect(mockClocks[mockClocks.length - 1]?.style).toBe('light');
});

it('a message is reported on a light page with a dark clock, and its title starts under the clock', async () => {
  const chat = (visible: boolean) => <><GreenPage /><ReportMessageSheet visible={visible} messagePreview="Hello" onSubmit={async () => undefined} onClose={() => undefined} /></>;
  await app(chat(false));
  await later(200);
  await screen.rerender(<SafeAreaInsetsContext.Provider value={INSETS}>{chat(true)}<StatusBarBand /></SafeAreaInsetsContext.Provider>);
  await later(200);
  expect(mockOpened).toEqual(['dark']);
  expect(StyleSheet.flatten(screen.getByTestId('report-message-page').props.style).paddingTop).toBe(INSETS.top);
});

describe('every page sheet of the app', () => {
  const SRC = path.join(__dirname, '../../..');
  const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const at = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : files(at);
    return /\.tsx$/.test(e.name) && !/\.test\./.test(e.name) ? [at] : [];
  });
  /** Their own top is green, so the light clock is right. */
  const GREEN = ['screens/client/RoutineBuilderScreen.tsx', 'screens/coach/CoachAppointmentTypesScreen.tsx', 'screens/coach/payments/CoachPackageEditScreen.tsx',
    'screens/coach/payments/contents/CheckInAsksSheet.tsx', 'screens/coach/payments/contents/ContentAttachForm.tsx',
    'screens/coach/payments/contents/PushConfirmModal.tsx', 'screens/coach/payments/contents/QuestionSheet.tsx'];
  /** The page that opens it turns the clock dark (HousePackageScreen), the sheet does (ExerciseFindSheet), or nobody can open it in this version. */
  const ELSEWHERE = ['components/PackageSelectionSheet.tsx', 'screens/coach/client-plan/ExerciseFindSheet.tsx',
    'components/BloodworkDisclaimerModal.tsx', 'screens/client/RescheduleSheet.tsx'];

  it('has a green top, or asks for the dark clock first', () => {
    const light = files(SRC).map((file) => ({ file: path.relative(SRC, file).split(path.sep).join('/'), text: fs.readFileSync(file, 'utf8') }))
      .filter(({ file, text }) => /^\s*(<Modal\b.*)?presentationStyle="pageSheet"/m.test(text) && !GREEN.includes(file) && !ELSEWHERE.includes(file));
    expect(light.length).toBe(7);
    expect(light.filter(({ text }) => (text.match(/presentationStyle="pageSheet"/g) ?? []).length !== (text.match(/= useSandSheet\(/g) ?? []).length)
      .map(({ file }) => file)).toEqual([]);
  });
});
