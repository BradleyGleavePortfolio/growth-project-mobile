/**
 * growth-project-mobile#1192, LS lens round 2. Two things no case held:
 * 1. an iPhone's text can be smaller than normal (82 and 88 percent): the filter All keeps 44 to a thumb there too (C1, red
 *    at 24ab542d), and its touch still ends before the next filter;
 * 2. a Turn off that fails on a card far down brings its line into view once, as Rotate, Share and a pull do.
 * Sizes are those of the phone's own layout engine (testSupport/phoneScreen.ts).
 */
import React from 'react';
import { Alert, Dimensions, ScrollView, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { coachCodesApi, type CoachCode } from '../../../api/coachCodesApi';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';

jest.mock('@expo/vector-icons', () => {
  const R = jest.requireActual('react');
  const { View: V } = jest.requireActual('react-native');
  const Ionicons = ({ name, size }: { name: string; size: number }) => R.createElement(V, { testID: `icon-${name}`, style: { width: size, height: size } });
  Ionicons.glyphMap = {};
  return { Ionicons };
});
jest.mock('../../../components/StatusBarBand', () => ({ ForestStatusBar: () => null, useStatusBarBand: () => undefined }));
jest.mock('../../../api/coachCodesApi', () => ({
  ...jest.requireActual('../../../api/coachCodesApi'),
  coachCodesApi: { signups: jest.fn(), revoke: jest.fn() },
}));
jest.mock('../../../api/invites', () => ({ invitesApi: { listInvites: jest.fn().mockResolvedValue([]) } }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: {}, coachApi: {} }));
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn() }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(), isAvailableAsync: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('../../../utils/haptics', () => ({ mediumTap: jest.fn(), successTap: jest.fn(), warningTap: jest.fn() }));

import CoachCodesScreen from '../CoachCodesScreen';
import CoachInvitesScreen from '../CoachInvitesScreen';

jest.setTimeout(300000);
const realWindow = Dimensions.get('window');
const nav = { navigate: jest.fn(), goBack: jest.fn(), canGoBack: () => true, addListener: () => () => undefined } as never;
const show = async (page: React.ReactElement) => {
  const view = await render(<SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 0, left: 0, right: 0 }}>{page}</SafeAreaInsetsContext.Provider>);
  await act(async () => undefined);
  return view;
};
afterEach(() => { jest.restoreAllMocks(); Dimensions.set({ window: realWindow }); });

it.each([320, 375, 390, 430].flatMap((width) => [0.823, 0.882, 0.941].map((fontScale): [number, number] => [width, fontScale])))('on an iPhone %i wide with text at %f of normal every filter of Invites is 44 by 44 to a thumb, and none reaches into the next', async (width, fontScale) => {
  Dimensions.set({ window: { width, height: 844, scale: 3, fontScale } });
  const view = await show(<CoachInvitesScreen navigation={nav} />);
  const tree = view.toJSON() as unknown as Part | Part[];
  const places = onPhone(Array.isArray(tree) ? tree : [tree], { width, height: 844, fontScale });
  const chips = ['all', 'pending', 'accepted', 'expired'].map((f) => {
    const c = places.find((p) => p.part.props.testID === `coach-invites-filter-${f}`)!;
    return { f, x: c.x, y: c.y, height: c.height, end: c.x + c.width + ((c.part.props.hitSlop as { right?: number } | undefined)?.right ?? 0) };
  });
  expect(chips.map((c) => [c.f, Math.round(c.end - c.x) >= 44, Math.round(c.height) >= 44])).toEqual(chips.map((c) => [c.f, true, true]));
  chips.slice(1).forEach((c, i) => { if (c.y === chips[i].y) expect(chips[i].end).toBeLessThanOrEqual(c.x); });
});

it('a Turn off that fails on a card far down brings its line into view, once', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.mocked(coachCodesApi.signups).mockResolvedValue({ timezone: 'UTC', from: '', to: '', total: 0, today: 0, days: [], by_code: [] });
  jest.mocked(coachCodesApi.revoke).mockRejectedValue(Object.assign(new Error('x'), { isAxiosError: true, response: { status: 500, data: {} } }));
  const code = { id: 'row-1', kind: 'invite_code', code: 'TGP-FRNT234', label: 'Front desk', status: 'active', issued_by_user_id: null, join_url: 'https://app.example.test/join/1', qr_payload: 'https://app.example.test/join/1',
    created_at: '2026-10-01T10:00:00Z', expires_at: null, revoked_at: null, max_uses: null, used_count: 0, signups_total: 9, signups_7d: 7, package: null, grant_mode: 'none', rotated_from: null, rotated_to: null } as CoachCode;
  const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
  jest.spyOn(View.prototype, 'measureInWindow').mockImplementation((done) => done(24, -900, 342, 60));
  const view = await show(<CoachCodesScreen navigation={nav} initial={{ codes: [code], tracking_note: '' }} />);
  await fireEvent.press(view.getByTestId('coach-code-revoke-TGP-FRNT234'));
  await act(async () => { await (ask.mock.calls[0][2] as Array<{ text: string; onPress?: () => Promise<void> }>).find((b) => b.text === 'Turn off')!.onPress!(); });
  const stands = (y: number) => fireEvent(view.getByTestId('coach-codes-banner'), 'layout', { nativeEvent: { layout: { x: 24, y, width: 342, height: 60 } } });
  await stands(380);
  await stands(800);
  expect(to).toHaveBeenCalledTimes(1);
});
