/**
 * SIGNIN-C-M: the last plain sign-up pages wear the owner's picked first-day look (C7 Style B): forest hero or page,
 * cream tiles, graphite small text, one 54 pt button with a corner of 12. Colours and sizes only; what each page says
 * and does is held by its own suites.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { colors, lightTokens, radius } from '../../../theme/tokens';

const mockAccept = jest.fn();
const mockPreview = jest.fn();
const mockPolicy = jest.fn();
const mockFlags = { firstRunV2: true };
jest.mock('../../../services/api', () => ({
  authApi: {
    getSignupPolicy: () => mockPolicy(),
    getInvitePreview: () => mockPreview(),
    validateInviteCode: () => mockPreview(),
    register: jest.fn(() => Promise.resolve({ data: {} })),
    signupWithCode: jest.fn(),
    resendVerification: jest.fn(() => Promise.resolve({ data: {} })),
  },
}));
jest.mock('../../../api/invites', () => ({ invitesApi: { acceptInvite: () => mockAccept() } }));
jest.mock('../../../services/secureStorage', () => ({
  secureStorage: { getItem: jest.fn(() => Promise.resolve(null)), setItem: jest.fn(() => Promise.resolve()), removeItem: jest.fn(() => Promise.resolve()) },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ reset: jest.fn() }),
}));
jest.mock('../../../utils/appleAuth', () => ({ signInWithApple: jest.fn() }));
jest.mock('../../../utils/googleAuth', () => ({ signInWithGoogle: jest.fn() }));
jest.mock('../../../components/AppleSignInButton', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: new Proxy(real.featureFlags, { get: (t, k) => (k === 'firstRunV2' ? mockFlags.firstRunV2 : t[k]) }) };
});
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({
    colors: jest.requireActual('../../../constants/colors').default,
    semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
  }),
}));

import AcceptInviteScreen from '../AcceptInviteScreen';
import AuthCallbackScreen from '../AuthCallbackScreen';
import CreateAccountScreen from '../CreateAccountScreen';
import EmailVerifiedScreen from '../EmailVerifiedScreen';
import RoleSelectionScreen from '../RoleSelectionScreen';
import { __resetSignupPolicyCacheForTests } from '../../../lib/signupPolicy';

type View = Awaited<ReturnType<typeof render>>;
type Node = { props: Record<string, unknown>; children: (Node | string)[] } | null;
const GREEN = lightTokens.surface.forestBand;
const flat = (n: { props: Record<string, unknown> }) => StyleSheet.flatten(n.props.style as never) as Record<string, unknown>;
/** Every background colour on the page, from the outside in. */
function backgrounds(view: View): unknown[] {
  const out: unknown[] = [];
  const walk = (n: Node | Node[] | string) => {
    if (!n || typeof n === 'string') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    const bg = n.props.style ? flat(n).backgroundColor : undefined;
    if (bg) out.push(bg);
    n.children?.forEach((c) => walk(c as Node));
  };
  walk(view.toJSON() as unknown as Node);
  return out;
}
const nav = () => ({
  navigate: jest.fn(), replace: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), reset: jest.fn(), canGoBack: () => true,
  getState: () => ({ index: 0, routes: [{ name: 'EmailVerified' }] }),
}) as never;
const primary = (view: View, id: string, tone: string) =>
  expect(flat(view.getByTestId(id))).toMatchObject({ minHeight: 54, borderRadius: radius.button, backgroundColor: tone });

beforeEach(async () => {
  jest.clearAllMocks();
  mockFlags.firstRunV2 = true;
  __resetSignupPolicyCacheForTests();
  await AsyncStorage.clear();
  mockPolicy.mockResolvedValue({ data: { invite_code_required: false, providers: ['email'], role_choice: true } });
});

