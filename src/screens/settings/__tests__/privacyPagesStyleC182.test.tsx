/**
 * PRIVACY-C-M (owner #ALM-E182): Trust & Privacy, Delete account, Request my data, Coach sharing, Blocked users and
 * Support in the green Style C (MOCKUP3/C9/style-c C_privacy, C_delete, C_delete_auth, C_delete_done, C_export, C_coach,
 * C_help on the You page's masthead). The look only: what each control does and says is held by the suites that were here before.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { StatusBarBand } from '../../../components/StatusBarBand';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import { colors, gold, layout, lightTokens, radius, schemeCard } from '../../../theme/tokens';
import TrustCenterScreen from '../../TrustCenterScreen';
import BlockedUsersScreen from '../BlockedUsersScreen';
import CoachSharingScreen from '../CoachSharingScreen';
import DataExportScreen from '../DataExportScreen';
import DeleteAccountScreen, { PERMANENTLY_DELETED } from '../DeleteAccountScreen';
import SupportInboxScreen from '../../support/SupportInboxScreen';

const mockGoBack = jest.fn();
/** The stack the page is in, and what holds that stack: the app's tab bar, or nothing in the flows before it. */
let mockTabs = true;
const mockNavigation = { goBack: mockGoBack, navigate: jest.fn(), addListener: () => () => undefined, getState: () => ({ type: 'stack' }),
  getParent: () => (mockTabs ? { getState: () => ({ type: 'tab' }), getParent: () => undefined } : undefined) };
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name, color }: { name: string; color: string }) => require('react').createElement(require('react-native').Text, { testID: `icon-${name}`, style: { color } }),
}));
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext({ goBack: () => mockGoBack() }),
  useNavigation: () => mockNavigation,
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u', email: 'alex@example.com', role: 'student', coach_id: 'c' }) }));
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
  isAccountDeletedError: () => false,
  deletionApi: {
    getDeletionStatus: jest.fn(async () => ({ data: mockDeletion })), issueRecentAuthToken: (...a: unknown[]) => mockIssue(...a),
    requestDeletion: jest.fn(async () => ({ data: mockScheduled })), cancelDeletion: jest.fn(async () => { throw new Error('off'); }),
  },
}));
let mockSupport = 'opened';
let mockFontScale = 1;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ width: 390, height: 844, scale: 3, fontScale: mockFontScale }) }));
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

const PAGES: Record<string, { back: string; el: () => React.ReactElement }> = {
  'Trust & Privacy': { back: 'Go back', el: () => <TrustCenterScreen navigation={mockNavigation as never} /> },
  'Delete account': { back: 'Go back', el: () => <DeleteAccountScreen navigation={mockNavigation as never} /> },
  'Request my data': { back: 'Go back', el: () => <DataExportScreen /> },
  'Coach sharing': { back: 'Back', el: () => <CoachSharingScreen /> },
  'Blocked users': { back: 'Go back', el: () => <BlockedUsersScreen /> },
  Support: { back: 'Go back', el: () => <SupportInboxScreen navigation={mockNavigation as never} preSignIn={!mockTabs} /> },
};
const show = async (page: string) => {
  const ui = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>{PAGES[page].el()}<StatusBarBand /></SafeAreaInsetsContext.Provider>,
  );
  await act(async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); });
  return ui;
};
type Node = { props: { style?: unknown; testID?: string }; parent: Node | null };
const flat = (node: unknown) => (StyleSheet.flatten((node as Node).props.style as never) ?? {}) as Record<string, unknown>;
const up = (node: unknown): Node[] => { const p = (node as Node).parent; return p ? [p, ...up(p)] : []; };
const white = (node: unknown) => up(node).map(flat).some((st) => st.backgroundColor === lightTokens.bgSurface && (st.borderRadius === radius.card || st.borderTopLeftRadius === radius.card));
/** The cream card with an edge the words stand in: its edge colour, or null. */
const edge = (node: unknown) => up(node).map(flat).find((st) => st.backgroundColor === schemeCard.backgroundColor && st.borderLeftWidth === 3)?.borderLeftColor ?? null;
const inside = (node: unknown, testID: string) => up(node).some((n) => n.props.testID === testID);
const type = async (ui: Awaited<ReturnType<typeof show>>) => {
  await fireEvent.changeText(ui.getByTestId('confirm-input'), 'DELETE');
  await fireEvent.changeText(ui.getByTestId('password-input'), 'a-password');
};

