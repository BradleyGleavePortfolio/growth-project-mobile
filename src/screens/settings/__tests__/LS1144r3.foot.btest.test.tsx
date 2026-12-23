/**
 * Review LS round 3 of growth-project-mobile#1144: the one pinned foot of these pages (Delete account, scheduled) under the
 * app's own offline band and without it, laid out by the phone's own engine (src/testSupport/phoneScreen.ts of
 * growth-project-mobile#1175), with the app's own icons.
 */
import React from 'react';
import { writeFileSync } from 'fs';
import { Alert, Dimensions, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import OfflineBanner from '../../../components/OfflineBanner';
import { deletionApi } from '../../../services/api';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import DeleteAccountScreen from '../DeleteAccountScreen';

let mockTabs = true; let mockOnline = true; let mockRole = 'student';
const mockNavigation = {
  goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined, getState: () => ({ type: 'stack' }),
  getParent: () => (mockTabs ? { getState: () => ({ type: 'tab' }), getParent: () => undefined } : undefined),
};
jest.mock('@react-navigation/native', () => ({ NavigationContext: require('react').createContext(null), useNavigation: () => mockNavigation, useFocusEffect: () => undefined }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u', email: 'alex@example.com', role: mockRole }) }));
jest.mock('../../../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => mockOnline }));
jest.mock('../../../lib/userCache', () => ({ ...jest.requireActual('../../../lib/userCache'), readUserCacheSync: () => ({ role: mockRole }) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../../utils/appleAuth', () => ({ isAppleAuthAvailable: jest.fn(async () => true), reauthenticateWithApple: jest.fn() }));
jest.mock('../../../utils/googleReauth', () => ({ reauthenticateWithGoogle: jest.fn() }));
jest.mock('../../../utils/authProviders', () => ({ getSignInProviders: jest.fn(async () => ['email', 'apple']) }));
let mockStatus: Record<string, unknown> = {};
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: jest.fn(), post: jest.fn() }, isAccountDeletedError: () => false,
  deletionApi: { getDeletionStatus: jest.fn(async () => ({ data: mockStatus })), cancelDeletion: jest.fn() },
}));

const answered = (status: number, data: object = { request_id: '3f2b8c1e-0000' }) => ({ isAxiosError: true, message: 'no', response: { status, data } });
const ANSWERS: Array<[string, unknown]> = [
  ['none', null], ['no signal', { isAxiosError: true, message: 'Network Error' }], ['429', answered(429)],
  ['401 ended', answered(401, { message: 'Invalid or expired token' })], ['409', answered(409)],
  ['500', answered(500)], ['500 widest', answered(500, { request_id: 'mmmmmmmm-0000' })], ['503 no ref', answered(503, {})],
];
/** width, height, top, bottom */
const PHONES = [[320, 568, 20, 0], [360, 640, 24, 0], [360, 640, 24, 24], [360, 640, 24, 48], [375, 667, 20, 0], [375, 812, 50, 34], [390, 844, 47, 34], [412, 732, 24, 48], [430, 932, 59, 34]] as const;
const TEXT = [0.85, 1, 1.15, 1.3, 1.5, 1.7, 2, 2.35, 3.1];
const SHARE = Number(process.env.LS_SHARE ?? 0.28);

it('both buttons are whole and the answer begins in sight and scrolls, in every case', async () => {
  const rows: string[] = ['who|tabs|band|phone|text|answer|areaTop|edge|page|footTop|answerShown|answerNeeds|keepEnd|signEnd|low'];
  const bad: string[] = [];
  const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  for (mockRole of ['student', 'coach']) for (mockTabs of [true, false]) for (mockOnline of [true, false]) for (const [w, h, top, bottom] of PHONES) for (const t of TEXT) {
    if (mockRole === 'coach' && mockOnline) continue; // the band alone tells the two apart
    mockStatus = { state: 'confirmed', grace_days: 14, purge_after: '2027-09-28T12:00:00Z', cancellable: true };
    const size = { width: w, height: h, scale: 3, fontScale: t };
    Dimensions.set({ window: size, screen: size });
    const ui = await render(
      <View style={{ flex: 1 }}>
        <SafeAreaInsetsContext.Provider value={{ top, bottom, left: 0, right: 0 }}><OfflineBanner /></SafeAreaInsetsContext.Provider>
        <View testID="area" style={{ flex: 1 }}><SafeAreaInsetsContext.Provider value={{ top: mockOnline ? top : 0, bottom, left: 0, right: 0 }}><DeleteAccountScreen navigation={mockNavigation as never} /></SafeAreaInsetsContext.Provider></View>
      </View>,
    );
    await act(async () => { await new Promise((r) => setTimeout(r, 2)); });
    const bar = mockRole === 'coach' ? 60 : 64;
    const edge = h - (mockTabs ? bar + bottom : 0);
    const low = edge - (mockTabs ? 0 : bottom);
    for (const [why, refusal] of ANSWERS) {
      if (refusal) {
        jest.mocked(deletionApi.cancelDeletion).mockRejectedValue(refusal); ask.mockClear();
        await act(async () => { fireEvent.press(ui.getByTestId('keep-account-button')); });
        await act(async () => { await ask.mock.calls[0][2]?.[1].onPress?.(); });
      }
      const all = onPhone([ui.toJSON() as unknown as Part], { width: w, height: edge, fontScale: t });
      const id = (x: string) => all.find((p) => p.part.props.testID === x) as Placed;
      const end = (p: Placed) => p.y + p.height;
      const [foot, page, keep, sign] = ['delete-account-footer', 'delete-account-scroll', 'keep-account-button', 'sign-out-button'].map(id);
      const answer = all.find((p) => p.part.type === 'Text' && p.part.props.accessibilityLiveRegion === 'assertive');
      const from = all.indexOf(foot);
      const area = all.find((p, i) => i > from && /ScrollView$/.test(p.part.type));
      const inner = area ? all[all.indexOf(area) + 1] : undefined;
      const at = `${mockRole} ${mockTabs ? 'tabs' : 'no tabs'} ${mockOnline ? 'online' : 'band'} ${w}x${h}/${bottom} ${Math.round(t * 100)} ${why}`;
      const say = (x: string) => bad.push(`${at}: ${x}`);
      if (end(keep) > low + 0.4) say(`Keep my account ends ${end(keep)} of ${low}`);
      if (end(sign) > low + 0.4) say(`Sign out ends ${end(sign)} of ${low}`);
      if (keep.height < 44 || sign.height < 44) say('a small button');
      if (end(keep) > sign.y + 0.4) say('the buttons overlap');
      if (page.height < 1) say(`page ${page.height}`);
      if (refusal) {
        if (!answer || !area || !inner) say('no answer in a scroll');
        else {
          if (answer.y < area.y - 0.4 || answer.y + 24 * t > end(area) + 0.4) say(`first line ${answer.y} + ${24 * t} in ${area.y} to ${end(area)}`);
          if (end(area) > keep.y + 0.4) say('the answer runs into the button');
          if (area.height > SHARE * h + 0.4) say(`the answer takes ${area.height}`);
          if (inner.height > area.height + 0.4 && Math.round(area.height) < Math.floor(SHARE * h) - 1) say('cut short of its share');
        }
      }
      const r = Math.round;
      rows.push([mockRole, mockTabs, mockOnline ? 'no band' : 'band', `${w}x${h}/${bottom}`, r(t * 100), why, r(id('area').y), edge, r(page.height), r(foot.y), area ? r(area.height) : '-', inner ? r(inner.height) : '-', r(end(keep)), r(end(sign)), low].join('|'));
    }
    await ui.unmount();
  }
  if (process.env.LS_OUT) writeFileSync(process.env.LS_OUT, `${rows.join('\n')}\n`);
  expect({ cases: rows.length - 1, bad: bad.slice(0, 40), n: bad.length }).toEqual({ cases: 3888, bad: [], n: 0 });
}, 1800000);
