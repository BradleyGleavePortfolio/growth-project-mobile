/** LS-COACH-REPORTS-M-1: the clock on every colour a page hands to the strip. */
import React from 'react';
import { NativeModules, StyleSheet } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBarBand, STATUS_BAR_BONE, useStatusBarBandWhile } from '../StatusBarBand';
import { forestPop as fp, lightTokens } from '../../theme/tokens';
import { mast } from '../../screens/client/workouts/workoutStyleC';
import { FIELD_TOP } from '../../screens/coach/brief/BriefField';

const M = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } };
const Page = ({ color, over }: { color: string; over?: boolean }) => { useStatusBarBandWhile(color, true, over); return null; };
const now = (v: Awaited<ReturnType<typeof render>>) => [StyleSheet.flatten(v.getByTestId('status-bar-band').props.style).backgroundColor, NativeModules.StatusBarManager.setStyle.mock.lastCall?.[0]];
const App = ({ pages }: { pages: React.ReactNode }) => (<SafeAreaProvider initialMetrics={M}><StatusBar style="dark" />{pages}<StatusBarBand /></SafeAreaProvider>);

it('white is dark, every green and the see-through one stay light', async () => {
  expect(fp.surface).toBe(STATUS_BAR_BONE);
  const greens = { deep: fp.deep, forest: fp.forest, mast: mast.ground, masthead: lightTokens.surface.masthead, forestBand: lightTokens.surface.forestBand, brief: FIELD_TOP, clear: 'transparent' };
  for (const [name, c] of Object.entries(greens)) {
    const v = await render(<App pages={<Page color={c} />} />);
    expect([name, ...now(v)]).toEqual([name, c, 'light-content']);
    await v.unmount();
  }
  const v = await render(<App pages={<Page color={fp.surface} />} />);
  expect(now(v)).toEqual([fp.surface, 'dark-content']);
});
it('green, white over it, green over that, and back again; a page that lies over all keeps its own', async () => {
  const v = await render(<App pages={<Page key="g" color={fp.deep} />} />);
  const show = (...p: React.ReactElement[]) => act(async () => { await v.rerender(<App pages={p} />); });
  await show(<Page key="g" color={fp.deep} />, <Page key="w" color={fp.surface} />);
  expect(now(v)).toEqual([fp.surface, 'dark-content']);
  await show(<Page key="g" color={fp.deep} />, <Page key="w" color={fp.surface} />, <Page key="d" color={fp.deep} />);
  expect(now(v)).toEqual([fp.deep, 'light-content']);
  await show(<Page key="g" color={fp.deep} />, <Page key="w" color={fp.surface} />);
  expect(now(v)).toEqual([fp.surface, 'dark-content']);
  await show(<Page key="g" color={fp.deep} />, <Page key="w" color={fp.surface} />, <Page key="o" color={fp.forest} over />);
  expect(now(v)).toEqual([fp.forest, 'light-content']);
  await show(<Page key="g" color={fp.deep} />);
  expect(now(v)).toEqual([fp.deep, 'light-content']);
});