async function inbox(): Promise<View> {
  const view = await render(<CreateAccountScreen navigation={nav()} route={undefined} />);
  await fireEvent.press(await view.findByTestId('role-choice-client'));
  await fireEvent.press(view.getByTestId('role-choice-continue'));
  await fireEvent.changeText(view.getByLabelText('Full name'), 'Jordan');
  await fireEvent.changeText(view.getByLabelText('Email'), 'jordan@example.com');
  await fireEvent.changeText(view.getByLabelText('Password'), 'Secret1!');
  await fireEvent.press(view.getByTestId('create-account-submit'));
  await view.findByTestId('create-account-verify');
  return view;
}

describe('Check your inbox', () => {
  it('is the forest hero card with cream words, the last step and one full pinned button', async () => {
    const view = await inbox();
    expect(flat(view.getByTestId('verify-hero'))).toMatchObject({ backgroundColor: GREEN, borderRadius: radius.sheet });
    expect(flat(view.getByText('Check your inbox')).color).toBe(lightTokens.textOnAccent);
    expect(flat(view.getByText('jordan@example.com')).color).toBe(lightTokens.textOnAccent);
    expect(flat(view.getByText(/A verification link was sent to/)).maxWidth).toBe('100%');
    expect(flat(view.getByText('Confirm the link, then return here to continue.')).color).toBe(colors.graphite);
    expect(view.getByTestId('signup-step-pill')).toHaveTextContent('Account, step 3 of 4');
    expect(view.getByTestId('signup-step-bars', { includeHiddenElements: true }).children).toHaveLength(4);
    primary(view, 'verify-open-mail', lightTokens.accent);
    primary(view, 'verify-check', 'transparent');
    expect(flat(view.getByText('Use a different email'))).toMatchObject({ textDecorationLine: 'underline', color: lightTokens.accentText });
  });
  it('keeps the look with the first-run switch off, with no step count', async () => {
    mockFlags.firstRunV2 = false;
    const view = await inbox();
    expect(flat(view.getByTestId('verify-hero')).backgroundColor).toBe(GREEN);
    expect(view.queryByTestId('signup-step-pill')).toBeNull();
  });
});

describe('Email confirmed', () => {
  const page = (status: 'confirmed' | 'link_problem') =>
    render(<EmailVerifiedScreen navigation={nav()} route={{ key: 'v', name: 'EmailVerified', params: { status } } as never} />);
  it('confirmed is green from edge to edge, cream words, one cream button', async () => {
    const view = await page('confirmed');
    expect(backgrounds(view)[0]).toBe(GREEN);
    const title = view.getByText('Email confirmed');
    expect(title.props.accessibilityRole).toBe('header');
    expect(flat(title).color).toBe(lightTokens.textOnAccent);
    expect(flat(view.getByLabelText('Sign in'))).toMatchObject({ minHeight: 54, backgroundColor: lightTokens.textOnAccent });
  });
  it('a link that no longer works stays on the light page, its field a card and its links underlined', async () => {
    const view = await page('link_problem');
    expect(backgrounds(view)[0]).toBe(lightTokens.bgPrimary);
    expect(flat(view.getByTestId('link-problem-resend-email'))).toMatchObject({ borderRadius: radius.card, backgroundColor: lightTokens.bgSurface });
    expect(flat(view.getByText('Send a new link')).textDecorationLine).toBe('underline');
    expect(flat(view.getByLabelText('Sign in'))).toMatchObject({ minHeight: 54, backgroundColor: lightTokens.accent });
  });
});

it('Signing you in is green from edge to edge and says nothing', async () => {
  const view = await render(<AuthCallbackScreen />);
  expect(backgrounds(view)[0]).toBe(GREEN);
  expect(view.queryByText(/./)).toBeNull();
});

