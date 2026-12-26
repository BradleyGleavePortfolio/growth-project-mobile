/**
 * Trust & Privacy policy links.
 *
 * What we assert:
 *   1. The Privacy Policy link opens the real policy at the site root
 *      (https://app.trygrowthproject.com/privacy), not helpUrl('/privacy'),
 *      which resolved to /help/privacy (store-package review, gap HP15).
 *   2. The Consumer Health Data Privacy Policy is linked from the screen
 *      (RCW 19.373.010/.020: in-app settings link counts as the homepage).
 *   3. The Terms of Service is linked (FW-ACCOUNT-128 U4) and the help-centre
 *      link still goes to the help centre.
 *   4. Rendering the screen shows all four links and tapping each one calls
 *      Linking.openURL with its URL.
 *   5. The unsupported data-residency and "only meals and workouts" claims
 *      are gone.
 *   6. OR-112-15 (owner rule: no generic error messages, ever): a link that
 *      does not open names the page and says what to do for its cause:
 *      offline -> connect and tap again; the phone cannot open web links
 *      (canOpenURL false / openURL rejects) -> the exact web address, with
 *      Copy web address; anything else -> the address, the support email and
 *      a reference, Email support. Every failure except offline goes to
 *      Sentry with no email address and no query string. No first-person
 *      copy, no "Please try again later".
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Alert, Linking } from 'react-native';
import { render, fireEvent, waitFor } from '@testing-library/react-native';

import {
  CONSUMER_HEALTH_POLICY_URL,
  PRIVACY_POLICY_URL,
  PUBLIC_SITE_BASE_URL,
  TERMS_URL,
  helpUrl,
} from '../../config/env';
import { trustCenterLinks } from '../trustCenterLinks';

// Link failures must use the no-PII reporter; the plain one (app-wide user
// tag with email) must not be used for them.
const mockCaptureError = jest.fn();
const mockCapturePlain = jest.fn();
jest.mock('../../services/sentry', () => ({
  captureErrorWithoutPii: (...a: unknown[]) => mockCaptureError(...a),
  captureError: (...a: unknown[]) => mockCapturePlain(...a),
}));

const mockSetString = jest.fn();
jest.mock('expo-clipboard', () => ({ setStringAsync: (...a: unknown[]) => mockSetString(...a) }));

// The shared NetInfo mock from jest.setup.js (__setState / __reset).
const netinfo = jest.requireMock('@react-native-community/netinfo');

// Required lazily so that, on a head without these modules, the render tests
// below still run and fail on their assertions rather than on an import.
const failureLib = () => require('../trustCenterLinkFailure');
const supportEmail = (): string => require('../../constants/support').SUPPORT_EMAIL;

jest.mock('../../theme/ThemeProvider', () => {
  const realTokens = jest.requireActual('../../theme/tokens').default;
  const CanonicalColors = jest.requireActual('../../constants/colors').default;
  const colors = {
    ...CanonicalColors,
    dark: CanonicalColors.textPrimary,
    white: CanonicalColors.textOnPrimary,
    gold: CanonicalColors.warning,
    orange: CanonicalColors.error,
  };
  return {
    useTheme: () => ({
      colors,
      tokens: realTokens,
      semanticColors: realTokens.lightTokens,
      colorScheme: 'light',
    }),
  };
});

jest.mock('../../lib/analytics', () => ({ track: jest.fn() }));
// A client with a coach (the coach line itself is pinned in trustCenterTruth.test.tsx).
jest.mock('../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ id: 'client-1', email: 'client@example.test', role: 'student', coach_id: 'coach-1' }),
}));
jest.mock('../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: { roman_crisis_alert: false }, data: { flags: { roman_crisis_alert: false } } }) }));

jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(() => Promise.reject(new Error('offline'))) },
  deletionApi: { requestDeletion: jest.fn() },
}));

jest.mock('../../services/dataExportApi', () => ({
  dataExportApi: { requestExport: jest.fn() },
}));

const SCREEN_SRC = fs.readFileSync(
  path.resolve(__dirname, '..', 'TrustCenterScreen.tsx'),
  'utf8',
);

describe('policy URLs', () => {
  it('points the Privacy Policy at the site root, not the help centre', () => {
    expect(PUBLIC_SITE_BASE_URL).toBe('https://app.trygrowthproject.com');
    expect(PRIVACY_POLICY_URL).toBe('https://app.trygrowthproject.com/privacy');
    expect(PRIVACY_POLICY_URL).not.toContain('/help/');
    expect(helpUrl('/privacy')).not.toBe(PRIVACY_POLICY_URL);
  });

  it('points at the consumer health policy and terms on the same host', () => {
    expect(CONSUMER_HEALTH_POLICY_URL).toBe(
      'https://app.trygrowthproject.com/consumer-health-privacy',
    );
    expect(TERMS_URL).toBe('https://app.trygrowthproject.com/terms');
  });
});

describe('trustCenterLinks', () => {
  it('lists Privacy Policy, Consumer Health Data Privacy Policy, Terms of Service and the help centre, in that order', () => {
    const links = trustCenterLinks();
    expect(links.map((l) => l.url)).toEqual([
      PRIVACY_POLICY_URL,
      CONSUMER_HEALTH_POLICY_URL,
      TERMS_URL,
      helpUrl(),
    ]);
    expect(links.map((l) => l.label)).toEqual([
      'Privacy Policy',
      'Consumer Health Data Privacy Policy',
      'Terms of Service',
      'Visit the help center',
    ]);
    for (const l of links) {
      expect(l.url).toMatch(/^https:\/\//);
      expect(l.label).not.toContain('!');
    }
  });
});

describe('TrustCenterScreen source', () => {
  it('no longer builds the policy link from helpUrl("/privacy")', () => {
    expect(SCREEN_SRC).not.toMatch(/helpUrl\(\s*['"]\/privacy['"]\s*\)/);
    expect(SCREEN_SRC).toContain('trustCenterLinks()');
  });

  it('drops the unsupported data-residency and coach-scope claims', () => {
    expect(SCREEN_SRC).not.toContain('label="Data residency"');
    expect(SCREEN_SRC).not.toContain('Servers located in US East');
    expect(SCREEN_SRC).not.toContain('outside the US without your consent');
    expect(SCREEN_SRC).not.toContain('only what you log (meals + workouts)');
    expect(SCREEN_SRC).not.toContain('we do not sell, share, or license your data');
  });

  it('checklist (d): the transparency bullets never speak as we/us/our', () => {
    const bullets = [...SCREEN_SRC.matchAll(/<BulletItem text="([^"]+)"/g)].map((m) => m[1]);
    expect(bullets.length).toBeGreaterThan(3);
    for (const line of bullets) {
      expect(line).not.toMatch(/\b(we|us|our|ours)\b/i);
      expect(line).not.toContain('!');
    }
    expect(bullets).toContain('Service providers that run the app for TGP Fitness, such as Anthropic for Roman, only as described in the Privacy Policy');
    expect(bullets).toContain('Your data is never sold, and your health data is never used for advertising');
  });
});

describe('TrustCenterScreen security copy (B-STORECOPY-1: no universal guarantees)', () => {
  it('drops the TLS 1.3 / AES-256 / secure enclave promises', () => {
    expect(SCREEN_SRC).not.toMatch(/TLS 1\.3|AES-256|secure enclave/);
  });

  it('says what the app actually does: encrypted transport, tokens in the secure storage of the phone, device cache', () => {
    const bullets = [...SCREEN_SRC.matchAll(/<BulletItem text="([^"]+)"/g)].map((m) => m[1]);
    expect(bullets).toEqual(
      expect.arrayContaining([
        "Data sent to TGP Fitness servers is encrypted in transit.",
        'Authentication tokens use the phone’s own secure storage.',
        'Some app data is cached on this device. The Privacy Policy describes server storage and access.',
      ]),
    );
    expect(SCREEN_SRC).toContain('value="Encrypted in transit; secure token storage"');
  });
});

describe('TrustCenterScreen who can see your data (S-PRIVACY-123)', () => {
  it('names community members and the opt-in leaderboard as recipients', () => {
    const bullets = [...SCREEN_SRC.matchAll(/<BulletItem text="([^"]+)"/g)].map((m) => m[1]);
    expect(bullets).toContain(
      'Members of your community spaces — the content you choose to share there. If you opt in to a leaderboard, other clients of your coach can also see your display name and participation score.',
    );
  });
});

describe('TrustCenterScreen labels (operator ruling 10-01: "Privacy", "Delete account")', () => {
  it('uses the approved Settings labels', () => {
    expect(SCREEN_SRC).toContain('>Delete account</Text>');
    expect(SCREEN_SRC).toContain('accessibilityLabel="Delete account"');
    // Main #313: the row opens the shared Delete account screen (re-auth,
    // exact date, cancel); there is no inline confirmation alert any more.
    expect(SCREEN_SRC).toContain("navigation?.navigate?.('DeleteAccount')");
    expect(SCREEN_SRC).not.toContain('deletionApi.requestDeletion');
    expect(SCREEN_SRC).not.toMatch(/Delete my account|Delete My Account/);
    // FW-ACCOUNT-128 U5: the export alert names the real Settings row.
    expect(SCREEN_SRC).toContain('Open My data in Settings to track progress');
    expect(SCREEN_SRC).not.toContain('Open Privacy in Settings');
    expect(SCREEN_SRC).not.toContain('Data & Privacy');
  });

  it('keeps the policy paths the backend serves (#611 PRIVACY_POLICY_PATH / CONSUMER_HEALTH_POLICY_PATH)', () => {
    expect(new URL(PRIVACY_POLICY_URL).pathname).toBe('/privacy');
    expect(new URL(CONSUMER_HEALTH_POLICY_URL).pathname).toBe('/consumer-health-privacy');
  });
});

describe('TrustCenterScreen render', () => {
  // Imported after the mocks above are registered.
  const TrustCenterScreen = require('../TrustCenterScreen').default;
  let openUrl: jest.SpyInstance;
  let canOpen: jest.SpyInstance;
  let alertSpy: jest.SpyInstance;
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);

  beforeAll(() => process.on('unhandledRejection', onUnhandled));
  afterAll(() => process.off('unhandledRejection', onUnhandled));

  beforeEach(() => {
    unhandled.length = 0;
    netinfo.__reset();
    mockCaptureError.mockReset();
    mockCapturePlain.mockReset();
    mockSetString.mockReset();
    openUrl = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    canOpen = jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(true);
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  afterEach(() => {
    openUrl.mockRestore();
    canOpen.mockRestore();
    alertSpy.mockRestore();
    expect(unhandled).toEqual([]);
    expect(mockCapturePlain).not.toHaveBeenCalled();
  });

  async function renderScreen() {
    const screen = await render(<TrustCenterScreen navigation={{ goBack: jest.fn() }} />);
    await waitFor(() => expect(screen.getByTestId('trust-link-privacy')).toBeTruthy());
    return screen;
  }

  async function tap(screen: Awaited<ReturnType<typeof renderScreen>>, testID: string) {
    await fireEvent.press(screen.getByTestId(testID));
  }

  function shownMessage(screen: Awaited<ReturnType<typeof renderScreen>>): string {
    return screen.getByTestId('trust-link-failure-message').props.children;
  }

  it('shows the four links and opens each URL, with no failure notice and nothing reported', async () => {
    const screen = await renderScreen();

    expect(screen.getByText('Privacy Policy')).toBeTruthy();
    expect(screen.getByText('Consumer Health Data Privacy Policy')).toBeTruthy();
    expect(screen.getByText('Terms of Service')).toBeTruthy();
    expect(screen.getByText('Visit the help center')).toBeTruthy();

    await tap(screen, 'trust-link-privacy');
    await waitFor(() => expect(openUrl).toHaveBeenCalledTimes(1));
    await tap(screen, 'trust-link-consumer-health');
    await waitFor(() => expect(openUrl).toHaveBeenCalledTimes(2));
    await tap(screen, 'trust-link-terms');
    await waitFor(() => expect(openUrl).toHaveBeenCalledTimes(3));
    await tap(screen, 'trust-link-help');
    await waitFor(() => expect(openUrl).toHaveBeenCalledTimes(4));
    expect(openUrl.mock.calls.map((c) => c[0])).toEqual([
      'https://app.trygrowthproject.com/privacy',
      'https://app.trygrowthproject.com/consumer-health-privacy',
      'https://app.trygrowthproject.com/terms',
      helpUrl(),
    ]);
    expect(screen.queryByTestId('trust-link-failure')).toBeNull();
    expect(mockCaptureError).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('shows the Roman privacy line and no data-residency row', async () => {
    const screen = await renderScreen();
    expect(
      screen.getByText(
        'Not your coach — your Roman conversations, which are kept until you delete them or your account. One exception: if Roman sends you an urgent medical safety reply or an eating-disorder safety reply, your coach sees the message that prompted it, so they can check in with you.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText('Data residency')).toBeNull();
    expect(screen.queryByText('US East')).toBeNull();
  });

  it('never promises a fixed-period Roman deletion (owner 10-01 20:32 / OR-110-1: chats are kept until the client deletes them or the account)', async () => {
    const screen = await renderScreen();
    // Built from numbers so the retired period never appears as text in the repo (114-S).
    const retired = new RegExp(`${18 * 10}[- ]days?`, 'i');
    expect(screen.queryByText(retired)).toBeNull();
    expect(screen.getByText(/kept until you delete them or your account/)).toBeTruthy();
    expect(SCREEN_SRC).not.toMatch(retired);
    expect(SCREEN_SRC).not.toMatch(/deleted after/);
  });

  it('offline: names the Privacy Policy, says to connect and tap again, does not try to open, reports nothing', async () => {
    netinfo.__setState({ isConnected: false, isInternetReachable: false });
    const screen = await renderScreen();
    await tap(screen, 'trust-link-privacy');
    await waitFor(() => expect(screen.getByTestId('trust-link-failure')).toBeTruthy());

    expect(shownMessage(screen)).toBe(
      'This phone is offline, so the Privacy Policy did not open. Connect to Wi-Fi or mobile data, then tap the link again.',
    );
    expect(screen.getByTestId('trust-link-failure-message').props.accessibilityRole).toBe('alert');
    expect(screen.queryByTestId('trust-link-failure-address')).toBeNull();
    expect(canOpen).not.toHaveBeenCalled();
    expect(openUrl).not.toHaveBeenCalled();
    expect(mockCaptureError).not.toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();

    // Back online: tapping again opens the page and the notice goes away.
    netinfo.__setState({ isConnected: true, isInternetReachable: true });
    await tap(screen, 'trust-link-privacy');
    await waitFor(() =>
      expect(openUrl).toHaveBeenCalledWith('https://app.trygrowthproject.com/privacy'),
    );
    await waitFor(() => expect(screen.queryByTestId('trust-link-failure')).toBeNull());
  });

  it('offline: the help centre notice names the help centre', async () => {
    netinfo.__setState({ isConnected: false });
    const screen = await renderScreen();
    await tap(screen, 'trust-link-help');
    await waitFor(() => expect(screen.getByTestId('trust-link-failure')).toBeTruthy());
    expect(shownMessage(screen)).toBe(
      'This phone is offline, so the help center did not open. Connect to Wi-Fi or mobile data, then tap the link again.',
    );
  });

  it('a failed reachability probe alone does not block the tap (the browser opens)', async () => {
    netinfo.__setState({ isConnected: true, isInternetReachable: false });
    const screen = await renderScreen();
    await tap(screen, 'trust-link-privacy');
    await waitFor(() =>
      expect(openUrl).toHaveBeenCalledWith('https://app.trygrowthproject.com/privacy'),
    );
    expect(screen.queryByTestId('trust-link-failure')).toBeNull();
  });

  it('open rejected while the internet is unreachable: offline copy, not reported', async () => {
    netinfo.__setState({ isConnected: true, isInternetReachable: false });
    openUrl.mockRejectedValueOnce(new Error('The Internet connection appears to be offline.'));
    const screen = await renderScreen();
    await tap(screen, 'trust-link-consumer-health');
    await waitFor(() => expect(screen.getByTestId('trust-link-failure')).toBeTruthy());
    expect(shownMessage(screen)).toBe(
      'This phone is offline, so the Consumer Health Data Privacy Policy did not open. Connect to Wi-Fi or mobile data, then tap the link again.',
    );
    expect(mockCaptureError).not.toHaveBeenCalled();
  });

  it('the phone cannot open links (canOpenURL false): exact web address, selectable, Copy web address; reported without PII', async () => {
    canOpen.mockResolvedValue(false);
    mockSetString.mockResolvedValue(true);
    const screen = await renderScreen();
    await tap(screen, 'trust-link-consumer-health');
    await waitFor(() => expect(screen.getByTestId('trust-link-failure')).toBeTruthy());

    expect(shownMessage(screen)).toBe(
      'This phone could not open the Consumer Health Data Privacy Policy in a web browser. Open any browser, on this phone or another device, and go to the address below.',
    );
    const address = screen.getByTestId('trust-link-failure-address');
    expect(address.props.children).toBe('https://app.trygrowthproject.com/consumer-health-privacy');
    expect(address.props.selectable).toBe(true);
    expect(openUrl).not.toHaveBeenCalled();
    expect(screen.queryByTestId('trust-link-failure-email')).toBeNull();
    expect(alertSpy).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('trust-link-failure-copy'));
    await waitFor(() =>
      expect(screen.getByTestId('trust-link-failure-copy-status').props.children).toBe(
        'Web address copied. Paste it into any browser.',
      ),
    );
    expect(mockSetString).toHaveBeenCalledWith(
      'https://app.trygrowthproject.com/consumer-health-privacy',
    );

    expect(mockCaptureError).toHaveBeenCalledTimes(1);
    const [, extras] = mockCaptureError.mock.calls[0];
    // Sol B-315-1: exactly the closed allowlist, nothing else.
    expect(extras).toEqual({
      event: 'trust_center.link_open_failed',
      link: 'consumer_health_policy',
      operation: 'can_open_url_false',
      cause: 'cannot_open',
      error_class: 'none',
      platform: 'ios',
      reference: expect.stringMatching(/^[0-9a-f]{8}$/),
    });
  });

  it('the phone cannot open links (openURL rejects): the Privacy Policy address, and the report carries no query string or email', async () => {
    openUrl.mockRejectedValueOnce(
      new Error(
        "Could not open URL 'https://app.trygrowthproject.com/privacy?token=abc123#frag' for jane.doe@example.com: No Activity found",
      ),
    );
    const screen = await renderScreen();
    await tap(screen, 'trust-link-privacy');
    await waitFor(() => expect(screen.getByTestId('trust-link-failure')).toBeTruthy());

    expect(shownMessage(screen)).toBe(
      'This phone could not open the Privacy Policy in a web browser. Open any browser, on this phone or another device, and go to the address below.',
    );
    expect(screen.getByTestId('trust-link-failure-address').props.children).toBe(
      'https://app.trygrowthproject.com/privacy',
    );

    expect(mockCaptureError).toHaveBeenCalledTimes(1);
    const [err, extras] = mockCaptureError.mock.calls[0];
    expect(extras).toEqual({
      event: 'trust_center.link_open_failed',
      link: 'privacy_policy',
      operation: 'open_url_rejected',
      cause: 'cannot_open',
      error_class: 'error',
      platform: 'ios',
      reference: expect.stringMatching(/^[0-9a-f]{8}$/),
    });
    const sent = `${String(err.name)} ${String(err.message)} ${JSON.stringify(extras)}`;
    for (const leaked of ['token', 'abc123', 'frag', 'jane.doe', 'example.com', '@', '?', 'No Activity found']) {
      expect(sent).not.toContain(leaked);
    }
    // The stack holds only code frames (file paths may contain '@'), never the native text.
    for (const leaked of ['token', 'abc123', 'jane.doe', 'example.com', 'No Activity found']) {
      expect(String(err.stack)).not.toContain(leaked);
    }
  });

  it('copy failure says how to select the address instead', async () => {
    canOpen.mockResolvedValue(false);
    mockSetString.mockRejectedValue(new Error('clipboard unavailable'));
    const screen = await renderScreen();
    await tap(screen, 'trust-link-privacy');
    await waitFor(() => expect(screen.getByTestId('trust-link-failure-copy')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('trust-link-failure-copy'));
    await waitFor(() =>
      expect(screen.getByTestId('trust-link-failure-copy-status').props.children).toBe(
        'The web address could not be copied. Press and hold the address to select it.',
      ),
    );
  });

  it('anything else (canOpenURL rejects): the address, the support email and a reference that matches the Sentry report; Email support opens a draft', async () => {
    canOpen.mockRejectedValue(new Error('Unable to open URL: https://app.trygrowthproject.com/privacy?x=1'));
    const screen = await renderScreen();
    await tap(screen, 'trust-link-privacy');
    await waitFor(() => expect(screen.getByTestId('trust-link-failure')).toBeTruthy());

    const message = shownMessage(screen);
    const match = /mention reference ([0-9a-f]{8})\.$/.exec(message);
    expect(match).not.toBeNull();
    const reference = match![1];
    expect(message).toBe(
      `The Privacy Policy did not open on this phone. Open any browser and go to the address below. If it still does not open, email ${supportEmail()} and mention reference ${reference}.`,
    );
    expect(screen.getByTestId('trust-link-failure-address').props.children).toBe(
      'https://app.trygrowthproject.com/privacy',
    );
    expect(openUrl).not.toHaveBeenCalled();

    expect(mockCaptureError).toHaveBeenCalledTimes(1);
    const [err, extras] = mockCaptureError.mock.calls[0];
    expect(err.name).toBe('TrustCenterLinkError');
    expect(err.message).toBe('Trust & Privacy link did not open (privacy_policy, can_open_url_rejected)');
    expect(extras).toEqual({
      event: 'trust_center.link_open_failed',
      link: 'privacy_policy',
      operation: 'can_open_url_rejected',
      cause: 'unexpected',
      error_class: 'error',
      platform: 'ios',
      reference,
    });
    expect(JSON.stringify(extras)).not.toContain(supportEmail());
    expect(JSON.stringify(extras)).not.toContain('Unable to open URL');

    await fireEvent.press(screen.getByTestId('trust-link-failure-email'));
    await waitFor(() => expect(openUrl).toHaveBeenCalledTimes(1));
    expect(openUrl).toHaveBeenCalledWith(
      `mailto:${supportEmail()}?subject=${encodeURIComponent(
        `Trust & Privacy: the Privacy Policy did not open (reference ${reference})`,
      )}`,
    );
    expect(screen.queryByTestId('trust-link-failure-support')).toBeNull();
  });

  it('anything else, and no email app opens: the shared support email fallback shows the address with Copy and Try again', async () => {
    canOpen.mockRejectedValue(new Error('boom'));
    openUrl.mockRejectedValueOnce(new Error('no mail app'));
    const screen = await renderScreen();
    await tap(screen, 'trust-link-help');
    await waitFor(() => expect(screen.getByTestId('trust-link-failure-email')).toBeTruthy());
    expect(shownMessage(screen)).toMatch(/^The help center did not open on this phone\./);
    await fireEvent.press(screen.getByTestId('trust-link-failure-email'));
    await waitFor(() => expect(screen.getByTestId('trust-link-failure-support')).toBeTruthy());
    expect(screen.getByTestId('trust-link-failure-support-address').props.children).toBe(
      supportEmail(),
    );
    expect(screen.getByTestId('trust-link-failure-support-retry')).toBeTruthy();
    // Quiet Luxury: the shared fallback shown in this flow has no first person either.
    const status: string = screen.getByTestId('trust-link-failure-support-status').props.children;
    expect(status).toBe(
      'This phone could not open an email app. Copy the address below and email support from any email app or device.',
    );
    expect(status).not.toMatch(/\b(we|us|our|ours|i|me|my)\b/i);
  });

  it('the old generic alert copy is gone from the screen', () => {
    expect(SCREEN_SRC).not.toContain('Could not open this page right now');
    expect(SCREEN_SRC).not.toMatch(/try again later/i);
    expect(SCREEN_SRC).toContain('openTrustCenterLink(link)');
  });
});

describe('link failure copy rules (OR-112-15)', () => {
  const causes = ['offline', 'cannot_open', 'unexpected'] as const;

  it('every link and cause names the page, has a next step, and no generic, first-person or exclaiming copy', () => {
    const { linkFailureMessage, LINK_FAILURE_ACTIONS } = failureLib();
    const all: string[] = [...(Object.values(LINK_FAILURE_ACTIONS) as string[])];
    for (const link of trustCenterLinks()) {
      for (const cause of causes) {
        const message: string = linkFailureMessage(link, {
          cause,
          step: 'unexpected',
          reference: cause === 'unexpected' ? 'ab12cd34' : null,
        });
        all.push(message);
        expect(message).toMatch(new RegExp(`\\b[Tt]he ${link.pageName}\\b`));
        if (cause === 'offline') expect(message).toContain('tap the link again');
        if (cause === 'cannot_open') expect(message).toContain('go to the address below');
        if (cause === 'unexpected') {
          expect(message).toContain(supportEmail());
          expect(message).toContain('reference ab12cd34');
        }
      }
    }
    for (const text of all) {
      expect(text).not.toMatch(/please try again later|try again later|could not open this page|something went wrong/i);
      expect(text).not.toMatch(/\b(we|us|our|ours|i|me|my)\b/i);
      expect(text).not.toContain('!');
    }
  });

  it('names each page as it is labelled', () => {
    expect(trustCenterLinks().map((l) => l.pageName)).toEqual([
      'Privacy Policy',
      'Consumer Health Data Privacy Policy',
      'Terms of Service',
      'help center',
    ]);
  });

  it('Sol B-315-1: no free-form text scrubber remains; the error class is an enum decided without reading text', () => {
    const lib = failureLib();
    expect(lib.sentrySafeText).toBeUndefined();
    expect(lib.newLinkFailureReference()).toMatch(/^[0-9a-f]{8}$/);
    expect(lib.LINK_FAILURE_REPORT_KEYS).toEqual(['event', 'link', 'operation', 'cause', 'error_class', 'platform', 'reference']);
    expect(lib.linkErrorClassOf(undefined)).toBe('none');
    expect(lib.linkErrorClassOf(new TypeError('Jane'))).toBe('type_error');
    expect(lib.linkErrorClassOf(new RangeError('Jane'))).toBe('range_error');
    expect(lib.linkErrorClassOf(new Error('Jane'))).toBe('error');
    expect(lib.linkErrorClassOf('Jane')).toBe('string');
    expect(lib.linkErrorClassOf({ message: 'Jane' })).toBe('other');
  });

  it('openTrustCenterLink never rejects, even when the error reporter throws', async () => {
    const { openTrustCenterLink } = failureLib();
    netinfo.__reset();
    const canOpen = jest.spyOn(Linking, 'canOpenURL').mockRejectedValue(new Error('boom'));
    mockCaptureError.mockImplementation(() => {
      throw new Error('sentry down');
    });
    try {
      const failure = await openTrustCenterLink(trustCenterLinks()[0]);
      expect(failure).toMatchObject({ cause: 'unexpected', step: 'can_open_url_rejected' });
      expect(failure.reference).toMatch(/^[0-9a-f]{8}$/);
    } finally {
      canOpen.mockRestore();
      mockCaptureError.mockReset();
    }
  });
});
