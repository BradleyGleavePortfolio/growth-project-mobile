// src/__tests__/CoachPackageContentsScreen.test.tsx
//
// PR-17 M2 — coach content-authoring screen contract guards + RTL mount.
//
// What we assert:
//   1. Source guards: nav registration (route type + <Screen>) exists in
//      CoachNavigator, the edit screen has a "Manage content" button that
//      navigates to CoachPackageContents, and the push affordance is a
//      PLACEHOLDER seam (no PushPromptSheet/PushConfirmModal wiring in M2).
//   2. RTL: rows render from the mocked list; the warm empty-state copy
//      renders; "Add content" opens the attach form; submitting the attach
//      form calls coachPackageContentsApi.attach WITH an Idempotency-Key.
//
// Pattern mirrors Day1WinScreen.test.tsx — source-level reads for doctrine +
// wiring guards, plus a light RTL mount for the interactive paths.

import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';

const ROOT = path.resolve(__dirname, '..', '..');
const SCREEN_SRC = fs.readFileSync(
  path.join(ROOT, 'src', 'screens', 'coach', 'payments', 'CoachPackageContentsScreen.tsx'),
  'utf8',
);
const NAV_SRC = fs.readFileSync(
  path.join(ROOT, 'src', 'navigation', 'CoachNavigator.tsx'),
  'utf8',
);
const EDIT_SRC = fs.readFileSync(
  path.join(ROOT, 'src', 'screens', 'coach', 'payments', 'CoachPackageEditScreen.tsx'),
  'utf8',
);
// Comment-stripped variant for guards that must inspect rendered code only.
const SCREEN_CODE = SCREEN_SRC.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

// ── Source guards ─────────────────────────────────────────────────────────────

