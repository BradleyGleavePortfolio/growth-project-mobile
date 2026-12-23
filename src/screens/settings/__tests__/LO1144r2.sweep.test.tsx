/** Scratch: every state of the six pages, laid out by src/testSupport/phoneScreen.ts. */
import React from 'react';
import { AccessibilityInfo, Alert, AppState, Keyboard, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import { messagesModerationApi } from '../../../api/messagesApi';
import { readCoachSharing } from '../../../api/coachSharingApi';
import { dataExportApi } from '../../../services/dataExportApi';
import { colors, gold, layout, lightTokens, radius, schemeCard } from '../../../theme/tokens';
import { HapticService } from '../../../ui/haptics/haptics.service';
import TrustCenterScreen from '../../TrustCenterScreen';
import BlockedUsersScreen from '../BlockedUsersScreen';
import CoachSharingScreen from '../CoachSharingScreen';
import DataExportScreen from '../DataExportScreen';
import DeleteAccountScreen, { PERMANENTLY_DELETED } from '../DeleteAccountScreen';
import SupportInboxScreen from '../../support/SupportInboxScreen';

const mockGoBack = jest.fn();
/** What the page does when it comes back to the front: another tab was open over it. */
const mockOnFocus = new Set<() => unknown>();
/** The stack the page is in, and what holds that stack: the app's tab bar, or nothing in the flows before it. */
let mockTabs = true;
const mockNavigation = { goBack: mockGoBack, navigate: jest.fn(), addListener: (_focus: string, cb: () => unknown) => { mockOnFocus.add(cb); return () => { mockOnFocus.delete(cb); }; }, getState: () => ({ type: 'stack' }),
  getParent: () => (mockTabs ? { getState: () => ({ type: 'tab' }), getParent: () => undefined } : undefined) };
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name, size, style }: { name: string; size: number; style?: unknown }) => require('react').createElement(require('react-native').View, { testID: `icon-${name}`, style: [{ width: size, height: size }, style] }),
}));
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext({ goBack: () => mockGoBack() }),
  useNavigation: () => mockNavigation,
  useFocusEffect: (cb: () => void) => { require('react').useEffect(() => { mockOnFocus.add(cb); const left = cb() as unknown as (() => void) | undefined; return () => { mockOnFocus.delete(cb); left?.(); }; }, [cb]); },
}));
const ALEX = { id: 'u', email: 'alex@example.com', role: 'student', coach_id: 'c' };
let mockUser: typeof ALEX | null = ALEX;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: {} }) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn() }));
jest.mock('../../../services/authActions', () => ({ signOut: jest.fn() }));
jest.mock('../../../utils/appleAuth', () => ({ isAppleAuthAvailable: jest.fn(async () => true), reauthenticateWithApple: jest.fn() }));
jest.mock('../../../utils/googleReauth', () => ({ reauthenticateWithGoogle: jest.fn() }));
let mockProviders: string[] = ['email'];
jest.mock('../../../utils/authProviders', () => ({ getSignInProviders: jest.fn(async () => mockProviders) }));
let mockDeletion: Record<string, unknown> = {};
const mockIssue = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true, default: { get: jest.fn(async () => { throw new Error('off'); }), post: jest.fn() },
  isAccountDeletedError: (e: { gone?: boolean }) => !!e?.gone,
  deletionApi: {
    getDeletionStatus: jest.fn(async () => { if (mockDeletion.throws) throw mockDeletion.throws; return { data: mockDeletion }; }), issueRecentAuthToken: (...a: unknown[]) => mockIssue(...a),
    requestDeletion: jest.fn(async () => ({ data: mockScheduled })), cancelDeletion: jest.fn(async () => { throw { isAxiosError: true, message: 'no', response: { status: 500, data: { request_id: '3f2b8c1e-0000' } } }; }),
  },
}));
let mockSupport = 'opened';
let mockFontScale = 1;
let mockW = 390; let mockH = 844;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ width: mockW, height: mockH, scale: 3, fontScale: mockFontScale }) }));
jest.mock('../../../services/support/crisp.service', () => ({ openSupportChat: () => mockSupport }));
let mockSharing: Record<string, unknown> = {};
jest.mock('../../../api/coachSharingApi', () => ({ readCoachSharing: jest.fn(async () => mockSharing) }));
let mockExport: () => Promise<unknown> = async () => null;
jest.mock('../../../services/dataExportApi', () => ({
  ...jest.requireActual('../../../services/dataExportApi'),
  dataExportApi: { getStatus: () => mockExport(), requestExport: jest.fn(), createDownloadLink: jest.fn() },
}));
let mockBlocked: unknown[] = [];
jest.mock('../../../api/messagesApi', () => ({ messagesModerationApi: { listBlocked: jest.fn(async () => ({ blocked: mockBlocked })), unblock: jest.fn() } }));