beforeEach(async () => {
  jest.clearAllMocks();
  mockTabs = true; mockSupport = 'opened'; mockFontScale = 1; mockProviders = ['email']; mockDeletion = OPEN; mockSharing = { kind: 'ok', state: { coachId: 'c' } }; mockExport = async () => null; mockBlocked = [];
  await useBlockedUsersStore.getState().reset();
});

describe.each(Object.keys(PAGES))('%s', (title) => {
  it('has the green top of the You page, a light serif title and its Back, with the light status bar', async () => {
    const ui = await show(title);
    const heading = ui.getByRole('header', { name: title });
    expect(flat(heading)).toMatchObject({ color: lightTokens.textOnAccent, fontSize: 32 });
    expect(flat(heading).fontFamily).toMatch(/^CormorantGaramond/);
    expect(up(heading).map(flat).some((st) => st.backgroundColor === lightTokens.surface.masthead)).toBe(true);
    expect(flat(ui.getByTestId('status-bar-band')).backgroundColor).toBe(lightTokens.surface.masthead);
    await fireEvent.press(ui.getByLabelText(PAGES[title].back));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });
});

it('the pages read every colour from the theme, and no route draws a second bar over the green top', () => {
  const src = path.resolve(__dirname, '../../..');
  for (const f of ['screens/TrustCenterScreen.tsx', 'screens/settings/DeleteAccountScreen.tsx', 'screens/settings/DataExportScreen.tsx',
    'screens/settings/CoachSharingScreen.tsx', 'screens/settings/BlockedUsersScreen.tsx', 'screens/support/SupportInboxScreen.tsx']) {
    const code = fs.readFileSync(path.join(src, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect({ f, own: code.match(/['"`]#[0-9A-Fa-f]{3,8}['"`]|rgba?\(|colors\.error|surface\.sage/) }).toEqual({ f, own: null });
  }
  expect(fs.readFileSync(path.join(src, 'navigation/ClientNavigator.tsx'), 'utf8')).toMatch(/name="CoachSharing" component=\{CoachSharingScreen\} \/>/);
  expect(fs.readFileSync(path.join(src, 'navigation/ProgramsStackNavigator.tsx'), 'utf8')).toMatch(/component=\{SupportInboxScreen\}\s+options=\{\{ headerShown: false \}\}/);
});

describe('Trust & Privacy', () => {
  it('stands in white cards; Delete account reads in ink like the row over it; every link is a full row', async () => {
    const ui = await show('Trust & Privacy');
    for (const words of ['Encryption', 'Request data export', 'Delete account', 'Who can see your data', 'Privacy Policy']) {
      expect({ words, white: white(ui.getByText(words)) }).toEqual({ words, white: true });
    }
    expect(flat(ui.getByText('Delete account'))).toEqual(flat(ui.getByText('Request data export')));
    expect(flat(ui.getByText('Delete account')).color).toBe(lightTokens.textPrimary);
    expect(flat(ui.getByTestId('trust-link-terms')).minHeight).toBe(layout.rowMinHeight);
    expect(flat(ui.getByText('Usually ready to download in about a minute')).color).toBe(colors.graphite);
  });
});

describe('Delete account', () => {
  it('asked: the warning in the cream card with the forest edge, white cards, the lists with a forest dot', async () => {
    const ui = await show('Delete account');
    expect(edge(ui.getByText('Deletion becomes permanent when the 14-day grace period ends.'))).toBe(colors.forest);
    expect(white(ui.getByText(PERMANENTLY_DELETED[0]))).toBe(true);
    expect(flat(ui.getByTestId('confirm-input'))).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderRadius: radius.input });
    expect(flat(ui.getByLabelText('Cancel, go back to Settings'))).toMatchObject({ borderColor: lightTokens.accent, borderWidth: 1, minHeight: layout.buttonHeight });
  });

  it('typed: the delete button is ink, never forest and never red, and the field takes an ink outline', async () => {
    const ui = await show('Delete account');
    await type(ui);
    expect(flat(ui.getByTestId('confirm-button'))).toMatchObject({ backgroundColor: lightTokens.textPrimary, minHeight: layout.buttonHeight, borderRadius: radius.button });
    expect(flat(ui.getByTestId('confirm-input')).borderColor).toBe(lightTokens.textPrimary);
  });

  it('one filled button at most: with no password the first provider is ink, the next is outlined', async () => {
    mockProviders = ['apple', 'google'];
    const ui = await show('Delete account');
    await fireEvent.changeText(ui.getByTestId('confirm-input'), 'DELETE');
    expect(flat(ui.getByTestId('apple-confirm-button')).backgroundColor).toBe(lightTokens.textPrimary);
    expect(flat(ui.getByTestId('google-confirm-button'))).toMatchObject({ borderColor: lightTokens.textPrimary, borderWidth: 1 });
    expect(flat(ui.getByTestId('google-confirm-button')).backgroundColor).toBeUndefined();
  });

  it('failed: what went wrong stands on the warm line with the gold edge, still read out', async () => {
    mockIssue.mockRejectedValue({ response: { status: 401 } });
    const ui = await show('Delete account');
    await type(ui);
    await act(async () => { fireEvent.press(ui.getByTestId('confirm-button')); });
    const why = ui.getByText('That password is not correct. Check it and enter it again.');
    expect(why.props.accessibilityLiveRegion).toBe('assertive');
    expect(edge(why)).toBe(gold[500]);
  });

  it('sent: the page starts at its top again, with the date first in the large serif', async () => {
    mockIssue.mockResolvedValue({ data: { token: 'r' } });
    const ui = await show('Delete account');
    const before = ui.getByTestId('delete-account-scroll');
    await type(ui);
    await act(async () => { fireEvent.press(ui.getByTestId('confirm-button')); });
    expect(edge(ui.getByTestId('deletion-scheduled-banner'))).toBe(colors.forest);
    expect(flat(ui.getByTestId('deletion-date'))).toMatchObject({ fontSize: 44, color: lightTokens.textPrimary });
    expect(ui.getByTestId('delete-account-scroll')).not.toBe(before);
  });

  it('already scheduled: Keep my account is outlined in forest and always in sight at the foot, clear of the phone bar with no tab bar', async () => {
    mockDeletion = mockScheduled;
    const ui = await show('Delete account');
    const keep = ui.getByTestId('keep-account-button');
    expect(flat(keep)).toMatchObject({ borderColor: lightTokens.accent, borderWidth: 1, minHeight: layout.buttonHeight });
    expect(flat(keep).backgroundColor).toBeUndefined();
    for (const node of [keep, ui.getByTestId('sign-out-button')]) expect(inside(node, 'delete-account-footer')).toBe(true);
    expect(flat(ui.getByTestId('delete-account-footer')).paddingBottom).toBe(layout.gutter);
    await ui.unmount();
    mockTabs = false;
    expect(flat((await show('Delete account')).getByTestId('delete-account-footer')).paddingBottom).toBe(34 + layout.footerBottomGap);
  });
});

describe('Request my data', () => {
  it('ready: the cream card with the forest edge, a serif line and the forest Download file with its icon', async () => {
    mockExport = async () => READY;
    const ui = await show('Request my data');
    const ready = ui.getByText('Your file is ready');
    expect(edge(ready)).toBe(colors.forest);
    expect(flat(ready).fontFamily).toMatch(/^CormorantGaramond/);
    expect(flat(ui.getByLabelText('Download file'))).toMatchObject({ backgroundColor: lightTokens.accent, borderRadius: radius.button });
    expect(flat(ui.getByTestId('icon-download-outline')).color).toBe(lightTokens.textOnAccent);
    expect(white(ui.getByText('Meal plans'))).toBe(true);
  });

  it('failed: the same card with the gold edge', async () => {
    mockExport = async () => { throw { isAxiosError: true, message: 'off' }; };
    const ui = await show('Request my data');
    expect(edge(ui.getByLabelText('Check again'))).toBe(gold[500]);
  });
});

describe('Coach sharing', () => {
  it('with a coach: what the coach sees in the cream card, Connected devices as a row of a white card', async () => {
    const ui = await show('Coach sharing');
    expect(edge(ui.getByTestId('coach-sharing-intro'))).toBe(colors.forest);
    expect(white(ui.getByText('Connected devices'))).toBe(true);
    expect(flat(ui.getByTestId('coach-sharing-devices-link')).minHeight).toBe(layout.rowMinHeight);
  });

  it.each([['no coach', { kind: 'no_coach' }, colors.forest], ['not read', { kind: 'error' }, gold[500]]])('%s: one cream card says so', async (_name, read, colour) => {
    mockSharing = read;
    const ui = await show('Coach sharing');
    expect(edge(ui.getByText(/^Coach sharing (applies|could not load)/))).toBe(colour);
  });
});

describe('Blocked users', () => {
  it('two people share one white card with a line between them; Unblock is outlined and 44 high', async () => {
    mockBlocked = TWO;
    const ui = await show('Blocked users');
    const [first, last] = ['Robin Vale', 'Casey Holt'].map((name) => up(ui.getByText(name)).map(flat).find((st) => st.backgroundColor === lightTokens.bgSurface) ?? {});
    expect(first).toMatchObject({ borderTopLeftRadius: radius.card, marginHorizontal: layout.gutter });
    expect(first.borderBottomLeftRadius).toBeUndefined();
    expect(last).toMatchObject({ borderBottomLeftRadius: radius.card });
    expect(flat(ui.getByLabelText('Unblock Robin Vale'))).toMatchObject({ minHeight: layout.touchMin, borderColor: lightTokens.accent, borderRadius: radius.button });
    for (const when of ui.getAllByText(/^Blocked \d/)) expect(flat(when).color).toBe(colors.graphite);
  });

  it('with the largest text Unblock moves under the name, so no name breaks inside a word, and the initials stay in their circle', async () => {
    mockBlocked = TWO; mockFontScale = 2;
    const ui = await show('Blocked users');
    const cells = up(ui.getByText('Robin Vale')).map(flat);
    expect(cells.some((st) => st.flexWrap === 'wrap')).toBe(true);
    expect(cells.some((st) => st.flexBasis === '60%')).toBe(true);
    expect(ui.getByText('RV').props.maxFontSizeMultiplier).toBe(1);
  });

  it('no one blocked: the page says so in serif words on a white card', async () => {
    const ui = await show('Blocked users');
    expect(white(ui.getByText('No blocked users'))).toBe(true);
    expect(flat(ui.getByText('No blocked users')).fontFamily).toMatch(/^CormorantGaramond/);
  });
});

describe('Support', () => {
  it.each([['signed in', true], ['before sign-in, with no tab bar', false]])('%s: the chat on a white card with the one forest button, Report a problem as a row', async (_name, tabs) => {
    mockTabs = tabs;
    const ui = await show('Support');
    expect(white(ui.getByText('Live Support'))).toBe(true);
    expect(flat(ui.getByText('Live Support')).fontFamily).toMatch(/^CormorantGaramond/);
    expect(flat(ui.getByTestId('support-chat-open'))).toMatchObject({ backgroundColor: lightTokens.accent, minHeight: layout.buttonHeight, borderRadius: radius.button });
    expect(white(ui.getByText('Report a problem by email'))).toBe(true);
    expect(flat(ui.getByTestId('support-report-problem')).minHeight).toBe(layout.rowMinHeight);
    expect(flat(ui.getByText(/^Support is separate from Roman/)).color).toBe(colors.graphite);
  });

  it.each([['blocked', 'support-chat-open'], ['unavailable', 'support-email']])('%s: what happened stands on the same card over its button', async (state, action) => {
    mockSupport = state;
    const ui = await show('Support');
    expect(white(ui.getByTestId(`support-chat-${state}`))).toBe(true);
    expect(flat(ui.getByTestId(action)).backgroundColor).toBe(lightTokens.accent);
  });
});