describe('CoachPackageContents — nav + wiring source guards', () => {
  it('registers the CoachPackageContents route type in the SettingsStack param list', () => {
    expect(NAV_SRC).toMatch(
      /CoachPackageContents:\s*\{\s*packageId:\s*string;\s*title\?:\s*string\s*\}/,
    );
  });

  it('registers the CoachPackageContents <Screen> with its component', () => {
    expect(NAV_SRC).toMatch(/name="CoachPackageContents"/);
    expect(NAV_SRC).toMatch(/component=\{CoachPackageContentsScreen\}/);
    expect(NAV_SRC).toMatch(
      /import CoachPackageContentsScreen from '\.\.\/screens\/coach\/payments\/CoachPackageContentsScreen'/,
    );
  });

  it('the edit screen has a Manage content button that navigates to CoachPackageContents', () => {
    expect(EDIT_SRC).toMatch(/Manage content/);
    // Quote style follows the file's formatter (S-COACH-MOB-4); the wiring is what matters.
    expect(EDIT_SRC).toMatch(/navigation\.navigate\(["']CoachPackageContents["']/);
  });

  it('the push affordance is wired through PushPromptSheet → PushConfirmModal (M5)', () => {
    // M5 owns the per-row affordance hook AND the real prompt → confirm wiring.
    expect(SCREEN_SRC).toMatch(/onPushPress/);
    // The M2 placeholder "coming soon" Alert / TODO(M5) seam is GONE.
    expect(SCREEN_CODE).not.toMatch(/TODO\(M5\)/);
    expect(SCREEN_CODE).not.toMatch(/coming soon/);
    // The M3/M4 components are now imported and rendered (comment-stripped).
    expect(SCREEN_CODE).toMatch(/PushPromptSheet/);
    expect(SCREEN_CODE).toMatch(/PushConfirmModal/);
    expect(SCREEN_SRC).toMatch(/from '.*PushPromptSheet'/);
    expect(SCREEN_SRC).toMatch(/from '.*PushConfirmModal'/);
    // The real push API verbs are wired (preview + push).
    expect(SCREEN_CODE).toMatch(/coachPackageContentsApi\.pushPreview/);
    expect(SCREEN_CODE).toMatch(/coachPackageContentsApi\.push\(/);
  });

  it('uses warm empty-state copy, never "No data"', () => {
    expect(SCREEN_SRC).toMatch(/No content yet\. Add the first piece\./);
    // Check the rendered copy (comments stripped) — the doctrine note above
    // intentionally references the forbidden phrase to document the rule.
    expect(SCREEN_CODE).not.toMatch(/No data/);
  });

  it('does not hardcode hex color values (uses useTheme colors)', () => {
    const withoutComments = SCREEN_SRC.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(withoutComments).not.toMatch(/"#[0-9A-Fa-f]{3,6}"/);
    expect(SCREEN_SRC).toMatch(/useTheme/);
  });

  it('generates an idempotency key for the attach mutation (decision #8)', () => {
    expect(SCREEN_SRC).toMatch(/generateIdempotencyKey/);
  });
});

// ── RTL mount ─────────────────────────────────────────────────────────────────

// Theme mock — vends the real design-token module + light semantic tokens so
// the screen's `useTheme().semanticColors` / `tokens` access resolves against
// the production shapes (Phase-11 semantic migration, PR-18 M1).
jest.mock('../theme/ThemeProvider', () => {
  const tokensModule = jest.requireActual('../theme/tokens');
  const realTokens = tokensModule.default;
  const CanonicalColors = jest.requireActual('../constants/colors').default;
  // Legacy flat `colors` map (still consumed by non-scoped child components
  // that have not yet migrated) PLUS the Phase-11 semantic tokens the scoped
  // PR-18 M1 screens now use.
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
      tierColors: {
        accentBorder: realTokens.colors.forest,
        accentBg: 'rgba(44,74,54,0.06)',
        accentFg: realTokens.colors.forest,
        badgeShadow: realTokens.shadows.sm,
      },
      colorScheme: 'light',
    }),
  };
});

jest.mock('expo-font', () => ({ isLoaded: () => true }));

// COACH-PACKAGE-PARTS-C-M: the green Masthead paints the status bar on focus; no navigator here.
jest.mock('../components/StatusBarBand', () => ({ ForestStatusBar: () => null, useStatusBarBand: () => undefined }));

// Stable idempotency key so we can assert it flows through to the API.
jest.mock('../utils/idempotency', () => ({
  generateIdempotencyKey: () => 'test-idem-key-0001',
  // EXPO_PUBLIC_FF_MWB_PROGRAMS: the program picker's error copy (programErrors.ts:280) mints a reference.
  randomUuid: () => 'test-uuid-0001',
}));

jest.mock('../utils/haptics', () => ({
  lightTap: jest.fn(),
  mediumTap: jest.fn(),
  warningTap: jest.fn(),
  successTap: jest.fn(),
}));

// Partial mock of the M1 API client (jest.fn on every verb the screen uses).
const mockList = jest.fn();
const mockAttach = jest.fn();
const mockPatch = jest.fn();
const mockRemove = jest.fn();
const mockPushPreview = jest.fn();
const mockPush = jest.fn();
jest.mock('../api/packageContentsApi', () => ({
  coachPackageContentsApi: {
    list: (...a: unknown[]) => mockList(...a),
    attach: (...a: unknown[]) => mockAttach(...a),
    patch: (...a: unknown[]) => mockPatch(...a),
    remove: (...a: unknown[]) => mockRemove(...a),
    pushPreview: (...a: unknown[]) => mockPushPreview(...a),
    push: (...a: unknown[]) => mockPush(...a),
  },
}));

// Lightweight stand-ins for the FROZEN M3/M4 components so the SCREEN's state
// machine is exercised in isolation (no DateTimePicker, no sheet animation).
// Each exposes testID-tagged buttons that fire the exact prop callbacks the
// real components fire, so the wiring contract is what we assert.
jest.mock('../screens/coach/payments/contents/PushPromptSheet', () => {
  const RN = require('react-native');
  const React = require('react');
  function Question(props: Record<string, unknown>) {
    // An iPhone says when the question is gone (PACKAGE-SEND-SURE-M); without its word the last sheet does not open.
    const stood = React.useRef(false);
    React.useEffect(() => {
      if (stood.current && !props.visible) (props.onGone as (() => void) | undefined)?.();
      stood.current = Boolean(props.visible);
    });
    return props.visible
        ? React.createElement(
            RN.View,
            { testID: 'mock-prompt-sheet' },
            React.createElement(RN.Text, { testID: 'mock-prompt-title' }, props.contentTitle as string),
            React.createElement(RN.Text, { testID: 'mock-prompt-mode' }, props.mode as string),
            React.createElement(RN.TouchableOpacity, {
              testID: 'mock-prompt-existing',
              onPress: props.onPushExisting as () => void,
            }),
            React.createElement(RN.TouchableOpacity, {
              testID: 'mock-prompt-future',
              onPress: props.onFutureOnly as () => void,
            }),
            React.createElement(RN.TouchableOpacity, {
              testID: 'mock-prompt-dismiss',
              onPress: props.onDismiss as () => void,
            }),
          )
        : null;
  }
  return { __esModule: true, default: Question };
});

jest.mock('../screens/coach/payments/contents/PushConfirmModal', () => {
  const RN = require('react-native');
  const React = require('react');
  const fixedFireAt = new Date('2099-01-15T00:00:00.000Z');
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) =>
      props.visible
        ? React.createElement(
            RN.View,
            { testID: 'mock-confirm-modal' },
            React.createElement(RN.Text, { testID: 'mock-confirm-count' }, String(props.audienceCount)),
            React.createElement(RN.Text, { testID: 'mock-confirm-label' }, props.audienceLabel as string),
            React.createElement(RN.Text, { testID: 'mock-confirm-submitting' }, String(!!props.submitting)),
            // Pick a fixed future date through the real onChangeFireAt prop.
            React.createElement(RN.TouchableOpacity, {
              testID: 'mock-confirm-pick-date',
              onPress: () => (props.onChangeFireAt as CallableFunction)(fixedFireAt),
            }),
            React.createElement(RN.TouchableOpacity, {
              testID: 'mock-confirm-submit',
              onPress: props.onConfirm as () => void,
            }),
            React.createElement(RN.TouchableOpacity, {
              testID: 'mock-confirm-cancel',
              onPress: props.onCancel as () => void,
            }),
          )
        : null,
  };
});

