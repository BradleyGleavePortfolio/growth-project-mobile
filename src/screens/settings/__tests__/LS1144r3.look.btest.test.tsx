/** Review LS round 3 of growth-project-mobile#1144: every box, word, colour and place of the six pages, written out so that two heads can be compared by program. */
import React from 'react';
import { writeFileSync } from 'fs';
import { Alert, AppState, Dimensions, Linking, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import TrustCenterScreen from '../../TrustCenterScreen';
import SupportInboxScreen from '../../support/SupportInboxScreen';
import BlockedUsersScreen from '../BlockedUsersScreen';
import CoachSharingScreen from '../CoachSharingScreen';
import DataExportScreen from '../DataExportScreen';
import DeleteAccountScreen from '../DeleteAccountScreen';

const mockNavigation = {
  goBack: jest.fn(), navigate: jest.fn(), addListener: () => () => undefined, getState: () => ({ type: 'stack' }),
  getParent: () => ({ getState: () => ({ type: 'tab' }), getParent: () => undefined }),
};
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNavigation, useFocusEffect: () => undefined }));
let mockUser: Record<string, unknown> | null = null;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: {} }) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../../utils/appleAuth', () => ({ isAppleAuthAvailable: jest.fn(async () => true), reauthenticateWithApple: jest.fn() }));
jest.mock('../../../utils/googleReauth', () => ({ reauthenticateWithGoogle: jest.fn() }));
let mockProviders: string[] | null = ['email', 'apple'];
jest.mock('../../../utils/authProviders', () => ({ getSignInProviders: jest.fn(async () => mockProviders) }));
let mockAnswer: Record<string, () => unknown> = {};
function mockAsk(name: string) { return async () => mockAnswer[name]?.(); }
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: jest.fn(async () => { throw new Error('off'); }), post: jest.fn() }, isAccountDeletedError: () => false,
  deletionApi: { getDeletionStatus: mockAsk('status'), cancelDeletion: mockAsk('cancel'), issueRecentAuthToken: mockAsk('token'), requestDeletion: mockAsk('delete') },
}));
jest.mock('../../../api/coachSharingApi', () => ({ readCoachSharing: mockAsk('sharing') }));
jest.mock('../../../services/dataExportApi', () => ({ ...jest.requireActual('../../../services/dataExportApi'), dataExportApi: { getStatus: mockAsk('export'), requestExport: mockAsk('request'), createDownloadLink: mockAsk('link') } }));
jest.mock('../../../api/messagesApi', () => ({ messagesModerationApi: { listBlocked: mockAsk('blocked'), unblock: mockAsk('unblock') } }));