describe('An invite', () => {
  const page = () =>
    render(<AcceptInviteScreen navigation={nav()} route={{ key: 'i', name: 'AcceptInvite', params: { token: 'GP-TEST1' } } as never} />);
  it('waits on the green', async () => {
    mockAccept.mockReturnValue(new Promise(() => {}));
    const view = await page();
    expect(backgrounds(view)[0]).toBe(GREEN);
    expect(flat(view.getByText('Checking your invite…')).color).toBe(lightTokens.textOnAccent);
  });
  it('good: the coach of this invite as an initial and a serif name on the green, one cream button', async () => {
    mockAccept.mockResolvedValue({ accepted: true, coachName: 'Coach Avery', email: 'member@example.com' });
    const view = await page();
    await view.findByText('Invite ready');
    expect(backgrounds(view)[0]).toBe(GREEN);
    expect(view.getByText('C', { includeHiddenElements: true })).toBeTruthy();
    expect(flat(view.getByText('Coach Avery'))).toMatchObject({ color: lightTokens.textOnAccent, fontSize: 24 });
    primary(view, 'accept-success-login', lightTokens.textOnAccent);
    expect(flat(view.getByTestId('accept-success-signup')).backgroundColor).toBeUndefined();
  });
  it.each(['expired', 'already_accepted', 'invalid'])('%s: the light page, graphite words, and never a coach', async (reason) => {
    mockAccept.mockResolvedValue({ accepted: false, reason, coachName: 'Coach Avery' });
    const view = await page();
    await view.findByTestId(`accept-failed-${reason}`);
    expect(backgrounds(view)[0]).toBe(lightTokens.bgPrimary);
    primary(view, 'accept-failed-cta', lightTokens.accent);
    expect(view.queryByText(/Avery/)).toBeNull();
    expect(view.queryByText('C', { includeHiddenElements: true })).toBeNull();
  });
});

describe('Pair with your coach', () => {
  const page = (params?: object) =>
    render(<RoleSelectionScreen navigation={{ navigate: jest.fn() } as never} route={{ key: 'r', name: 'RoleSelection', params } as never} />);
  /** Forest areas on the page: the one button, and the coach's row when there is a coach. */
  const greens = (view: View) => backgrounds(view).filter((c) => c === GREEN).length;
  const type = async (view: View) => {
    await fireEvent.changeText(view.getByTestId('role-invite-code-input'), 'GP-TEST1');
    await fireEvent(view.getByTestId('role-invite-code-input'), 'blur');
  };
  it('empty: the title is a header, the words graphite, one button', async () => {
    const view = await page();
    expect(view.getByText('Pair with your coach').props.accessibilityRole).toBe('header');
    expect(flat(view.getByText(/^If your coach shared/)).color).toBe(colors.graphite);
    // FIRST-WEEK-M: a client's page has no words for staff.
    expect(view.queryByText(/administrator|platform team/)).toBeNull();
    primary(view, 'role-continue', lightTokens.accent);
  });
  it('a right code puts its coach on a forest row', async () => {
    mockPreview.mockResolvedValue({ data: { valid: true, coach_name: 'Coach Avery' } });
    const view = await page();
    await type(view);
    expect(flat(await view.findByText('Coach Avery')).color).toBe(lightTokens.textOnAccent);
    expect(view.getByText('C', { includeHiddenElements: true })).toBeTruthy();
    expect(greens(view)).toBe(2);
  });
  it.each([['Sam Carter', 'beside', undefined], ['Alexandrina Featherstonehaughworthington-Montgomery', 'under', '100%']] as const)(
    'the name %s stands %s the initial, so no word breaks in the middle',
    async (name, _where, width) => {
      mockPreview.mockResolvedValue({ data: { valid: true, coach_name: name } });
      const view = await page();
      await type(view);
      const column = (await view.findByText(name)).parent?.parent;
      expect(flat(column as never).width).toBe(width);
    },
  );
  it('a wrong code is a cream notice, with no coach row', async () => {
    mockPreview.mockResolvedValue({ data: { valid: false, reason: 'This code is not currently active.' } });
    const view = await page();
    await type(view);
    await view.findByText('This code is not currently active.');
    expect(backgrounds(view)).toContain(colors.cream);
    expect(greens(view)).toBe(1);
  });
  it('the notice a person must read first is a cream tile over one button', async () => {
    const view = await page({ signupNotice: 'coach_request_not_applied' });
    await waitFor(() => expect(flat(view.getByTestId('signup-role-notice')).backgroundColor).toBe(colors.cream));
  });
});