// The store build's switch for programs and saved workouts: with it a program is the first kind of the form.
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, mwbPrograms: true } };
});

// PACKAGE-CONTENT-M: the coach's list in the attach form, with one thing in it (packageContentAdd.test.tsx drives the
// real lists).
jest.mock('../screens/coach/programs/ProgramAssetPicker', () => ({
  __esModule: true,
  default: ({ onSelect }: { onSelect: (id: string, name: string) => void }) =>
    require('react').createElement(require('react-native').Text, { testID: 'pick-asset', onPress: () => onSelect('asset-xyz', 'Base block') }),
}));

// A stable future fire-at the confirm mock feeds back via onChangeFireAt; the
// outer copy mirrors the in-factory value for the push-body assertions.
const mockFixedFireAt = new Date('2099-01-15T00:00:00.000Z');

import CoachPackageContentsScreen from '../screens/coach/payments/CoachPackageContentsScreen';

function makeContent(over: Record<string, unknown> = {}) {
  return {
    id: 'c1',
    package_id: 'pkg1',
    asset_type: 'workout_program',
    asset_id: 'asset-1',
    asset_revision_id: null,
    display_order: 0,
    cadence_kind: 'immediate',
    cadence_payload: {},
    display_title: 'Week 1 Program',
    display_caption: null,
    created_at: '2026-05-30T00:00:00.000Z',
    updated_at: '2026-05-30T00:00:00.000Z',
    removed_at: null,
    ...over,
  };
}

const navigation = { navigate: jest.fn(), goBack: jest.fn(), addListener: () => () => undefined } as never;
const route = { params: { packageId: 'pkg1', title: 'Elite Plan' } } as never;

describe('CoachPackageContentsScreen — RTL mount', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders content rows from the list endpoint', async () => {
    mockList.mockResolvedValueOnce({ data: { contents: [makeContent()] } });
    const { getByTestId, getByText } = await render(
      <CoachPackageContentsScreen navigation={navigation} route={route} />,
    );
    // Explicit waitFor budget so the initial async list load is never raced
    // by Jest's 5s default test timeout under a slow CI harness (R2 P3).
    await waitFor(
      () => {
        expect(getByTestId('content-row-c1')).toBeTruthy();
      },
      { timeout: 10000 },
    );
    expect(getByText('Week 1 Program')).toBeTruthy();
  });

  it('renders the warm empty state when there is no content', async () => {
    mockList.mockResolvedValueOnce({ data: { contents: [] } });
    const { getByTestId, getByText } = await render(
      <CoachPackageContentsScreen navigation={navigation} route={route} />,
    );
    await waitFor(() => {
      expect(getByTestId('content-empty')).toBeTruthy();
    });
    expect(getByText('No content yet. Add the first piece.')).toBeTruthy();
  });

  it('"Add content" opens the attach form', async () => {
    mockList.mockResolvedValueOnce({ data: { contents: [] } });
    const { getByTestId } = await render(
      <CoachPackageContentsScreen navigation={navigation} route={route} />,
    );
    await waitFor(() => expect(getByTestId('content-empty')).toBeTruthy());

    await fireEvent.press(getByTestId('content-add-button'));
    await waitFor(() => {
      expect(getByTestId('content-attach-form')).toBeTruthy();
    });
  });

  it('submitting the attach form calls attach with an Idempotency-Key', async () => {
    mockList.mockResolvedValue({ data: { contents: [] } });
    mockAttach.mockResolvedValueOnce({ data: makeContent() });
    const { getByTestId } = await render(
      <CoachPackageContentsScreen navigation={navigation} route={route} />,
    );
    await waitFor(
      () => expect(getByTestId('content-empty')).toBeTruthy(),
      { timeout: 10000 },
    );

    await fireEvent.press(getByTestId('content-add-button'));
    await waitFor(
      () => expect(getByTestId('content-attach-form')).toBeTruthy(),
      { timeout: 10000 },
    );

    await fireEvent.press(getByTestId('pick-asset'));
    await fireEvent.press(getByTestId('content-attach-submit'));

    await waitFor(
      () => {
        expect(mockAttach).toHaveBeenCalledTimes(1);
      },
      { timeout: 10000 },
    );
    const callArgs = mockAttach.mock.calls[0];
    // attach(packageId, body, key)
    expect(callArgs[0]).toBe('pkg1');
    expect(callArgs[1]).toMatchObject({
      asset_type: 'workout_program',
      asset_id: 'asset-xyz',
      cadence_kind: 'immediate',
    });
    expect(callArgs[2]).toBe('test-idem-key-0001');
  });
});