const OPEN = { state: 'none', grace_days: 14 };
const mockScheduled = { state: 'confirmed', grace_days: 14, purge_after: '2027-01-05T12:00:00Z', cancellable: true };
const READY = { id: 'e', status: 'READY', created_at: '2026-12-22T09:00:00Z', completed_at: '2026-12-22T09:01:00Z', expires_at: '2026-12-29T09:01:00Z',
  file_size_bytes: 4200000, download_token: 't', download_available: true, next_request_at: '2099-01-01T09:00:00Z' };
const TWO = [{ blockedId: 'b1', displayName: 'Robin Vale', blockedAt: '2026-10-01T10:00:00Z' }, { blockedId: 'b2', displayName: 'Casey Holt', blockedAt: '2026-11-01T10:00:00Z' }];


import { writeFileSync } from 'fs';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';
import { sides } from './LO1144r2.tree';
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 3)); });
type Ui = Awaited<ReturnType<typeof render>>;
const press = async (ui: Ui, id: string) => { const n = ui.queryAllByTestId(id)[0] ?? ui.queryAllByLabelText(id).find((x) => x.props.accessibilityRole === 'button') ?? ui.getByText(id); await fireEvent.press(n); await settle(); };
const no = { isAxiosError: true, message: 'no', response: { status: 500, data: { request_id: '3f2b8c1e-0000' } } };
const LONG = [{ blockedId: 'b1', displayName: 'Robin Vale', blockedAt: '2026-12-23T18:00:00Z' }, { blockedId: 'b2', displayName: 'Maximiliana Featherstonehaugh', blockedAt: '2026-11-21T18:00:00Z' }];
const trust = () => <TrustCenterScreen navigation={mockNavigation as never} />;
const del = () => <DeleteAccountScreen navigation={mockNavigation as never} />;
const sup = () => <SupportInboxScreen navigation={mockNavigation as never} preSignIn={!mockTabs} />;
const typeIn = async (ui: Ui) => { await fireEvent.changeText(ui.getByTestId('confirm-input'), 'DELETE'); if (ui.queryByTestId('password-input')) await fireEvent.changeText(ui.getByTestId('password-input'), 'a-password'); };
const noLink = () => { jest.spyOn(Linking, 'canOpenURL').mockRejectedValue(new Error('no')); jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no')); jest.spyOn(Math, 'random').mockReturnValue(0.42); };
const never = () => new Promise(() => undefined);
const STATES: Array<[string, () => React.ReactElement, () => void, ((ui: Ui) => Promise<unknown>)?]> = [
  ['trust: coach', trust, () => undefined], ['trust: no coach', trust, () => { mockUser = { ...ALEX, coach_id: '' }; mockSharing = { kind: 'no_coach' }; }],
  ['trust: coach account', trust, () => { mockUser = { ...ALEX, role: 'coach' }; }],
  ['trust: link fails', trust, noLink, async (ui) => { await press(ui, 'trust-link-privacy'); }],
  ['trust: link fails, mail fails', trust, noLink, async (ui) => { await press(ui, 'trust-link-privacy'); await press(ui, 'trust-link-failure-email'); }],
  ['delete: loading', del, () => { jest.requireMock('../../../services/api').deletionApi.getDeletionStatus.mockImplementationOnce(never); }],
  ['delete: not read', del, () => { mockDeletion = { throws: no }; }],
  ['delete: form password', del, () => undefined],
  ['delete: form all three', del, () => { mockProviders = ['email', 'apple', 'google']; }],
  ['delete: earlier request', del, () => { mockDeletion = { state: 'requested', grace_days: 14 }; }],
  ['delete: typed', del, () => undefined, typeIn],
  ['delete: refused', del, () => { mockIssue.mockRejectedValue(no); }, async (ui) => { await typeIn(ui); await press(ui, 'confirm-button'); }],
  ['delete: just sent', del, () => { mockIssue.mockResolvedValue({ data: { token: 'r' } }); }, async (ui) => { await typeIn(ui); await press(ui, 'confirm-button'); }],
  ['delete: scheduled', del, () => { mockDeletion = mockScheduled; }],
  ['delete: scheduled, apple', del, () => { mockDeletion = mockScheduled; mockProviders = ['apple']; }],
  ['delete: scheduled, over', del, () => { mockDeletion = { ...mockScheduled, cancellable: false }; }],
  ['delete: scheduled, no date', del, () => { mockDeletion = { ...mockScheduled, purge_after: null }; }],
  ['delete: scheduled, keep refused', del, () => { mockDeletion = mockScheduled; }, async (ui) => { const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); await press(ui, 'keep-account-button'); await act(async () => { await ask.mock.calls[0][2]?.[1].onPress?.(); }); }],
  ['delete: deleted', del, () => { mockDeletion = { state: 'deleted' }; }],
  ['export: loading', () => <DataExportScreen />, () => { mockExport = never as never; }],
  ['export: idle', () => <DataExportScreen />, () => undefined],
  ['export: running', () => <DataExportScreen />, () => { mockExport = async () => ({ ...READY, status: 'RUNNING', download_available: false, download_token: null }); }],
  ['export: ready', () => <DataExportScreen />, () => { mockExport = async () => READY; }],
  ['export: ready again', () => <DataExportScreen />, () => { mockExport = async () => ({ ...READY, next_request_at: '2020-01-01T00:00:00Z' }); }],
  ['export: download refused', () => <DataExportScreen />, () => { mockExport = async () => READY; jest.mocked(dataExportApi.createDownloadLink).mockRejectedValue(no); }, async (ui) => { await press(ui, 'Download file'); }],
  ['export: failed', () => <DataExportScreen />, () => { mockExport = async () => ({ ...READY, status: 'FAILED', download_available: false }); }],
  ['export: not loaded', () => <DataExportScreen />, () => { mockExport = async () => { throw no; }; }],
  ['export: request refused', () => <DataExportScreen />, () => { jest.mocked(dataExportApi.requestExport).mockRejectedValue(no); }, async (ui) => { await press(ui, 'Request my data'); }],
  ['export: file gone', () => <DataExportScreen />, () => { mockExport = async () => READY; jest.mocked(dataExportApi.createDownloadLink).mockRejectedValue({ isAxiosError: true, message: 'x', response: { status: 410, data: { code: 'DATA_EXPORT_FILE_MISSING' } } }); }, async (ui) => { await press(ui, 'Download file'); }],
  ['export: expired', () => <DataExportScreen />, () => { mockExport = async () => READY; jest.mocked(dataExportApi.createDownloadLink).mockRejectedValue({ isAxiosError: true, message: 'x', response: { status: 410, data: { code: 'DATA_EXPORT_EXPIRED' } } }); }, async (ui) => { await press(ui, 'Download file'); }],
  ['sharing: coach', () => <CoachSharingScreen />, () => undefined], ['sharing: no coach', () => <CoachSharingScreen />, () => { mockSharing = { kind: 'no_coach' }; }],
  ['sharing: not loaded', () => <CoachSharingScreen />, () => { mockSharing = { kind: 'error' }; }], ['sharing: loading', () => <CoachSharingScreen />, () => { (readCoachSharing as jest.Mock).mockImplementationOnce(never); }],
  ['blocked: none', () => <BlockedUsersScreen />, () => undefined], ['blocked: two', () => <BlockedUsersScreen />, () => { mockBlocked = LONG; }],
  ['blocked: not loaded', () => <BlockedUsersScreen />, () => { jest.mocked(messagesModerationApi.listBlocked).mockRejectedValueOnce(no); }],
  ['blocked: stale', () => <BlockedUsersScreen />, () => { mockBlocked = LONG; }, async () => { jest.mocked(messagesModerationApi.listBlocked).mockRejectedValueOnce(no); await act(async () => { mockOnFocus.forEach((come) => come()); }); await settle(); }],
  ['support: opened', sup, () => undefined], ['support: before sign-in', sup, () => { mockTabs = false; }], ['support: blocked', sup, () => { mockSupport = 'blocked'; }],
  ['support: unavailable', sup, () => { mockSupport = 'unavailable'; }], ['support: mail fails', sup, noLink, async (ui) => { await press(ui, 'support-report-problem'); }],
];
const PH: Array<[number, number, number, number]> = JSON.parse(process.env.LO_PHONES as string);
const TEXTS: number[] = JSON.parse(process.env.LO_TEXTS as string);
const said = (n: Part | string): string => (typeof n === 'string' ? n : (n.children ?? []).map(said).join(''));
it('sweep', async () => {
  const out: Record<string, unknown> = {};
  for (const [w, h, top, bottom] of PH) for (const t of TEXTS) for (const [name, el, set, then] of STATES) {
    jest.restoreAllMocks(); jest.clearAllMocks(); mockOnFocus.clear();
    mockW = w; mockH = h; mockFontScale = t;
    mockTabs = true; mockSupport = 'opened'; mockUser = ALEX; mockProviders = ['email']; mockDeletion = OPEN; mockSharing = { kind: 'ok', state: { coachId: 'c' } }; mockExport = async () => null; mockBlocked = [];
    await useBlockedUsersStore.getState().reset();
    set();
    const ui = await render(<SafeAreaInsetsContext.Provider value={{ top, bottom, left: 0, right: 0 }}>{el()}</SafeAreaInsetsContext.Provider>);
    await settle();
    if (then) await then(ui);
    const edge = h - (mockTabs ? 64 + bottom : 0);
    const all = onPhone([sides(ui.toJSON() as unknown as Part) as Part], { width: w, height: edge, fontScale: t });
    out[`${name}|${w}x${h}|${t}`] = all.map((p) => { const st = (StyleSheet.flatten(p.part.props.style as object) ?? {}) as Record<string, unknown>; return {
      k: p.part.type, id: p.part.props.testID, label: p.part.props.accessibilityLabel, role: p.part.props.accessibilityRole, press: !!(p.part.props.onClick || p.part.props.onResponderGrant), says: p.part.type === 'Text' || /TextInput/.test(p.part.type) ? said(p.part) || String(p.part.props.value || p.part.props.placeholder || '') : undefined,
      max: p.part.props.maxFontSizeMultiplier, nested: p.part.type === 'Text' ? (p.part.children ?? []).filter((c) => typeof c !== 'string').length : 0,
      x: p.x, y: p.y, w: p.width, h: p.height, st: { bg: st.backgroundColor, c: st.color, ff: st.fontFamily, fs: st.fontSize, lh: st.lineHeight, ls: st.letterSpacing, ta: st.textAlign, tt: st.textTransform, td: st.textDecorationLine, br: st.borderRadius, bw: st.borderWidth, bc: st.borderColor, bl: st.borderLeftColor, pl: st.paddingLeft, op: st.opacity, fv: st.fontVariant, pos: st.position } }; });
    await ui.unmount();
  }
  writeFileSync(process.env.LO_OUT as string, JSON.stringify(out));
}, 900000);
