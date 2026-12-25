/**
 * WALK-MENDS-M, 4: no page shows a name of the code on its back button. An iPhone writes the title of the page below beside
 * the arrow, and a page without a title has its route's name there: Program read "ProgramsLibrary", on a white bar.
 * The real ProgramsStackNavigator with a label for every page, and every other native stack of the app by its source.
 */
import React from 'react';
import { Text } from 'react-native';
import { NavigationContainer, StackActions, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { act, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as fs from 'fs';
import * as path from 'path';
import { colors } from '../../theme/tokens';
import { mast } from '../../screens/client/workouts/workoutStyleC';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../config/featureFlags', () => ({ featureFlags: { mealPlansV2: true } }));
const SRC = path.join(__dirname, '..', '..');
for (const [, file] of fs.readFileSync(path.join(SRC, 'navigation', 'ProgramsStackNavigator.tsx'), 'utf8').matchAll(/^import \w+ from "(\.\.\/screens\/[^"]+)"/gm)) {
  jest.doMock(`../${file}`, () => ({ __esModule: true, default: () => <Text>{file}</Text> }));
}
// eslint-disable-next-line @typescript-eslint/no-var-requires
const ProgramsStackNavigator = require('../ProgramsStackNavigator').default;

const ref = createNavigationContainerRef<ParamListBase>();
type Host = { type?: unknown; props: Record<string, unknown>; queryAll: (match: (n: Host) => boolean) => Host[] };
const METRICS = { frame: { x: 0, y: 0, width: 440, height: 956 }, insets: { top: 62, bottom: 34, left: 0, right: 0 } };
const mount = () => render(<SafeAreaProvider initialMetrics={METRICS}><NavigationContainer ref={ref}><ProgramsStackNavigator /></NavigationContainer></SafeAreaProvider>);
/** What the native stack hands the phone for the bar of the page in front. */
function bar(view: Awaited<ReturnType<typeof mount>>): Record<string, unknown> {
  const root = view.root as unknown as Host;
  const [page] = [root, ...root.queryAll(() => true)].filter((n) => n.props?.screenId === ref.getCurrentRoute()?.key);
  return page.queryAll((n) => String(n.type) === 'RNSScreenStackHeaderConfig')[0].props;
}
const push = (name: string) => act(async () => { ref.dispatch(StackActions.push(name, {})); });

const PAPER = { backTitle: 'Back', hidden: false, backgroundColor: colors.bone, color: colors.ink, titleColor: colors.ink, hideShadow: true, titleFontFamily: 'Inter_600SemiBold', titleFontSize: 17 };
const FOREST = { ...PAPER, backgroundColor: mast.ground, color: mast.ink, titleColor: mast.ink };
it.each([
  ['ProgramEditor', 'Program', FOREST], // COACH-PROGRAMS-2-C-M: these two stand on the green too
  ['ProgramForm', 'New program', FOREST],
  ['ProgramDayPicker', 'Fill day', PAPER],
  ['ProgramAssign', 'Assign program', FOREST],
  ['ProgramPackages', 'Add to package', PAPER],
  ['ProgramHistory', 'History and clients', PAPER],
])('%s from the list: "%s", Back, and the page\'s own ground under its ink', async (page, title, look) => {
  const view = await mount();
  await push(page);
  expect(bar(view)).toMatchObject({ title, ...look });
});

it('the Program page reads Back wherever the coach came from: from a client, over a pushed copy, and again after Assign', async () => {
  const view = await mount();
  await push('CoachWorkoutBuilder');
  await push('ProgramEditor');
  expect(bar(view)).toMatchObject({ title: 'Program', ...FOREST });
  await push('ProgramEditor');
  await push('ProgramAssign');
  expect(bar(view)).toMatchObject(FOREST);
  await act(async () => { ref.goBack(); });
  expect(ref.getCurrentRoute()?.name).toBe('ProgramEditor');
  expect(bar(view)).toMatchObject({ title: 'Program', ...FOREST });
});

/** Every native stack of the app: [where, its own options, its pages], as the source has them. */
const stacks = (fs.readdirSync(SRC, { recursive: true, encoding: 'utf8' }) as string[])
  .filter((f) => f.endsWith('.tsx') && !f.includes('__tests__'))
  .map((f) => [f, fs.readFileSync(path.join(SRC, f), 'utf8').replace(/\{\/\*[\s\S]*?\*\/\}|^\s*\/\/.*$/gm, '')] as const)
  .filter(([, text]) => text.includes('createNativeStackNavigator'))
  .flatMap(([f, text]) => [...text.matchAll(/<(\w+)\.Navigator\b([\s\S]*?)<\/\1\.Navigator>/g)].map(([, name, body]) => {
    // A group of pages without the phone's bar has no Back of the phone either.
    const [own, ...pages] = body.replace(/<(\w+)\.Group screenOptions=\{\{ headerShown: false \}\}>[\s\S]*?<\/\1\.Group>/g, '').split(/<\w+\.Screen\b/);
    return [`${f} ${name}`, own, pages] as [string, string, string[]];
  }))
  .filter(([where]) => !/ Tab$/.test(where));

it('the search finds the stacks it is meant to read', () => {
  expect(stacks.length).toBeGreaterThanOrEqual(15);
  expect(stacks.map(([where]) => where)).toContain('navigation/ProgramsStackNavigator.tsx Stack');
});

it.each(stacks)('%s: a page with the phone\'s own bar has a word for Back that is no route name', (_where, own, pages) => {
  // An empty title in the stack's own options leaves the arrow alone with the phone's own "Back".
  if (/title: ''|headerBackTitle/.test(own)) return;
  const shown = /headerShown: false/.test(own) ? /headerShown: true|options=\{header\(/ : /^(?![\s\S]*headerShown: false)/;
  const bare = pages.filter((page) => shown.test(page) && !/headerBackTitle|options=\{header\(/.test(page));
  expect(bare.map((page) => /name=["'](\w+)["']/.exec(page)?.[1])).toEqual([]);
});