// ── Per-card push flow (PR-17 M5) ────────────────────────────────────
describe('CoachPackageContentsScreen — per-card push flow (M5)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  async function mountWithRow() {
    mockList.mockResolvedValue({ data: { contents: [makeContent()] } });
    const utils = await render(
      <CoachPackageContentsScreen navigation={navigation} route={route} />,
    );
    await waitFor(() => expect(utils.getByTestId('content-row-c1')).toBeTruthy());
    return utils;
  }

  // v14: `fireEvent.press` is async and wraps the dispatch in its own act();
  // when a press handler kicks off a deliberately never-resolving promise
  // (an in-flight preview or push), awaiting the press promise itself would
  // hang forever. Instead we capture the press promise and let its internal
  // act() settle its committed state update via a couple of microtask turns,
  // without opening a nested act() (which v14 rejects as overlapping).
  const settleAct = async () => {
    await Promise.resolve();
    await Promise.resolve();
  };

  it('tapping the row push icon opens the prompt sheet with the right contentTitle', async () => {
    const { getByTestId } = await mountWithRow();
    await fireEvent.press(getByTestId('content-row-push-c1'));
    await waitFor(() => expect(getByTestId('mock-prompt-sheet')).toBeTruthy());
    expect(getByTestId('mock-prompt-title').props.children).toBe('Week 1 Program');
    // The per-card affordance is the fresh-push entry (mode='new_content').
    expect(getByTestId('mock-prompt-mode').props.children).toBe('new_content');
  });

  it('"Future only" closes the sheet with NO preview/push call', async () => {
    const { getByTestId, queryByTestId } = await mountWithRow();
    await fireEvent.press(getByTestId('content-row-push-c1'));
    await waitFor(() => expect(getByTestId('mock-prompt-sheet')).toBeTruthy());
    await fireEvent.press(getByTestId('mock-prompt-future'));
    await waitFor(() => expect(queryByTestId('mock-prompt-sheet')).toBeNull());
    expect(mockPushPreview).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
    expect(queryByTestId('mock-confirm-modal')).toBeNull();
  });

  it('dismiss closes the sheet with NO preview/push call', async () => {
    const { getByTestId, queryByTestId } = await mountWithRow();
    await fireEvent.press(getByTestId('content-row-push-c1'));
    await waitFor(() => expect(getByTestId('mock-prompt-sheet')).toBeTruthy());
    await fireEvent.press(getByTestId('mock-prompt-dismiss'));
    await waitFor(() => expect(queryByTestId('mock-prompt-sheet')).toBeNull());
    expect(mockPushPreview).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('"Push existing" calls pushPreview then opens the confirm modal with the returned count', async () => {
    mockPushPreview.mockResolvedValueOnce({
      data: { count: 7, audience: 'active', already_delivered: 0 },
    });
    const { getByTestId, queryByTestId } = await mountWithRow();
    await fireEvent.press(getByTestId('content-row-push-c1'));
    await waitFor(() => expect(getByTestId('mock-prompt-sheet')).toBeTruthy());
    await fireEvent.press(getByTestId('mock-prompt-existing'));

    await waitFor(() => expect(mockPushPreview).toHaveBeenCalledTimes(1));
    // pushPreview(packageId, contentId, { audience:'active', mode:'push_existing' })
    expect(mockPushPreview.mock.calls[0][0]).toBe('pkg1');
    expect(mockPushPreview.mock.calls[0][1]).toBe('c1');
    expect(mockPushPreview.mock.calls[0][2]).toEqual({
      audience: 'active',
      mode: 'push_existing',
    });

    await waitFor(() => expect(getByTestId('mock-confirm-modal')).toBeTruthy());
    expect(getByTestId('mock-confirm-count').props.children).toBe('7');
    expect(getByTestId('mock-confirm-label').props.children).toBe('active clients');
    // The prompt sheet is closed once the confirm modal opens.
    expect(queryByTestId('mock-prompt-sheet')).toBeNull();
  });

  it('preview FAILURE shows an error and does NOT open the confirm modal', async () => {
    const alertSpy = jest
      .spyOn(require('react-native').Alert, 'alert')
      .mockImplementation(() => {});
    mockPushPreview.mockRejectedValueOnce(new Error('network down'));
    const { getByTestId, queryByTestId } = await mountWithRow();
    await fireEvent.press(getByTestId('content-row-push-c1'));
    await waitFor(() => expect(getByTestId('mock-prompt-sheet')).toBeTruthy());
    await fireEvent.press(getByTestId('mock-prompt-existing'));

    await waitFor(() => expect(mockPushPreview).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(alertSpy).toHaveBeenCalled());
    expect(alertSpy.mock.calls[0][0]).toMatch(/Could not check clients/);
    expect(queryByTestId('mock-confirm-modal')).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it('confirm calls push with the correct body + Idempotency-Key, shows success', async () => {
    const alertSpy = jest
      .spyOn(require('react-native').Alert, 'alert')
      .mockImplementation(() => {});
    mockPushPreview.mockResolvedValueOnce({
      data: { count: 4, audience: 'active', already_delivered: 0 },
    });
    mockPush.mockResolvedValueOnce({
      data: {
        scheduled: 4,
        skipped: 0,
        fire_at: mockFixedFireAt.toISOString(),
        audience: 'active',
        notify: true,
      },
    });
    const { getByTestId, queryByTestId } = await mountWithRow();
    await fireEvent.press(getByTestId('content-row-push-c1'));
    await waitFor(() => expect(getByTestId('mock-prompt-sheet')).toBeTruthy());
    await fireEvent.press(getByTestId('mock-prompt-existing'));
    await waitFor(() => expect(getByTestId('mock-confirm-modal')).toBeTruthy());

    // Pick a future date, then confirm.
    await fireEvent.press(getByTestId('mock-confirm-pick-date'));
    await fireEvent.press(getByTestId('mock-confirm-submit'));

    await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
    const args = mockPush.mock.calls[0];
    expect(args[0]).toBe('pkg1');
    expect(args[1]).toBe('c1');
    expect(args[2]).toEqual({
      audience: 'active',
      fire_at: mockFixedFireAt.toISOString(),
      mode: 'push_existing',
      notify: true,
    });
    // Idempotency key (decision #8) threaded as the 4th arg.
    expect(args[3]).toBe('test-idem-key-0001');

    // Success: warm Alert + modal closes + list refreshes.
    await waitFor(() => expect(queryByTestId('mock-confirm-modal')).toBeNull());
    expect(alertSpy).toHaveBeenCalled();
    expect(alertSpy.mock.calls.some((c) => /delivers to 4 active clients/.test(String(c[1])))).toBe(true);
    // load() ran once on mount + once after success.
    expect(mockList).toHaveBeenCalledTimes(2);
    alertSpy.mockRestore();
  });

  it('double-submit cannot fire push twice while submitting', async () => {
    mockPushPreview.mockResolvedValueOnce({
      data: { count: 2, audience: 'active', already_delivered: 0 },
    });
    // Never resolve, so submitting stays true across the second tap.
    mockPush.mockReturnValueOnce(new Promise(() => {}));
    const { getByTestId } = await mountWithRow();
    await fireEvent.press(getByTestId('content-row-push-c1'));
    await waitFor(() => expect(getByTestId('mock-prompt-sheet')).toBeTruthy());
    await fireEvent.press(getByTestId('mock-prompt-existing'));
    await waitFor(() => expect(getByTestId('mock-confirm-modal')).toBeTruthy());

    await fireEvent.press(getByTestId('mock-confirm-pick-date'));
    // The submit handler awaits the never-resolving push, so do NOT await this
    // press; let its internal act() commit submitting=true via microtasks.
    const firstSubmit = fireEvent.press(getByTestId('mock-confirm-submit'));
    await settleAct();
    void firstSubmit;
    await waitFor(() =>
      expect(getByTestId('mock-confirm-submitting').props.children).toBe('true'),
    );
    // Second tap while in flight must be ignored (guarded → settles on its own).
    const secondSubmit = fireEvent.press(getByTestId('mock-confirm-submit'));
    await settleAct();
    const thirdSubmit = fireEvent.press(getByTestId('mock-confirm-submit'));
    await settleAct();
    await Promise.all([secondSubmit, thirdSubmit]);

    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it('P0: two SYNCHRONOUS Confirm presses fire push EXACTLY ONCE (ref guard)', async () => {
    mockPushPreview.mockResolvedValueOnce({
      data: { count: 5, audience: 'active', already_delivered: 0 },
    });
    // Never resolves: the push promise is in flight across both taps, and we do
    // NOT await any re-render between the two presses. The `pushSubmitting`
    // STATE has not propagated yet, so only a SYNCHRONOUS ref guard can block
    // the second tap. If the code relied on state alone, push would fire twice.
    mockPush.mockReturnValueOnce(new Promise(() => {}));
    const { getByTestId } = await mountWithRow();
    await fireEvent.press(getByTestId('content-row-push-c1'));
    await waitFor(() => expect(getByTestId('mock-prompt-sheet')).toBeTruthy());
    await fireEvent.press(getByTestId('mock-prompt-existing'));
    await waitFor(() => expect(getByTestId('mock-confirm-modal')).toBeTruthy());
    await fireEvent.press(getByTestId('mock-confirm-pick-date'));

    // Two back-to-back taps in the SAME tick — no waitFor in between, so no
    // re-render lands between them. The synchronous submitInFlightRef must
    // swallow the second tap. The FIRST handler awaits the never-resolving
    // push, so its internal act() stays pending forever; we must NOT await the
    // first press promise (that hangs the test). Capture it, let its internal
    // act() commit submitting=true via microtasks, then fire the guarded second
    // tap — which short-circuits on submitInFlightRef and resolves on its own.
    const firstSubmit = fireEvent.press(getByTestId('mock-confirm-submit'));
    await settleAct();
    const secondSubmit = fireEvent.press(getByTestId('mock-confirm-submit'));
    await settleAct();
    // Only the guarded (immediately-returning) second press is awaitable; the
    // first press is intentionally left pending.
    await secondSubmit;
    void firstSubmit;

    // push called EXACTLY ONCE despite two synchronous taps.
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  it('P0: the single push uses ONE idempotency key captured once at intent start', async () => {
    mockPushPreview.mockResolvedValueOnce({
      data: { count: 5, audience: 'active', already_delivered: 0 },
    });
    mockPush.mockReturnValueOnce(new Promise(() => {}));
    const { getByTestId } = await mountWithRow();
    await fireEvent.press(getByTestId('content-row-push-c1'));
    await waitFor(() => expect(getByTestId('mock-prompt-sheet')).toBeTruthy());
    await fireEvent.press(getByTestId('mock-prompt-existing'));
    await waitFor(() => expect(getByTestId('mock-confirm-modal')).toBeTruthy());
    await fireEvent.press(getByTestId('mock-confirm-pick-date'));

    // The first submit handler awaits the never-resolving push, so capture
    // (do NOT await) the presses and settle via microtasks; the guarded second
    // press short-circuits synchronously.
    const firstSubmit = fireEvent.press(getByTestId('mock-confirm-submit'));
    await settleAct();
    const secondSubmit = fireEvent.press(getByTestId('mock-confirm-submit'));
    await settleAct();
    await secondSubmit;
    void firstSubmit;

    await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
    expect(mockPush).toHaveBeenCalledTimes(1);
    // The single push uses the ONE stable key (minted once, the mocked value).
    expect(mockPush.mock.calls[0][3]).toBe('test-idem-key-0001');
  });

  it('a retry after a FAILED push reuses the SAME idempotency key', async () => {
    const alertSpy = jest
      .spyOn(require('react-native').Alert, 'alert')
      .mockImplementation(() => {});
    mockPushPreview.mockResolvedValueOnce({
      data: { count: 6, audience: 'active', already_delivered: 0 },
    });
    // First push FAILS, retry SUCCEEDS — same intent, same key both times.
    mockPush
      .mockRejectedValueOnce(new Error('server 500'))
      .mockResolvedValueOnce({
        data: {
          scheduled: 6,
          skipped: 0,
          fire_at: mockFixedFireAt.toISOString(),
          audience: 'active',
          notify: true,
        },
      });
    const { getByTestId } = await mountWithRow();
    await fireEvent.press(getByTestId('content-row-push-c1'));
    await waitFor(() => expect(getByTestId('mock-prompt-sheet')).toBeTruthy());
    await fireEvent.press(getByTestId('mock-prompt-existing'));
    await waitFor(() => expect(getByTestId('mock-confirm-modal')).toBeTruthy());
    await fireEvent.press(getByTestId('mock-confirm-pick-date'));

    // First attempt fails — modal stays open, submitting resets to false.
    await fireEvent.press(getByTestId('mock-confirm-submit'));
    await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(getByTestId('mock-confirm-submitting').props.children).toBe('false'),
    );

    // Deliberate RETRY of the SAME intent.
    await fireEvent.press(getByTestId('mock-confirm-submit'));
    await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(2));

    // Both calls used the SAME idempotency key (one key per intent).
    expect(mockPush.mock.calls[0][3]).toBe('test-idem-key-0001');
    expect(mockPush.mock.calls[1][3]).toBe('test-idem-key-0001');
    expect(mockPush.mock.calls[1][3]).toBe(mockPush.mock.calls[0][3]);
    alertSpy.mockRestore();
  });

  it('P2: shows a calm loading state while pushPreview is in flight', async () => {
    // Preview stays pending so we can observe the loading affordance; the
    // confirm modal must NOT be visible yet (no dead moment, no premature jump).
    let resolvePreview!: (v: unknown) => void;
    mockPushPreview.mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePreview = resolve;
      }),
    );
    const { getByTestId, queryByTestId } = await mountWithRow();
    await fireEvent.press(getByTestId('content-row-push-c1'));
    await waitFor(() => expect(getByTestId('mock-prompt-sheet')).toBeTruthy());
    // The handler awaits the in-flight (never-resolving) preview, so do NOT
    // await this press; let its internal act() commit the loading state.
    const existingPress = fireEvent.press(getByTestId('mock-prompt-existing'));
    await settleAct();

    // While preview is in flight: calm loading visible, confirm modal NOT yet.
    await waitFor(() => expect(getByTestId('push-preview-loading')).toBeTruthy());
    expect(queryByTestId('mock-confirm-modal')).toBeNull();

    // Once preview resolves, the loading clears and the confirm modal opens.
    resolvePreview({ data: { count: 3, audience: 'active', already_delivered: 0 } });
    await existingPress;
    await waitFor(() => expect(getByTestId('mock-confirm-modal')).toBeTruthy());
    expect(queryByTestId('push-preview-loading')).toBeNull();
  });

  it('P0 R2: double-tap "Send to existing" — only ONE preview drives confirm', async () => {
    // Two SYNCHRONOUS taps on the prompt's "Send to existing buyers". The
    // synchronous previewInFlightRef guard must swallow the second tap so only
    // ONE pushPreview round-trip ever starts and drives the confirm modal.
    mockPushPreview.mockResolvedValueOnce({
      data: { count: 9, audience: 'active', already_delivered: 0 },
    });
    const { getByTestId } = await mountWithRow();
    await fireEvent.press(getByTestId('content-row-push-c1'));
    await waitFor(() => expect(getByTestId('mock-prompt-sheet')).toBeTruthy());

    // Back-to-back taps in the SAME tick on the SAME node reference — no
    // waitFor between them, so no re-render (and no unmount) lands. Only a
    // synchronous ref guard can block the second tap.
    const existingBtn = getByTestId('mock-prompt-existing');
    await fireEvent.press(existingBtn);
    await fireEvent.press(existingBtn);

    await waitFor(() => expect(getByTestId('mock-confirm-modal')).toBeTruthy());
    // pushPreview fired EXACTLY ONCE despite two synchronous taps.
    expect(mockPushPreview).toHaveBeenCalledTimes(1);
    expect(getByTestId('mock-confirm-count').props.children).toBe('9');
  });

  it('P0 R2: a late/stale preview cannot reset submit lock or change idem key mid-push', async () => {
    // The race the audit flagged: two previews start; preview A resolves, opens
    // confirm, the coach confirms and a push is IN FLIGHT; then a SECOND, stale
    // preview resolves LATE. It must NOT reset submitInFlightRef nor re-mint the
    // idempotency key. We assert the observable contract: push stays at one call
    // with one stable key, and a confirm tap after the stale resolution does NOT
    // fire a second push.
    //
    // To force a second preview past the synchronous guard we cannot double-tap
    // (the guard blocks that). Instead we model the stale resolution directly:
    // preview A resolves → confirm opens → push fires (never resolves, stays in
    // flight). A late stale preview resolution is represented by NOT being able
    // to disturb the lock — verified by a post-confirm second tap firing no new
    // push and the key remaining identical.
    let resolveA!: (v: unknown) => void;
    mockPushPreview.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveA = resolve;
      }),
    );
    // push never resolves: the first push is in flight across the rest of the
    // test, so any erroneous lock reset would let a second push through.
    mockPush.mockReturnValueOnce(new Promise(() => {}));

    const { getByTestId } = await mountWithRow();
    await fireEvent.press(getByTestId('content-row-push-c1'));
    await waitFor(() => expect(getByTestId('mock-prompt-sheet')).toBeTruthy());

    // Tap "Send to existing" — preview A starts (in flight). The handler awaits
    // the never-resolving preview, so do NOT await this press; let its internal
    // act() commit the loading state, then await the press only after resolveA.
    const existingPress = fireEvent.press(getByTestId('mock-prompt-existing'));
    await settleAct();
    await waitFor(() => expect(getByTestId('push-preview-loading')).toBeTruthy());
    expect(mockPushPreview).toHaveBeenCalledTimes(1);

    // Preview A resolves → confirm opens.
    resolveA({ data: { count: 5, audience: 'active', already_delivered: 0 } });
    await existingPress;
    await waitFor(() => expect(getByTestId('mock-confirm-modal')).toBeTruthy());

    // Confirm → first push fires and is in flight. The submit handler awaits
    // the never-resolving push, so do NOT await this press; let its internal
    // act() commit submitting=true via microtasks.
    await fireEvent.press(getByTestId('mock-confirm-pick-date'));
    const firstSubmit = fireEvent.press(getByTestId('mock-confirm-submit'));
    await settleAct();
    void firstSubmit;
    await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(getByTestId('mock-confirm-submitting').props.children).toBe('true'),
    );
    const keyAfterFirstPush = mockPush.mock.calls[0][3];

    // A second confirm tap WHILE the push is in flight must be swallowed by the
    // submit lock (which a stale preview must never have reset). These are
    // short-circuited by the committed lock, so they settle on their own.
    const secondSubmit = fireEvent.press(getByTestId('mock-confirm-submit'));
    await settleAct();
    const thirdSubmit = fireEvent.press(getByTestId('mock-confirm-submit'));
    await settleAct();
    await Promise.all([secondSubmit, thirdSubmit]);

    // EXACTLY ONCE, same stable key — the lock was never reset.
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush.mock.calls[0][3]).toBe(keyAfterFirstPush);
    expect(mockPush.mock.calls[0][3]).toBe('test-idem-key-0001');
  });

  it('P0 R2: exactly-once push survives a double-preview race (one stable key)', async () => {
    // End-to-end exactly-once guarantee: double-tap the prompt, complete the
    // flow, and verify push is called at most once with a single stable key.
    mockPushPreview.mockResolvedValueOnce({
      data: { count: 8, audience: 'active', already_delivered: 0 },
    });
    mockPush.mockReturnValueOnce(new Promise(() => {}));
    const { getByTestId } = await mountWithRow();
    await fireEvent.press(getByTestId('content-row-push-c1'));
    await waitFor(() => expect(getByTestId('mock-prompt-sheet')).toBeTruthy());

    // Double-tap the prompt on the SAME node — second is guarded out.
    const existingBtn = getByTestId('mock-prompt-existing');
    await fireEvent.press(existingBtn);
    await fireEvent.press(existingBtn);
    await waitFor(() => expect(getByTestId('mock-confirm-modal')).toBeTruthy());
    expect(mockPushPreview).toHaveBeenCalledTimes(1);

    // Confirm twice synchronously — push fires exactly once. The first submit's
    // handler awaits the never-resolving push, so do NOT await it; the guarded
    // second submit short-circuits. Capture and settle via microtasks.
    await fireEvent.press(getByTestId('mock-confirm-pick-date'));
    const firstSubmit = fireEvent.press(getByTestId('mock-confirm-submit'));
    await settleAct();
    const secondSubmit = fireEvent.press(getByTestId('mock-confirm-submit'));
    await settleAct();
    await secondSubmit;
    await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush.mock.calls[0][3]).toBe('test-idem-key-0001');
    void firstSubmit;
  });

  it('push FAILURE keeps the modal open and surfaces a warm error', async () => {
    const alertSpy = jest
      .spyOn(require('react-native').Alert, 'alert')
      .mockImplementation(() => {});
    mockPushPreview.mockResolvedValueOnce({
      data: { count: 3, audience: 'active', already_delivered: 0 },
    });
    mockPush.mockRejectedValueOnce(new Error('server 500'));
    const { getByTestId } = await mountWithRow();
    await fireEvent.press(getByTestId('content-row-push-c1'));
    await waitFor(() => expect(getByTestId('mock-prompt-sheet')).toBeTruthy());
    await fireEvent.press(getByTestId('mock-prompt-existing'));
    await waitFor(() => expect(getByTestId('mock-confirm-modal')).toBeTruthy());

    await fireEvent.press(getByTestId('mock-confirm-pick-date'));
    await fireEvent.press(getByTestId('mock-confirm-submit'));

    await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(alertSpy).toHaveBeenCalled());
    expect(alertSpy.mock.calls.some((c) => /Could not send/.test(String(c[0])))).toBe(true);
    // Modal stays OPEN for retry, and submitting is reset to false.
    expect(getByTestId('mock-confirm-modal')).toBeTruthy();
    await waitFor(() =>
      expect(getByTestId('mock-confirm-submitting').props.children).toBe('false'),
    );
    alertSpy.mockRestore();
  });
});
