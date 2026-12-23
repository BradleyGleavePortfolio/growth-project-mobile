/** Scratch: the foot of Delete account, measured with src/testSupport/phoneScreen.ts (growth-project-mobile#1175). */
import React from 'react';
import { writeFileSync } from 'fs';
import { Alert, Dimensions } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

let mockTabs = true;
const mockNavigation = {
  goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined, getState: () => ({ type: 'stack' }),
  getParent: () => (mockTabs ? { getState: () => ({ type: 'tab' }), getParent: () => undefined } : undefined),
};
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ size, style }: { size: number; style?: unknown }) => require('react').createElement(require('react-native').View, { style: [{ width: size, height: size }, style] }),
}));
jest.mock('@react-navigation/native', () => ({ NavigationContext: require('react').createContext(null), useNavigation: () => mockNavigation, useFocusEffect: () => undefined }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u', email: 'alexandra.hale@example.com', role: 'student' }) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../../utils/appleAuth', () => ({ isAppleAuthAvailable: jest.fn(async () => true), reauthenticateWithApple: jest.fn() }));
jest.mock('../../../utils/googleReauth', () => ({ reauthenticateWithGoogle: jest.fn() }));
jest.mock('../../../utils/authProviders', () => ({ getSignInProviders: jest.fn(async () => ['email', 'apple']) }));
let mockStatus: Record<string, unknown> = {};
let mockRefusal: unknown;
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: jest.fn(), post: jest.fn() }, isAccountDeletedError: () => false,
  deletionApi: { getDeletionStatus: jest.fn(async () => ({ data: mockStatus })), cancelDeletion: () => Promise.reject(mockRefusal) },
}));
import { sides } from './LO1144r2.tree';
import DeleteAccountScreen from '../DeleteAccountScreen';

const answered = (status: number, data: object = { request_id: '3f2b8c1e-0000' }) => ({ isAxiosError: true, message: 'no', response: { status, data } });
const ANSWERS: Array<[string, unknown]> = [
  ['none pressed', null],
  ['no signal', { isAxiosError: true, message: 'Network Error' }],
  ['429', answered(429)], ['401 ended', answered(401, { message: 'Invalid or expired token' })], ['409', answered(409)],
  ['400 nothing pending', answered(400, { message: 'No pending deletion request to cancel', request_id: 'ffffffff-0000' })],
  ['500 with ref', answered(500, { request_id: 'mmmmmmmm-0000' })], ['503 no ref', answered(503, {})],
];
const PHONES = [[320, 568, 20, 0], [360, 640, 24, 24], [360, 640, 24, 48], [375, 667, 20, 0], [390, 844, 47, 34], [412, 732, 24, 24]] as const;
const TEXT = [1, 1.15, 1.3, 1.5, 2, 2.35, 3.1];
const said = (n: Part | string): string => (typeof n === 'string' ? n : (n.children ?? []).map(said).join(''));

it('measures', async () => {
  const rows: string[] = ['tabs|phone|text|answer|edge|pageRoom|answerTop|firstLineEnds|areaH|contentH|keepTop|keepEnd|signEnd|dateTop|dateEnd|footTop|ok'];
  let bad = 0; let n = 0;
  for (const tabs of [true, false]) for (const [w, h, top, bottom] of PHONES) for (const t of TEXT) {
    mockTabs = tabs;
    mockStatus = { state: 'confirmed', grace_days: 14, purge_after: '2027-09-28T12:00:00Z', cancellable: true };
    const size = { width: w, height: h, scale: 3, fontScale: t };
    Dimensions.set({ window: size, screen: size });
    const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const ui = await render(<SafeAreaInsetsContext.Provider value={{ top, bottom, left: 0, right: 0 }}><DeleteAccountScreen navigation={mockNavigation as never} /></SafeAreaInsetsContext.Provider>);
    await act(async () => { await new Promise((r) => setTimeout(r, 2)); });
    const edge = h - (tabs ? 64 + bottom : 0);
    for (const [why, refusal] of ANSWERS) {
      if (refusal) {
        mockRefusal = refusal; ask.mockClear();
        await act(async () => { fireEvent.press(ui.getByTestId('keep-account-button')); });
        await act(async () => { await ask.mock.calls[0][2]?.[1].onPress?.(); });
      }
      const all = onPhone([sides(ui.toJSON() as unknown as Part) as Part], { width: w, height: edge, fontScale: t });
      const id = (x: string) => all.find((p) => p.part.props.testID === x) as Placed;
      const e = (p: Placed) => p.y + p.height;
      const foot = id('delete-account-footer'); const page = id('delete-account-scroll'); const keep = id('keep-account-button'); const sign = id('sign-out-button'); const date = id('deletion-date');
      const area = all.find((p) => /ScrollView/.test(p.part.type) && p.part.props.testID !== 'delete-account-scroll');
      const answer = all.find((p) => p.part.type === 'Text' && p.part.props.accessibilityLiveRegion === 'assertive');
      const line = 20 * t; const first = answer ? answer.y + line : 0;
      const bar = tabs ? 0 : bottom;
      const ok = Math.round(e(keep)) <= edge - bar && Math.round(e(sign)) <= edge - bar && (!refusal || (!!answer && !!area && answer.y >= foot.y && first <= area.y + area.height + 0.5 && area.height <= 0.35 * h + 0.5 && e(area) <= keep.y)) && page.height >= 44;
      n++; if (!ok) bad++;
      const r = Math.round;
      rows.push([tabs ? 'tabs' : 'none', `${w}x${h}/${bottom}`, r(t * 100), why, edge, r(page.height), answer ? r(answer.y) : '-', answer ? r(first) : '-', area ? r(area.height) : '-', answer ? r(answer.height + 24) : '-', r(keep.y), r(e(keep)), r(e(sign)), r(date.y), r(e(date)), r(foot.y), ok ? 'ok' : 'BAD'].join('|'));
    }
    await ui.unmount(); ask.mockRestore();
  }
  writeFileSync(process.env.LO_OUT as string, `${rows.join('\n')}\n${n} cases, ${bad} bad\n`);
}, 600000);