const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 5)); });
const http = (status: number, data: object = {}) => ({ isAxiosError: true, message: 'no', response: { status, data } });
const off = { isAxiosError: true, message: 'Network Error' };
const no = (e: unknown) => () => { throw e; };
const never = () => new Promise(() => undefined);
const ALEX = { id: 'u', email: 'alexandra.hale@example.com', role: 'student', coach_id: 'c' };
const scheduled = { state: 'confirmed', grace_days: 14, purge_after: '2027-09-28T12:00:00Z', cancellable: true };
const none = { state: 'none', grace_days: 14 };
const file = { id: 'e', status: 'READY', created_at: '2026-12-22T09:00:00Z', completed_at: '2026-12-22T09:01:00Z', expires_at: '2099-12-29T09:01:00Z', file_size_bytes: 4200000, download_token: 't', download_available: true, next_request_at: null };
const people = [{ blockedId: 'b1', displayName: 'Robin Vale', blockedAt: '2026-10-28T10:00:00Z' }, { blockedId: 'b2', displayName: 'Maximiliana Featherstonehaugh', blockedAt: '2026-11-23T10:00:00Z' }];
type Ui = Awaited<ReturnType<typeof render>>;
const keep = (e: unknown) => async (ui: Ui) => {
  mockAnswer.cancel = no(e);
  await act(async () => { fireEvent.press(ui.getByTestId('keep-account-button')); });
  await act(async () => { await (Alert.alert as jest.Mock).mock.calls.at(-1)[2][1].onPress(); });
};
const send = (e?: unknown) => async (ui: Ui) => {
  mockAnswer.token = () => ({ data: { token: 't' } }); mockAnswer.delete = e ? no(e) : () => ({ data: { ...scheduled, apple_revocation: 'failed' } });
  await act(async () => { fireEvent.changeText(ui.getByTestId('confirm-input'), 'DELETE'); });
  await act(async () => { fireEvent.changeText(ui.getByTestId('password-input'), 'a-password'); });
  await act(async () => { fireEvent.press(ui.getByTestId('confirm-button')); }); await settle();
};
type State = [string, React.ComponentType<never>, Record<string, () => unknown>, ((ui: Ui) => Promise<void>)?, Record<string, unknown>?];
const D = DeleteAccountScreen as never; const T = TrustCenterScreen as never; const E = DataExportScreen as never; const C = CoachSharingScreen as never; const B = BlockedUsersScreen as never; const S = SupportInboxScreen as never;
const STATES: State[] = [
  ['delete: form', D, { status: () => ({ data: none }) }],
  ['delete: form, typed', D, { status: () => ({ data: none }) }, async (ui) => { await act(async () => { fireEvent.changeText(ui.getByTestId('confirm-input'), 'DELETE'); }); }],
  ['delete: legacy request', D, { status: () => ({ data: { ...none, state: 'requested' } }) }],
  ['delete: form of a coach', D, { status: () => ({ data: none }) }, undefined, { ...ALEX, role: 'coach' }],
  ['delete: loading', D, { status: never }],
  ['delete: status not read', D, { status: no(off) }],
  ['delete: status server problem', D, { status: no(http(500)) }],
  ['delete: completed', D, { status: () => ({ data: { state: 'deleted' } }) }],
  ['delete: refused', D, { status: () => ({ data: none }) }, send(http(500, { request_id: '3f2b8c1e' }))],
  ['delete: sent', D, { status: () => ({ data: none }) }, send()],
  ['scheduled', D, { status: () => ({ data: scheduled }) }],
  ['scheduled, cannot be cancelled', D, { status: () => ({ data: { ...scheduled, cancellable: false } }) }],
  ['scheduled, no date', D, { status: () => ({ data: { ...scheduled, purge_after: null } }) }],
  ['keep: no signal', D, { status: () => ({ data: scheduled }) }, keep(off)],
  ['keep: 429', D, { status: () => ({ data: scheduled }) }, keep(http(429))],
  ['keep: signed out', D, { status: () => ({ data: scheduled }) }, keep(http(401, { message: 'Invalid or expired token' }))],
  ['keep: 409', D, { status: () => ({ data: scheduled }) }, keep(http(409))],
  ['keep: 500', D, { status: () => ({ data: scheduled }) }, keep(http(500, { request_id: '3f2b8c1e' }))],
  ['keep: 500, widest', D, { status: () => ({ data: scheduled }) }, keep(http(500, { request_id: 'mmmmmmmm' }))],
  ['trust: coach', T, { sharing: () => ({ kind: 'ok', state: { coachId: 'c' } }) }],
  ['trust: no coach', T, { sharing: () => ({ kind: 'no_coach' }) }, undefined, { ...ALEX, coach_id: '' }],
  ['trust: not read, coach', T, { sharing: () => ({ kind: 'error' }) }],
  ['trust: not read, none', T, { sharing: () => ({ kind: 'error' }) }, undefined, { ...ALEX, coach_id: '' }],
  ['trust: a coach account', T, { sharing: () => ({ kind: 'error' }) }, undefined, { ...ALEX, role: 'coach', coach_id: '' }],
  ['trust: checking', T, { sharing: never }],
  ['trust: link not opened', T, { sharing: () => ({ kind: 'ok', state: { coachId: 'c' } }) }, async (ui) => { jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no')); jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(false); await act(async () => { fireEvent.press(ui.getByTestId(ui.queryAllByRole('link')[0].props.testID)); }); await settle(); }],
  ['export: none', E, { export: () => null }],
  ['export: running', E, { export: () => ({ ...file, status: 'RUNNING', completed_at: null, download_available: false }) }],
  ['export: ready', E, { export: () => file }],
  ['export: failed', E, { export: () => ({ ...file, status: 'FAILED', download_available: false }) }],
  ['export: not read', E, { export: no(off) }],
  ['export: loading', E, { export: never }],
  ['sharing: coach', C, { sharing: () => ({ kind: 'ok', state: { coachId: 'c' } }) }],
  ['sharing: none', C, { sharing: () => ({ kind: 'no_coach' }) }],
  ['sharing: not read', C, { sharing: () => ({ kind: 'error' }) }],
  ['sharing: loading', C, { sharing: never }],
  ['blocked: two', B, { blocked: () => ({ blocked: people }) }],
  ['blocked: none', B, { blocked: () => ({ blocked: [] }) }],
  ['blocked: not read', B, { blocked: no(off) }],
  ['blocked: loading', B, { blocked: never }],
  ['support', S, {}],
  ['support: before sign-in', S, {}, undefined, {}],
];
const PHONES = [[320, 568, 20, 0], [360, 640, 24, 24], [375, 667, 20, 0], [390, 844, 47, 34]] as const;
const LOOK = ['color', 'backgroundColor', 'borderColor', 'borderLeftColor', 'borderTopColor', 'borderRadius', 'fontFamily', 'fontSize', 'lineHeight', 'opacity', 'textDecorationLine', 'textAlign'];
const said = (n: Part | string): string => (typeof n === 'string' ? n : (n.children ?? []).map(said).join(''));
const seen = (p: Part) => { const st = (StyleSheet.flatten(p.props.style as object) ?? {}) as Record<string, unknown>; return LOOK.map((k) => (st[k] == null ? '' : `${k}=${String(st[k])}`)).filter(Boolean).join(';'); };

it('writes every state out', async () => {
  const out: Record<string, string[]> = {};
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: () => undefined } as never);
  jest.spyOn(Math, 'random').mockReturnValue(0.42);
  jest.spyOn(console, 'error').mockImplementation(() => undefined); jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  for (const fontScale of (process.env.LS_TEXT ?? '1').split(',').map(Number)) for (const [width, height, top, bottom] of PHONES) for (const [name, Page, answers, then, user] of STATES) {
    const size = { width, height, scale: 3, fontScale };
    Dimensions.set({ window: size, screen: size });
    mockUser = user === undefined ? ALEX : 'id' in user ? user : null; mockAnswer = { ...answers };
    await useBlockedUsersStore.getState().reset();
    const P = Page as React.ComponentType<{ navigation: unknown }>;
    const ui = await render(<SafeAreaInsetsContext.Provider value={{ top, bottom, left: 0, right: 0 }}><P navigation={mockNavigation} /></SafeAreaInsetsContext.Provider>);
    await settle();
    if (then) await then(ui);
    const key = `${name} @ ${width}x${height} ${Math.round(fontScale * 100)}`;
    try {
      const all = onPhone([ui.toJSON() as unknown as Part], { width, height: height - 64 - bottom, fontScale, insets: { top, bottom, left: 0, right: 0 } });
      out[key] = all.map((p) => [p.part.type, [p.x, p.y, p.width, p.height].map((n) => Math.round(n * 100) / 100).join(' '), p.part.type === 'Text' ? said(p.part) : '', String(p.part.props.accessibilityLabel ?? ''), seen(p.part)].join(' | '));
    } catch (e) { out[key] = [`STOPPED ${String((e as Error).message).slice(0, 200)}`]; }
    await ui.unmount();
  }
  if (process.env.LS_OUT) writeFileSync(process.env.LS_OUT, JSON.stringify(out, null, 0));
  expect(Object.keys(out).length).toBeGreaterThan(100);
}, 1800000);
