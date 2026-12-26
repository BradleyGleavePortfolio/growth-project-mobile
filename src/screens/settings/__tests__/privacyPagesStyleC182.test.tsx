/**
 * PRIVACY-C-M (owner #ALM-E182): Trust & Privacy, Delete account, Request my data, Coach sharing, Blocked users and
 * Support in the green Style C (MOCKUP3/C9/style-c C_privacy, C_delete, C_delete_auth, C_delete_done, C_export, C_coach,
 * C_help on the You page's masthead). What each control does and says is held by the suites that were here before; here are
 * the look, and what it must not cost: a press shows its answer without a scroll, a second tap presses nothing that came up
 * under the finger, and a page that says "nothing yet" reads again when it comes back to the front.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { AccessibilityInfo, Alert, AppState, Keyboard, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { StatusBarBand } from '../../../components/StatusBarBand';
import { useBlockedUsersStore } from '../../../store/blockedUsersStore';
import { messagesModerationApi } from '../../../api/messagesApi';
import { readCoachSharing } from '../../../api/coachSharingApi';
import { dataExportApi } from '../../../services/dataExportApi';
import { colors, gold, layout, lightTokens, radius, schemeCard } from '../../../theme/tokens';
import { clearUserCache, patchUserCache, setUserCache } from '../../../lib/userCache';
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
  Ionicons: ({ name, color }: { name: string; color: string }) => require('react').createElement(require('react-native').Text, { testID: `icon-${name}`, style: { color } }),
}));
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext({ goBack: () => mockGoBack() }),
  useNavigation: () => mockNavigation,
  useFocusEffect: (cb: () => void) => { require('react').useEffect(() => { mockOnFocus.add(cb); const left = cb() as unknown as (() => void) | undefined; return () => { mockOnFocus.delete(cb); left?.(); }; }, [cb]); },
}));
const ALEX = { id: 'u', email: 'alex@example.com', role: 'student', coach_id: 'c' };
let mockUser: typeof ALEX | null = ALEX;
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: {}, data: { flags: { roman_crisis_alert: false } } }) }));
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
  mockTabs = true; mockSupport = 'opened'; mockFontScale = 1; mockUser = ALEX; mockProviders = ['email']; mockDeletion = OPEN; mockSharing = { kind: 'ok', state: { coachId: 'c' } }; mockExport = async () => null; mockBlocked = [];
  await useBlockedUsersStore.getState().reset();
});

afterEach(() => { jest.restoreAllMocks(); });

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

  it('before anything is typed Delete my account and the outlined way beside it look off, in the colours of a button that is off', async () => {
    mockProviders = ['email', 'google'];
    const ui = await show('Delete account');
    expect(flat(ui.getByTestId('confirm-button'))).toMatchObject({ backgroundColor: lightTokens.disabledBg });
    expect(flat(ui.getByText('Delete my account')).color).toBe(lightTokens.textOnDisabled);
    expect(flat(ui.getByTestId('google-confirm-button'))).toMatchObject({ borderColor: lightTokens.border });
    expect(flat(ui.getByText('Confirm with Google and delete')).color).toBe(lightTokens.textOnDisabled);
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

  // Where Unblock stands at each width and text size: privacyPages.phoneLayout.test.tsx, by the phone's own engine.
  it('with the largest text the initials stay in their circle', async () => {
    mockBlocked = TWO; mockFontScale = 2;
    const ui = await show('Blocked users');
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
    // SMALL-TRUTHS-M, 5: only the state without a chat has another head.
    expect(white(ui.getByText(state === 'unavailable' ? 'Support by email' : 'Live Support'))).toBe(true);
    expect(ui.queryAllByText(/^(Support by email|Live Support)$/)).toHaveLength(1);
    expect(flat(ui.getByTestId(action)).backgroundColor).toBe(lightTokens.accent);
  });
});

describe('as before this look', () => {
  it('Back taps lightly on Support and not on the other pages; Retry on Blocked users has no tap, Try again on Coach sharing has one', async () => {
    const tap = jest.spyOn(HapticService, 'softImpact').mockResolvedValue(undefined);
    const taps: Record<string, number> = {};
    for (const title of Object.keys(PAGES)) {
      const ui = await show(title);
      tap.mockClear();
      await fireEvent.press(ui.getByLabelText(PAGES[title].back));
      taps[title] = tap.mock.calls.length;
      await ui.unmount();
    }
    expect(taps).toEqual({ 'Trust & Privacy': 0, 'Delete account': 0, 'Request my data': 0, 'Coach sharing': 0, 'Blocked users': 0, Support: 1 });
    jest.mocked(messagesModerationApi.listBlocked).mockRejectedValueOnce(new Error('off'));
    mockSharing = { kind: 'error' };
    for (const [title, button, times] of [['Blocked users', 'Retry loading block list', 0], ['Coach sharing', 'Try again', 1]] as const) {
      const ui = await show(title);
      tap.mockClear();
      await fireEvent.press(ui.getByLabelText(button));
      expect({ button, taps: tap.mock.calls.length }).toEqual({ button, taps: times });
      await ui.unmount();
    }
  });

  it('a screen reader does not meet the icon of a cream card, the tick of a ready file or the icon of a policy link', async () => {
    mockExport = async () => READY;
    for (const [title, icon, how] of [['Delete account', 'alert-circle-outline', 1], ['Coach sharing', 'eye-outline', 1], ['Request my data', 'checkmark', 1], ['Trust & Privacy', 'open-outline', 4]] as const) {
      const ui = await show(title);
      expect({ icon, met: ui.queryAllByTestId(`icon-${icon}`).length }).toEqual({ icon, met: 0 });
      const drawn = ui.getAllByTestId(`icon-${icon}`, { includeHiddenElements: true });
      expect(drawn).toHaveLength(how);
      for (const one of drawn) expect(up(one).some((n) => (n.props as { importantForAccessibility?: string }).importantForAccessibility === 'no-hide-descendants')).toBe(true);
      await ui.unmount();
    }
  });
});

/** Lets every answer that is ready reach the page, and the page move to it. */
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 5)); });
const press = async (node: Parameters<typeof fireEvent.press>[0]) => { await fireEvent.press(node); await settle(); };

