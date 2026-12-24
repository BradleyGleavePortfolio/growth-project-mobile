/**
 * growth-project-mobile#1192, LS lens round 1, B2: on an iPhone the pull spinner of Codes and Invites stands under the clock
 * (progressViewOffset), which is where the green top begins while the read runs: the phone holds the page 60 points down
 * and draws the spinner's middle at 30 plus the clock's height. The spinner belongs to the scroll area and lies behind what
 * is in it, unless its layer is raised: React Native takes the layer from the control's zIndex, else 0
 * (RCTPullToRefreshViewComponentView.mm). The Clients page raises it for this (lookup/ClientLookupScreen.tsx, s.spinner).
 */
import React from 'react';
import { RefreshControl, StyleSheet } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import CoachCodesScreen from '../CoachCodesScreen';
import CoachInvitesScreen from '../CoachInvitesScreen.m10';

jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null, useStatusBarBand: () => undefined }));
jest.mock('../../../api/coachCodesApi', () => ({
  ...jest.requireActual('../../../api/coachCodesApi'),
  coachCodesApi: { signups: jest.fn().mockResolvedValue({ by_code: [] }) },
}));
jest.mock('../../../api/invites', () => ({ invitesApi: { listInvites: jest.fn().mockResolvedValue([]) } }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, coachApi: {} }));
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn() }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(), isAvailableAsync: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));

const nav = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true } as never;
const HELD = 60; // the height of UIKit's refresh control: the page rests this far down while it refreshes

type Host = { props: Record<string, unknown>; children?: unknown[] };
const all = (n: unknown): Host[] => (n && typeof n === 'object' ? (Array.isArray(n) ? n.flatMap(all) : [n as Host, ...all((n as Host).children)]) : []);

it.each([
  ['Codes', <CoachCodesScreen key="c" navigation={nav} initial={{ codes: [], tracking_note: '' }} />, 47],
  ['Codes', <CoachCodesScreen key="c" navigation={nav} initial={{ codes: [], tracking_note: '' }} />, 59],
  ['Invites', <CoachInvitesScreen key="i" navigation={nav} />, 47],
  ['Invites', <CoachInvitesScreen key="i" navigation={nav} />, 59],
] as Array<[string, React.ReactElement, number]>)('%s: while a pull reads again on an iPhone the spinner is not behind the green', async (_name, page, top) => {
  const view = await render(<SafeAreaInsetsContext.Provider value={{ top, bottom: 34, left: 0, right: 0 }}>{page}</SafeAreaInsetsContext.Provider>);
  await act(async () => undefined);
  const pull = all(view.toJSON()).map((h) => h.props.refreshControl as React.ReactElement<React.ComponentProps<typeof RefreshControl>> | undefined).find(Boolean)!;
  const middle = HELD / 2 + (pull.props.progressViewOffset ?? 0);
  const raised = Number(StyleSheet.flatten(pull.props.style)?.zIndex ?? 0) > 0;
  expect({ middleOverTheGreenTop: middle > HELD, raised }).toEqual({ middleOverTheGreenTop: true, raised: true });
});
