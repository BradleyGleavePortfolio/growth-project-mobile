/**
 * SETTINGS-C-M (owner #ALM-E182): Settings with its password sheet, Add a coach code, Roman and AI and Shortcuts in
 * the green Style C (MOCKUP3/C9/style-c C_app, C_coach, C_join, C_error on the You page's masthead). The look only:
 * what each control does is held by the suites that were here before.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import BiometricUnlockSetting from '../../../../components/BiometricUnlockSetting';
import { StatusBarBand } from '../../../../components/StatusBarBand';
import { featureFlags } from '../../../../config/featureFlags';
import { colors, gold, layout, lightTokens, radius } from '../../../../theme/tokens';
import RomanAiConsentScreen from '../../../settings/RomanAiConsentScreen';
import SettingsScreen from '../../SettingsScreen';
import WidgetsScreen from '../../WidgetsScreen';
import AddCoachCodeScreen from '../AddCoachCodeScreen';

const mockGoBack = jest.fn();
const mockRedeem = jest.fn();
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name }: { name: string }) => require('react').createElement(require('react-native').Text, { testID: `icon-${name}` }),
}));
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext({}),
  useNavigation: () => ({ navigate: jest.fn(), goBack: mockGoBack }),
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u', name: 'Alex', email: 'alex@example.com' }) }));
jest.mock('../../../../services/api', () => ({
  __esModule: true, default: { get: jest.fn(async () => { throw new Error('off'); }), post: jest.fn() },
  profileApi: { update: jest.fn(async () => ({})) }, fastingApi: { start: jest.fn() },
  notificationsApi: { updatePreferences: jest.fn(async () => ({})), getPreferences: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('../../../../api/coachlessApi', () => ({
  ...jest.requireActual('../../../../api/coachlessApi'), redeemCoachCode: (...a: unknown[]) => mockRedeem(...a),
}));
jest.mock('../../../../services/authActions', () => ({ signOut: jest.fn(), prepareSignOutConfirm: jest.fn(async () => null) }));
jest.mock('../../../../entitlements/EntitlementProvider', () => ({ useEntitlement: () => ({ refreshEntitlement: jest.fn(async () => true) }) }));
jest.mock('../../../../hooks/useBiometricGate', () => ({
  isBiometricSupportedOnDevice: jest.fn(async () => true), getBiometricOptIn: jest.fn(async () => false), setBiometricOptIn: jest.fn(),
}));

const navigation = { goBack: mockGoBack, navigate: jest.fn() } as never;
const status = (granted: boolean) => ({ granted, state: granted ? 'granted' : 'withdrawn', version: 'client-ai-v4', granted_at: null, withdrawn_at: null,
  current_version: 'client-ai-v4', needs_reconsent: false, copy: null });
const romanApi = (granted: boolean) => ({ getStatus: jest.fn(async () => ({ kind: 'ok', status: status(granted) })), grantRoman: jest.fn(), withdrawRoman: jest.fn() }) as never;
const PAGES: Record<string, () => React.ReactElement> = {
  Settings: () => <SettingsScreen navigation={navigation} />,
  'Add a coach code': () => <AddCoachCodeScreen navigation={{ goBack: mockGoBack }} />,
  'Roman and AI': () => <RomanAiConsentScreen navigation={navigation} api={romanApi(true)} sessionUserId={() => 'u'} />,
  Shortcuts: () => <WidgetsScreen />,
};
const show = async (el: React.ReactElement) => {
  const ui = await render(
    <SafeAreaInsetsContext.Provider value={{ top: 47, bottom: 34, left: 0, right: 0 }}>{el}<StatusBarBand /></SafeAreaInsetsContext.Provider>,
  );
  await act(async () => { await Promise.resolve(); });
  return ui;
};
type Node = { props: { style?: unknown }; parent: Node | null };
const flat = (node: unknown) => (StyleSheet.flatten((node as Node).props.style as never) ?? {}) as Record<string, unknown>;
const up = (node: unknown): Node[] => { const p = (node as Node).parent; return p ? [p, ...up(p)] : []; };
const card = (node: unknown) => up(node).map(flat).find((st) => st.backgroundColor === lightTokens.bgSurface && st.borderRadius === radius.card);

beforeEach(() => { jest.clearAllMocks(); });

describe.each(Object.keys(PAGES))('%s', (title) => {
  it('has the green top of the You page, a light serif title and Back, with the light status bar', async () => {
    const ui = await show(PAGES[title]());
    const heading = ui.getByRole('header', { name: title });
    expect(flat(heading)).toMatchObject({ color: lightTokens.textOnAccent, fontSize: 32 });
    expect(flat(heading).fontFamily).toMatch(/^CormorantGaramond/);
    expect(up(heading).map(flat).some((st) => st.backgroundColor === lightTokens.surface.masthead)).toBe(true);
    expect(flat(ui.getByTestId('status-bar-band')).backgroundColor).toBe(lightTokens.surface.masthead);
    await fireEvent.press(ui.getByLabelText('Back'));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });
});

it('the four files read every colour from the theme', () => {
  const dir = path.resolve(__dirname, '../../..');
  for (const f of ['client/SettingsScreen.tsx', 'client/settings/AddCoachCodeScreen.tsx', 'settings/RomanAiConsentScreen.tsx', 'client/WidgetsScreen.tsx']) {
    const code = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect({ f, hex: code.match(/['"`]#[0-9A-Fa-f]{3,8}['"`]/) }).toEqual({ f, hex: null });
  }
});

describe('Settings', () => {
  it('stands its rows in white cards, with graphite small words and the forest round for the initial', async () => {
    const ui = await show(PAGES.Settings());
    for (const words of ['Change password', 'Haptics enabled', 'Delete account', 'Meals per day', 'Fasting alerts', 'Notification preferences',
      'Trust & Privacy', 'Blocked users', 'My data', 'Chat with the support team.', 'TGP Fitness v1.0.0']) {
      expect({ words, card: !!card(ui.getByText(words)) }).toEqual({ words, card: true });
    }
    expect(flat(ui.getByText('How your data is protected.')).color).toBe(colors.graphite);
    const round = up(ui.getByText('A', { includeHiddenElements: true })).map(flat)[0];
    expect(round).toMatchObject({ width: 64, backgroundColor: lightTokens.surface.forestBand });
    // C_profile: the round stands on the card, over Name.
    expect(card(ui.getByText('A', { includeHiddenElements: true }))).toBeTruthy();
    expect(flat(ui.getByText('100')).fontVariant).toContain('lining-nums');
  });

  it('draws Light and System as two full rows with the ring, and the line under them in the same card', async () => {
    const ui = await show(PAGES.Settings());
    for (const name of ['Light', 'System']) {
      expect(flat(ui.getByRole('radio', { name }))).toMatchObject({ minHeight: layout.rowMinHeight, flexDirection: 'row' });
    }
    expect(card(ui.getByText('Light appearance is used for both options.'))).toBeTruthy();
    expect(ui.queryByRole('header', { name: 'Appearance' })).toBeNull();
  });

  it('opens the password sheet with the grabber, white fields and the forest button, and says what is wrong on a warm line', async () => {
    const ui = await show(PAGES.Settings());
    await fireEvent.press(ui.getByText('Change password'));
    const field = ui.getByLabelText('New password');
    expect(flat(field)).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderRadius: radius.input, borderWidth: 1 });
    expect(flat(ui.getByLabelText('Close'))).toMatchObject({ width: layout.touchMin, height: layout.touchMin });
    expect(flat(ui.getByTestId('password-grabber')).height).toBe(5);
    // However tall it grows, the sheet stays under the status bar.
    expect(up(ui.getByTestId('password-grabber')).map(flat).some((st) => st.paddingTop === 47)).toBe(true);
    const button = ui.getByRole('button', { name: 'Update password' });
    expect(flat(button)).toMatchObject({ backgroundColor: lightTokens.accent, borderRadius: radius.button });
    await fireEvent.press(button);
    const why = ui.getByText('At least 8 characters.');
    expect(why.props.accessibilityLiveRegion).toBe('assertive');
    expect(flat(up(why)[0])).toMatchObject({ borderLeftWidth: 3, borderLeftColor: gold[500] });
  });
});

describe('Settings, the two rows that are parts of their own', () => {
  it('Biometric unlock and the tour have the look of the rows beside them', async () => {
    const tour = jest.replaceProperty(featureFlags, 'clientTutorial', true);
    const ui = await show(PAGES.Settings());
    const beside = flat(ui.getByText('Haptics enabled'));
    for (const words of ['Biometric unlock', 'Take the tour']) {
      expect(flat(ui.getByText(words))).toEqual(beside);
      expect(card(ui.getByText(words))).toBeTruthy();
    }
    expect(flat(ui.getByText(/^Require Face ID/)).color).toBe(colors.graphite);
    expect(flat(ui.getByTestId('tutorial-settings-button'))).toMatchObject({ minHeight: layout.rowMinHeight, paddingHorizontal: 16 });
    expect(flat(ui.getByTestId('tutorial-settings-button')).borderBottomWidth).toBeUndefined();
    tour.restore();
  });

  it('Biometric unlock keeps its own look where no card is asked for (the coach Settings page)', async () => {
    const ui = await show(<BiometricUnlockSetting />);
    expect(flat(ui.getByText('Biometric unlock')).fontSize).toBe(15);
  });
});

describe('Add a coach code', () => {
  it('has a white field; a refused code stands on the warm line, still as an alert', async () => {
    const ui = await show(PAGES['Add a coach code']());
    expect(flat(ui.getByTestId('add-coach-code-input'))).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderRadius: radius.input });
    await fireEvent.press(ui.getByTestId('add-coach-code-join'));
    const why = ui.getByTestId('add-coach-code-error');
    expect(why.props.accessibilityRole).toBe('alert');
    expect(flat(why).color).toBe(lightTokens.textPrimary);
    expect(flat(up(why)[0])).toMatchObject({ borderLeftWidth: 3, borderLeftColor: gold[500] });
  });

  it('says Coach connected on the green once the code is right', async () => {
    mockRedeem.mockResolvedValue({ status: 'attached', already_attached: false, coach: { id: 'c', name: 'Lee', photo_url: null, business_name: null, bio: null },
      next: { featured_package: null, packages_available: 0 }, grant: null, replayed: false });
    const ui = await show(PAGES['Add a coach code']());
    await fireEvent.changeText(ui.getByTestId('add-coach-code-input'), 'GP-LEE');
    await act(async () => { fireEvent.press(ui.getByTestId('add-coach-code-join')); });
    const heading = await waitFor(() => ui.getByRole('header', { name: 'Coach connected' }));
    expect(flat(heading).color).toBe(lightTokens.textOnAccent);
    // C_join: the forest round, here with the check.
    expect(flat(up(ui.getByTestId('icon-checkmark', { includeHiddenElements: true }))[0])).toMatchObject({ width: 96, backgroundColor: lightTokens.surface.forestBand });
  });
});

describe('Roman and AI', () => {
  it.each([['allowed', true, 'roman-ai-withdraw'], ['not_allowed', false, 'roman-ai-allow']])('%s: the choice is a white card with a serif state', async (name, granted, action) => {
    const ui = await show(<RomanAiConsentScreen navigation={navigation} api={romanApi(granted as boolean)} sessionUserId={() => 'u'} />);
    const choice = await waitFor(() => ui.getByTestId(`roman-ai-${name}`));
    expect(flat(choice)).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderRadius: radius.card });
    expect(flat(within(choice).getByTestId('roman-ai-state')).fontFamily).toMatch(/^CormorantGaramond/);
    const button = flat(ui.getByTestId(action as string));
    // One filled button at most: Allow is forest, Withdraw is outlined.
    expect(button.backgroundColor).toBe(granted ? undefined : lightTokens.accent);
    expect(button.minHeight).toBe(layout.buttonHeight);
    expect(flat(ui.getByTestId('roman-ai-state-line')).color).toBe(lightTokens.textOnAccent);
  });
});

it('Shortcuts: the two actions are rows of one white card, still named by their words', async () => {
  const ui = await show(PAGES.Shortcuts());
  for (const words of ['Quick log', 'Start fast']) expect(card(ui.getByText(words))).toBeTruthy();
  expect(ui.getAllByTestId('icon-chevron-forward')).toHaveLength(2);
  expect(flat(ui.getByText('Open the food log')).color).toBe(colors.graphite);
});