/**
 * Where the phone says things stand: the part of the page that scrolls is 66 to 603 down the screen (an iPhone of 375 by
 * 667), and an answer starts `at` down the screen, `tall` high, 2000 down the page. Gives back the page's own moves.
 */
const answerStands = (at: number, tall: number) => {
  jest.spyOn(View.prototype, 'measureLayout').mockImplementation((_page, tell) => tell(24, 2000, 327, tall));
  jest.spyOn(View.prototype, 'measureInWindow').mockImplementation((tell) => tell(24, at, 327, tall));
  jest.spyOn(ScrollView.prototype, 'getNativeScrollRef').mockReturnValue({ measureInWindow: (tell: (...place: number[]) => void) => tell(0, 66, 375, 537) } as never);
  return jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear();
};
/** The page as it stands is 2000 - (at - 66) down; the answer then ends 12 over the lower edge. */
const JUST_ENOUGH = (at: number, tall: number) => 2000 - (at - 66) + (at + tall + 12 - 603);

const RUNNING = { ...READY, status: 'RUNNING', download_available: false, download_token: null };
const refused = { isAxiosError: true, message: 'no', response: { status: 500, data: {} } };
type Ui = Awaited<ReturnType<typeof show>>;
const linkFails = async (ui: Ui) => press(ui.getByTestId('trust-link-privacy'));
/** page, what is pressed, what the phone or the server answers, what is open before the press, the button, the answer */
const PRESSES: Array<[string, string, () => void, (ui: Ui) => Promise<unknown>, string, string]> = [
  ['Delete account', 'Delete my account, refused', () => { mockIssue.mockRejectedValue({ response: { status: 401 } }); }, type, 'confirm-button', 'That password is not correct. Check it and enter it again.'],
  ['Request my data', 'Request my data, asked', () => { jest.mocked(dataExportApi.requestExport).mockResolvedValue(RUNNING as never); }, settle, 'Request my data', 'Export in progress'],
  ['Request my data', 'Request my data, refused', () => { jest.mocked(dataExportApi.requestExport).mockRejectedValue(refused); }, settle, 'Request my data', 'Could not start your export'],
  ['Request my data', 'Download file, refused', () => { mockExport = async () => READY; jest.mocked(dataExportApi.createDownloadLink).mockRejectedValue(refused); }, settle, 'Download file', 'Could not prepare your download'],
  ['Trust & Privacy', 'a link that does not open', () => { jest.spyOn(Linking, 'canOpenURL').mockRejectedValue(new Error('no')); }, settle, 'trust-link-privacy', 'trust-link-failure'],
  ['Trust & Privacy', 'Copy web address', () => { jest.spyOn(Linking, 'canOpenURL').mockRejectedValue(new Error('no')); }, linkFails, 'trust-link-failure-copy', 'trust-link-failure-copy-status'],
  ['Trust & Privacy', 'Email support, no mail app', () => { jest.spyOn(Linking, 'canOpenURL').mockRejectedValue(new Error('no')); jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no')); },
    linkFails, 'trust-link-failure-email', 'trust-link-failure-support-status'],
  ['Support', 'Report a problem, no mail app', () => { jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no')); }, settle, 'support-report-problem', 'support-email-fallback-status'],
  ['Support', 'Try again, the chat stays closed', () => { mockSupport = 'blocked'; }, settle, 'support-chat-open', 'support-chat-blocked'],
];
const find = (ui: Ui, name: string) => ui.queryAllByTestId(name)[0] ?? ui.queryAllByLabelText(name).find((n) => n.props.accessibilityRole === 'button') ?? ui.getByText(name);

describe('a press shows its answer without a scroll', () => {
  it.each(PRESSES)('%s, %s: opening the page moves nothing; the answer below the edge comes up, just far enough', async (page, _what, set, before, button, answer) => {
    set();
    const moved = answerStands(560, 100);
    const ui = await show(page);
    await before(ui);
    if (before !== linkFails) expect(moved).not.toHaveBeenCalled();
    moved.mockClear();
    await press(find(ui, button));
    expect(find(ui, answer)).toBeTruthy();
    expect(moved).toHaveBeenLastCalledWith({ y: JUST_ENOUGH(560, 100), animated: true });
  });

  it.each([
    ['in sight already: the page stays', 300, 100, null], ['over the top: the page goes up to it', 20, 100, 2000 - 12],
    ['taller than the page: its first lines', 560, 900, 2000 - 12], ['a line too low', 500, 100, 2000 - (500 - 66) + 9],
  ])('%s', async (_name, at, tall, y) => {
    mockIssue.mockRejectedValue({ response: { status: 401 } });
    const moved = answerStands(at, tall);
    const ui = await show('Delete account');
    await type(ui);
    await press(ui.getByTestId('confirm-button'));
    expect(moved.mock.calls).toEqual(y === null ? [] : [[{ y, animated: true }]]);
  });

  it('with the keyboard still up it ends over the keyboard, and with reduce motion on nothing slides', async () => {
    mockIssue.mockRejectedValue({ response: { status: 401 } });
    jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
    jest.spyOn(Keyboard, 'metrics').mockReturnValue({ screenX: 0, screenY: 407, width: 375, height: 260 });
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const moved = answerStands(380, 100);
    const ui = await show('Delete account');
    await type(ui);
    await press(ui.getByTestId('confirm-button'));
    expect(moved.mock.calls).toEqual([[{ y: 2000 - (380 - 66) + (480 + 12 - 407), animated: false }]]);
  });

  it.each([['Support', 'support-report-problem', 1], ['Request my data', 'Download file', 2]])('%s: pressed again with the same outcome, the answer comes back into sight', async (page, button, presses) => {
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no'));
    mockExport = async () => READY;
    jest.mocked(dataExportApi.createDownloadLink).mockRejectedValue(refused);
    const moved = answerStands(560, 100);
    const ui = await show(page);
    for (let i = 0; i < presses; i += 1) await press(find(ui, button));
    moved.mockClear();
    await press(find(ui, button));
    expect(moved).toHaveBeenCalled();
  });
});

describe('the file is ready later, by itself', () => {
  it.each([['its card still in sight: the page shows all of the ready file', 560, 1], ['the reader has gone elsewhere on the page: it stays', 900, 0]])('%s', async (_name, at, times) => {
    const later = setTimeout;
    jest.spyOn(global, 'setTimeout').mockImplementation(((run: () => void, ms?: number) => later(run, ms === 5000 ? 1 : ms)) as never); // the page asks every 5 s
    jest.mocked(dataExportApi.requestExport).mockResolvedValue(RUNNING as never);
    const ui = await show('Request my data');
    mockExport = async () => RUNNING;
    await press(find(ui, 'Request my data'));
    expect(ui.getByText('Export in progress')).toBeTruthy();
    const moved = answerStands(at, 200);
    mockExport = async () => READY;
    await settle();
    await settle();
    expect(ui.getByText('Your file is ready')).toBeTruthy();
    expect(moved).toHaveBeenCalledTimes(times);
  });
});

describe('a second tap presses nothing that came up under the finger', () => {
  const HIDDEN = { includeHiddenElements: true };
  it('an answer with a button of its own takes no press for a moment, then it does', async () => {
    jest.mocked(dataExportApi.requestExport).mockRejectedValue(refused);
    const ui = await show('Request my data');
    expect(ui.queryAllByTestId('second-tap', HIDDEN).length).toBe(0);
    await press(find(ui, 'Request my data'));
    const cover = ui.getByTestId('second-tap', HIDDEN);
    expect((cover.props.onStartShouldSetResponder as () => boolean)()).toBe(true);
    expect(flat(cover)).toMatchObject({ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 });
    await act(async () => { await new Promise((done) => setTimeout(done, 450)); });
    expect(ui.queryAllByTestId('second-tap', HIDDEN).length).toBe(0);
  });

  it('Delete my account, then the pinned Keep my account and Sign out: covered once it is sent, not on a page that opens on it', async () => {
    mockIssue.mockResolvedValue({ data: { token: 'r' } });
    const ui = await show('Delete account');
    await type(ui);
    await press(ui.getByTestId('confirm-button'));
    expect(inside(ui.getByTestId('second-tap', HIDDEN), 'delete-account-footer')).toBe(true);
    await ui.unmount();
    mockDeletion = mockScheduled;
    expect((await show('Delete account')).queryAllByTestId('second-tap', HIDDEN).length).toBe(0);
  });
});

describe('a page under a tab that says "nothing yet" reads again when it comes back to the front', () => {
  /** Another tab, and back: the next read answers only when `answer` is called. */
  const away = (reader: jest.Mock) => {
    let answer = (_: unknown) => undefined as unknown;
    reader.mockImplementationOnce(() => new Promise((done) => { answer = done; }));
    return { back: () => act(async () => { mockOnFocus.forEach((come) => come()); }), answer: (value: unknown) => act(async () => { answer(value); }) };
  };

  it('Blocked users: opened empty, someone is blocked on another phone, back: not "No blocked users" while it reads, then the person', async () => {
    const ui = await show('Blocked users');
    expect(ui.getByText('No blocked users')).toBeTruthy();
    const tab = away(messagesModerationApi.listBlocked as jest.Mock);
    await tab.back();
    expect(ui.queryByText('No blocked users')).toBeNull();
    await tab.answer({ blocked: TWO });
    expect(ui.getByText('Robin Vale')).toBeTruthy();
    // People on the list stay on it while it reads.
    const again = away(messagesModerationApi.listBlocked as jest.Mock);
    await again.back();
    expect(ui.getByText('Robin Vale')).toBeTruthy();
    await again.answer({ blocked: TWO });
  });

  it('Blocked users: nothing is said before the phone knows who is signed in, nor while the first read runs', async () => {
    mockUser = null;
    const ui = await show('Blocked users');
    expect(ui.queryByText('No blocked users')).toBeNull();
    mockUser = ALEX;
    const tab = away(messagesModerationApi.listBlocked as jest.Mock);
    await ui.rerender(<SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>{PAGES['Blocked users'].el()}</SafeAreaInsetsContext.Provider>);
    await settle();
    expect(ui.queryByText('No blocked users')).toBeNull();
    await tab.answer({ blocked: [] });
    await settle();
    expect(ui.getByText('No blocked users')).toBeTruthy();
  });

  it('Coach sharing: opened with no coach, a coach is joined in another tab, back: what the coach sees', async () => {
    mockSharing = { kind: 'no_coach' };
    const ui = await show('Coach sharing');
    expect(ui.getByTestId('coach-sharing-no-coach')).toBeTruthy();
    const tab = away(readCoachSharing as jest.Mock);
    await tab.back();
    expect(ui.queryByTestId('coach-sharing-no-coach')).toBeNull();
    await tab.answer({ kind: 'ok', state: { coachId: 'c' } });
    expect(ui.getByTestId('coach-sharing-intro')).toBeTruthy();
    // What the coach sees stays in sight while it reads, and when that read fails.
    const again = away(readCoachSharing as jest.Mock);
    await again.back();
    expect(ui.getByTestId('coach-sharing-intro')).toBeTruthy();
    await again.answer({ kind: 'error' });
    expect(ui.getByTestId('coach-sharing-intro')).toBeTruthy();
  });

  it('Trust & Privacy: a coach joined in another tab is named under Who can see your data on the way back; a failed read changes nothing', async () => {
    const COACH = /^Your coach — everything you log/;
    mockUser = { ...ALEX, coach_id: '' };
    mockSharing = { kind: 'no_coach' };
    const ui = await show('Trust & Privacy');
    expect(ui.queryByText(COACH)).toBeNull();
    const tab = away(readCoachSharing as jest.Mock);
    await tab.back();
    await tab.answer({ kind: 'ok', state: { coachId: 'c' } });
    expect(ui.getByText(COACH)).toBeTruthy();
    const again = away(readCoachSharing as jest.Mock);
    await again.back();
    await again.answer({ kind: 'error' });
    expect(ui.getByText(COACH)).toBeTruthy();
  });

  it('Trust & Privacy: opening it asks once who can see your data, though a stack says at the opening that the page is in front', async () => {
    const opening = away(readCoachSharing as jest.Mock);
    const ui = await show('Trust & Privacy');
    await opening.back();
    expect(readCoachSharing).toHaveBeenCalledTimes(1);
    await opening.answer({ kind: 'ok', state: { coachId: 'c' } });
    expect(ui.getByText(/^Your coach — everything you log/)).toBeTruthy();
    await opening.back();
    expect(readCoachSharing).toHaveBeenCalledTimes(2);
  });

  it('Blocked users: who is unblocked while the page reads again on a slow line does not come back with that answer, on the page or in the block list', async () => {
    mockBlocked = TWO;
    const ui = await show('Blocked users');
    const slow = away(messagesModerationApi.listBlocked as jest.Mock);
    await slow.back(); // the read leaves while both are blocked
    const asked = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await fireEvent.press(ui.getByLabelText('Unblock Robin Vale'));
    await act(async () => { await asked.mock.calls[0][2]?.[1].onPress?.(); });
    await act(async () => { await useBlockedUsersStore.getState().unblock('b2'); }); // from the chat, in another tab
    await slow.answer({ blocked: [...TWO, { blockedId: 'b3', displayName: 'Jordan Pike', blockedAt: '2026-12-01T10:00:00Z' }] });
    expect(useBlockedUsersStore.getState().blocked.map((b) => b.id)).toEqual(['b3']);
    expect(['Robin Vale', 'Casey Holt', 'Jordan Pike'].map((name) => !!ui.queryByText(name))).toEqual([false, false, true]);
    // The next read is newer than the unblock: a person blocked again since then is on the list.
    const next = away(messagesModerationApi.listBlocked as jest.Mock);
    await next.back();
    await next.answer({ blocked: TWO });
    expect(ui.getByText('Robin Vale')).toBeTruthy();
  });

  it('Coach sharing: only the newest read answers; an older one that comes late changes nothing', async () => {
    const first = away(readCoachSharing as jest.Mock);
    const ui = await show('Coach sharing');
    const second = away(readCoachSharing as jest.Mock);
    await second.back();
    await second.answer({ kind: 'ok', state: { coachId: 'c' } });
    await first.answer({ kind: 'no_coach' });
    expect(ui.getByTestId('coach-sharing-intro')).toBeTruthy();
    expect(ui.queryByTestId('coach-sharing-no-coach')).toBeNull();
  });

  it('Trust & Privacy: a coach just joined is named by the account itself when the read on the way back fails', async () => {
    mockUser = { ...ALEX, coach_id: '' };
    mockSharing = { kind: 'no_coach' };
    const ui = await show('Trust & Privacy');
    expect(ui.queryByText(/^Your coach — everything you log/)).toBeNull();
    mockSharing = { kind: 'error' };
    mockUser = ALEX;
    await ui.rerender(<SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>{PAGES['Trust & Privacy'].el()}</SafeAreaInsetsContext.Provider>);
    await act(async () => { mockOnFocus.forEach((come) => come()); });
    await settle();
    expect(ui.getByText(/^Your coach — everything you log/)).toBeTruthy();
    expect(ui.getByText(/^Not your coach — your Roman conversations/)).toBeTruthy();
  });

  describe('Trust & Privacy: only the cached account knows of the coach (a code on Home or in Messages), and the read on the way back fails', () => {
    /** Opened with no coach; `join` writes the cached account and tells nobody, as CoachCodeSheet does. */
    const backAfter = async (join: () => Promise<void>) => {
      mockUser = { ...ALEX, coach_id: '' };
      mockSharing = { kind: 'no_coach' };
      await setUserCache(mockUser);
      const ui = await show('Trust & Privacy');
      expect(ui.queryByText(/^Your coach — everything you log/)).toBeNull();
      mockSharing = { kind: 'error' };
      await act(join);
      await act(async () => { mockOnFocus.forEach((come) => come()); });
      await settle();
      return ui;
    };
    afterEach(clearUserCache);

    it('the coach is named', async () => {
      const ui = await backAfter(() => patchUserCache({ coach_id: 'c' }));
      expect(ui.getByText(/^Your coach — everything you log/)).toBeTruthy();
      expect(ui.getByText(/^Not your coach — your Roman conversations/)).toBeTruthy();
    });

    it('two people on one phone: the coach of the account that is cached next is not named to the one before it', async () => {
      const ui = await backAfter(() => setUserCache({ ...ALEX, id: 'next', email: 'sam@example.com' }));
      expect(ui.queryByText(/^Your coach — everything you log/)).toBeNull();
      expect(ui.getByText('Your Roman conversations are kept until you delete them or your account')).toBeTruthy();
    });
  });

  it('the app coming back to the front counts as well', async () => {
    const heard = jest.spyOn(AppState, 'addEventListener');
    await show('Blocked users');
    const reads = (messagesModerationApi.listBlocked as jest.Mock).mock.calls.length;
    await act(async () => { heard.mock.calls.filter(([name]) => name === 'change').forEach(([, tell]) => (tell as (s: string) => void)('active')); });
    expect(messagesModerationApi.listBlocked).toHaveBeenCalledTimes(reads + 1);
  });
});
