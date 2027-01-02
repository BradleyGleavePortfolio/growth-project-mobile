import AsyncStorage from '@react-native-async-storage/async-storage';
import { signOut, SIGN_OUT_KEYS, clearUserScopedKeys } from '../authActions';
import { lastPhysicianAnswer, PHYSICIAN_SENT_KEY, physicianKeeper, sentKeeper } from '../../storage/physicianOk';
import { secureStorage } from '../secureStorage';
import { authEvents } from '../../utils/authEvents';
import { createSessionFence, OnDeviceSessionChangedError } from '../health/sessionFence';
import { prefsStorage, cacheStorage } from '../../storage/mmkv';
import {
  AUTOSAVE_MIRROR_KEY_PREFIX,
  autosaveMirrorKey,
} from '../../storage/autosaveMirror';
import {
  IMPORT_PAIRING_MIRROR_KEY_PREFIX,
  importPairingMirrorKey,
} from '../../storage/importPairingMirror';
import {
  IMPORT_OFFER_DECISION_KEY_PREFIX,
  importOfferDecisionKey,
} from '../../storage/importOfferDecision';
import {
  hasSeenFirstPayment,
  markFirstPaymentSeen,
} from '../../screens/coach/ed/firstPaymentGate';

jest.mock('../api', () => ({
  usersApi: { updatePushToken: jest.fn(async () => ({ data: {} })) },
  profileApi: { get: jest.fn(async () => ({ data: {} })) },
}));

jest.mock('../sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../lib/analytics', () => ({ reset: jest.fn() }));

jest.mock('../../lib/userCache', () => ({
  readUserCacheSync: jest.fn(() => ({ id: 'user-A' })),
  readUserCache: jest.fn(async () => null),
  clearUserCache: jest.fn(async () => undefined),
}));

jest.mock('../../offline/sync/sync-engine', () => ({
  deleteWorkoutLogsForUser: jest.fn(async () => 0),
}));

jest.mock('../../storage/mmkv', () => {
  // In-memory storage shim implementing StorageInstance (src/storage/mmkv.ts).
  // The R15 tests below seed real values via prefsStorage.set() /
  // cacheStorage.set() and assert they're gone after signOut(), so the mock
  // has to actually persist between calls. Defined inside the factory so
  // jest.mock's hoisting can't trip over an out-of-scope reference.
  const makeMockStorage = () => {
    const store = new Map<string, string>();
    return {
      getString: (key: string) => store.get(key),
      getStringAsync: async (key: string) => store.get(key),
      set: async (key: string, value: string) => { store.set(key, value); },
      delete: async (key: string) => { store.delete(key); },
      getAllKeys: async () => Array.from(store.keys()),
      contains: (key: string) => store.has(key),
      clearAll: () => { store.clear(); },
    };
  };
  return {
    clearAllStorage: jest.fn(async () => undefined),
    prefsStorage: makeMockStorage(),
    cacheStorage: makeMockStorage(),
    secureStorage: makeMockStorage(),
  };
});

const syncEngineMock = jest.requireMock(
  '../../offline/sync/sync-engine',
) as { deleteWorkoutLogsForUser: jest.Mock };
const mmkvMock = jest.requireMock('../../storage/mmkv') as {
  clearAllStorage: jest.Mock;
};
const userCacheMock = jest.requireMock('../../lib/userCache') as {
  readUserCacheSync: jest.Mock;
};

const SIGNING_OUT_USER = 'user-123';
const BYSTANDER_USER = 'user-456';

describe('signOut', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    syncEngineMock.deleteWorkoutLogsForUser.mockClear();
    mmkvMock.clearAllStorage.mockClear();
    userCacheMock.readUserCacheSync.mockReset();
    userCacheMock.readUserCacheSync.mockReturnValue({ id: 'user-A' });
    const Notifications = jest.requireMock('expo-notifications') as {
      unregisterForNotificationsAsync: jest.Mock;
      cancelScheduledNotificationAsync: jest.Mock;
    };
    Notifications.unregisterForNotificationsAsync.mockClear();
    Notifications.cancelScheduledNotificationAsync.mockClear();
  });

  it('#306 r3 (Opus C2): ends the support chat session so the next person cannot open this user\'s conversation', async () => {
    const prev = process.env.EXPO_PUBLIC_CRISP_WEBSITE_ID;
    process.env.EXPO_PUBLIC_CRISP_WEBSITE_ID = 'test-website-id-123';
    const Crisp = jest.requireMock('crisp-sdk-react-native') as { resetSession: jest.Mock };
    Crisp.resetSession.mockClear();
    try {
      await signOut();
      expect(Crisp.resetSession).toHaveBeenCalledTimes(1);
    } finally {
      process.env.EXPO_PUBLIC_CRISP_WEBSITE_ID = prev;
    }
  });

  it('#306 r3: clears the unconfirmed coach signup marker', async () => {
    await AsyncStorage.setItem('signup_coach_unconfirmed', JSON.stringify({ method: 'apple', at: Date.now() }));
    await signOut();
    expect(await AsyncStorage.getItem('signup_coach_unconfirmed')).toBeNull();
  });

  it('#306 r4 (Sol C1): clears a pending signup role notice so the next person never sees it', async () => {
    await AsyncStorage.setItem('signup_role_notice', 'coach_retry_not_applied');
    await signOut();
    expect(await AsyncStorage.getItem('signup_role_notice')).toBeNull();
  });

  it('#306 r5 (Sol B-306-2): clears the role-selection owner and an unacknowledged recovery notice', async () => {
    await AsyncStorage.setItem('needs_role_selection', 'true');
    await AsyncStorage.setItem('needs_role_selection_owner', 'u1');
    await AsyncStorage.setItem('signup_coach_recovery_gate', JSON.stringify({ userId: 'u1', method: 'email' }));
    await signOut();
    expect(await AsyncStorage.getItem('needs_role_selection')).toBeNull();
    expect(await AsyncStorage.getItem('needs_role_selection_owner')).toBeNull();
    expect(await AsyncStorage.getItem('signup_coach_recovery_gate')).toBeNull();
  });

  it('clears all auth + session keys and fires logout event exactly once', async () => {
    for (const key of SIGN_OUT_KEYS) {
      await AsyncStorage.setItem(key, 'seed');
    }
    await AsyncStorage.setItem('unrelated_key', 'should-stay');

    const handler = jest.fn();
    authEvents.on('logout', handler);

    await signOut();

    for (const key of SIGN_OUT_KEYS) {
      expect(await AsyncStorage.getItem(key)).toBeNull();
    }
    expect(await AsyncStorage.getItem('unrelated_key')).toBe('should-stay');
    expect(handler).toHaveBeenCalledTimes(1);

    authEvents.off('logout', handler);
  });

  // PHYSICIAN-OFFLINE: whether this client waits for the physician's OK tells of a yes among the health questions.
  it("takes the kept physician's answer, and one that comes late is not kept again", async () => {
    const early = physicianKeeper('user-A');
    await early(true);
    expect(await lastPhysicianAnswer('user-A')).toBe(true);
    await signOut(undefined, { accountDeleted: true });
    expect(await lastPhysicianAnswer('user-A')).toBeUndefined();
    await early(true);
    expect(await lastPhysicianAnswer('user-A')).toBeUndefined();
    await physicianKeeper('user-A')(false); // signed in again
    expect(await lastPhysicianAnswer('user-A')).toBe(false);
  });

  // OK-SEND: whose OK the server has tells of a yes among the health questions too.
  it("takes the mark that the physician's OK was sent, and a send that is answered late leaves none", async () => {
    const early = sentKeeper('user-A');
    await early();
    expect(await secureStorage.getItem(PHYSICIAN_SENT_KEY)).toBe('user-A');
    await signOut();
    expect(await secureStorage.getItem(PHYSICIAN_SENT_KEY)).toBeNull();
    await early();
    expect(await secureStorage.getItem(PHYSICIAN_SENT_KEY)).toBeNull();
  });

  // S14 (A-317-1 / B-317-1) — on-device health Connect authorizations and
  // per-account progress never survive sign-out (also the account-deletion
  // path, which ends in signOut()).
  it('sweeps every on-device health authorization and progress key', async () => {
    const keys = [
      'wearables_on_device:auth:APPLE_HEALTHKIT:user-A',
      'wearables_on_device:auth:HEALTH_CONNECT:user-B',
      'wearables_on_device:progress:APPLE_HEALTHKIT:user-A:conn-1',
    ];
    for (const k of keys) await AsyncStorage.setItem(k, '{}');
    await AsyncStorage.setItem('wearables_other', 'stays');
    await signOut();
    for (const k of keys) expect(await AsyncStorage.getItem(k)).toBeNull();
    expect(await AsyncStorage.getItem('wearables_other')).toBe('stays');
  });

  // S-WEAR-3 (Sol B-317-7): reads stop the instant the person logs out, not
  // when the final `logout` event fires after the network and storage work.
  it('stops every on-device health run synchronously, before its first await', async () => {
    const fence = createSessionFence('user-A', async () => 'user-A');
    const logout = jest.fn();
    authEvents.on('logout', logout);
    const pending = signOut();
    // No await yet: the fence already refuses, and logout has not fired.
    expect(() => fence.throwIfStopped()).toThrow(OnDeviceSessionChangedError);
    expect(logout).not.toHaveBeenCalled();
    await pending;
    expect(logout).toHaveBeenCalledTimes(1);
    authEvents.off('logout', logout);
  });

  // R15 — Every variant of pending_invite_code is user-scoped (or
  // `:anonymous` for unauthenticated cold-start) and signOut must wipe
  // them all. Round-4 audit P1-A regression guard.
  it('sweeps every pending_invite_code:<scope> variant on sign-out so a second user cannot read the prior session\'s code', async () => {
    await AsyncStorage.setItem('pending_invite_code:userA', 'codeA');
    await AsyncStorage.setItem('pending_invite_code:userB', 'codeB');
    await AsyncStorage.setItem('pending_invite_code:anonymous', 'codeAnon');
    // Legacy unscoped variant — if any older build wrote it, signOut
    // must still wipe it.
    await AsyncStorage.setItem('pending_invite_code', 'legacy');
    // Sentinel — must NOT be wiped.
    await AsyncStorage.setItem('pending_invite_codex_unrelated', 'keep');

    await signOut();

    expect(await AsyncStorage.getItem('pending_invite_code:userA')).toBeNull();
    expect(await AsyncStorage.getItem('pending_invite_code:userB')).toBeNull();
    expect(
      await AsyncStorage.getItem('pending_invite_code:anonymous'),
    ).toBeNull();
    expect(await AsyncStorage.getItem('pending_invite_code')).toBeNull();
    // Prefix sweep must not bleed into similarly-named unrelated keys.
    expect(
      await AsyncStorage.getItem('pending_invite_codex_unrelated'),
    ).toBe('keep');
  });

  it('cross-user isolation: after userA signs out, a userB session on the same device cannot read userA\'s pending_invite_code', async () => {
    // userA signs in, deep-link writes their scoped pending code.
    await AsyncStorage.setItem('pending_invite_code:userA', 'A-only-code');
    // userA signs out.
    await signOut();
    // userB now signs in on the same device — reading userA's scoped key
    // (or any pending_invite_code:* key) must yield null.
    expect(await AsyncStorage.getItem('pending_invite_code:userA')).toBeNull();
    const allKeys = await AsyncStorage.getAllKeys();
    expect(
      allKeys.some((k) => k.startsWith('pending_invite_code')),
    ).toBe(false);
  });

  // m#898 (B-LONOTIFY5-1, B-LSNOTIFY5-M898-1): the coach's first-payment
  // "shown" mark is kept across sign-out on purpose (firstPaymentGate.ts). The
  // server keeps the payment row, so a wiped mark celebrated the same payment
  // again after the next sign-in. Only that mark stays; the account's data goes.
  // LO-898R3 N-1: this file mocks clearAllStorage (above), so this test guards
  // the exact and prefix sweeps only. The real clearAllStorage sweep is proved
  // by FirstPaymentWowHost.signOut/logout B-TESTs and the control test in
  // DeleteAccountScreen.firstPayment.btest.test.tsx, which run it unmocked.
  it('keeps the first-payment shown mark across sign-out and still wipes the account keys', async () => {
    await markFirstPaymentSeen('user-A');
    await AsyncStorage.setItem('pending_invite_code:user-A', 'code-A');

    await signOut();

    expect(await hasSeenFirstPayment('user-A')).toBe(true);
    expect(await hasSeenFirstPayment('user-B')).toBe(false);
    expect(await AsyncStorage.getItem('pending_invite_code:user-A')).toBeNull();
  });

  // FR-898R3 (B-LS898R3-1): a confirmed account deletion removes only the
  // deleted account's mark; another account's mark on this phone stays.
  it('accountDeleted removes only the signing-out account first-payment mark', async () => {
    await markFirstPaymentSeen('user-A');
    await markFirstPaymentSeen('user-B');

    await signOut(undefined, { accountDeleted: true });

    expect(await hasSeenFirstPayment('user-A')).toBe(false);
    expect(await hasSeenFirstPayment('user-B')).toBe(true);
  });

  // JOINOFFER-DEL (FR-898R3 follow-up): the Roman join-offer mark goes with a
  // confirmed deletion too, only for the deleted account; an ordinary sign-out
  // keeps every account's mark (lib/romanJoinOffer).
  it('accountDeleted removes only the signing-out account join-offer mark', async () => {
    await AsyncStorage.setItem('roman_join_offer:user-A', 'done');
    await AsyncStorage.setItem('roman_join_offer:user-B', 'due');

    await signOut(undefined, { accountDeleted: true });

    expect(await AsyncStorage.getItem('roman_join_offer:user-A')).toBeNull();
    expect(await AsyncStorage.getItem('roman_join_offer:user-B')).toBe('due');
  });

  it('control: an ordinary sign-out keeps the join-offer and first-payment marks', async () => {
    await AsyncStorage.setItem('roman_join_offer:user-A', 'done');
    await markFirstPaymentSeen('user-A');

    await signOut();

    expect(await AsyncStorage.getItem('roman_join_offer:user-A')).toBe('done');
    expect(await hasSeenFirstPayment('user-A')).toBe(true);
  });

  // MWB-4 #237 R11 (P2) — the workout-builder autosave offline mirror is keyed
  // as `mwb_autosave_mirror:<planId>` in raw AsyncStorage and holds a coach's
  // unsent plan ops/metadata. autosaveMirror.ts documents it as swept on
  // sign-out, but the prefix was missing from ASYNC_SIGN_OUT_PREFIXES, leaving
  // a previous user's draft edits readable by the next user on the same device.
  // This guards that the prefix is now swept — without bleeding into a
  // similarly-named unrelated key.
  it('sweeps the workout-builder autosave mirror (mwb_autosave_mirror:<planId>) on sign-out', async () => {
    const seededKey = autosaveMirrorKey('plan-1');
    // The key the source actually sweeps is built from the exported constant;
    // assert the seeded key really carries that prefix (parity, not a literal).
    expect(seededKey.startsWith(AUTOSAVE_MIRROR_KEY_PREFIX)).toBe(true);
    await AsyncStorage.setItem(seededKey, JSON.stringify({ ops: [] }));
    await AsyncStorage.setItem(
      autosaveMirrorKey('plan-2'),
      JSON.stringify({ ops: [] }),
    );
    // Sentinel: a similarly-named but unrelated key must survive the prefix
    // sweep (the prefix ends in a colon, so this never matches).
    await AsyncStorage.setItem('mwb_autosave_mirrorx_unrelated', 'keep');

    await signOut();

    expect(await AsyncStorage.getItem(seededKey)).toBeNull();
    expect(await AsyncStorage.getItem(autosaveMirrorKey('plan-2'))).toBeNull();
    expect(await AsyncStorage.getItem('mwb_autosave_mirrorx_unrelated')).toBe(
      'keep',
    );
  });

  // M5-C R15 — the extension-import pairing mirror holds a LIVE 6-digit pairing
  // code plus its idempotency key, keyed `import_pairing_session:<userId>`. Left
  // behind, the next coach on a shared device relaunches straight into someone
  // else's pairing session and can pair the extension into the wrong account.
  it('sweeps the extension-import pairing mirror (import_pairing_session:<userId>) on sign-out', async () => {
    const seededKey = importPairingMirrorKey('userA');
    expect(seededKey.startsWith(IMPORT_PAIRING_MIRROR_KEY_PREFIX)).toBe(true);
    await AsyncStorage.setItem(seededKey, JSON.stringify({ code: '482913' }));
    await AsyncStorage.setItem(
      importPairingMirrorKey('userB'),
      JSON.stringify({ code: '111111' }),
    );
    // Sentinel: the prefix ends in a colon, so a similarly-named key survives.
    await AsyncStorage.setItem('import_pairing_sessionx_unrelated', 'keep');

    await signOut();

    expect(await AsyncStorage.getItem(seededKey)).toBeNull();
    expect(await AsyncStorage.getItem(importPairingMirrorKey('userB'))).toBeNull();
    expect(await AsyncStorage.getItem('import_pairing_sessionx_unrelated')).toBe(
      'keep',
    );
  });

  // UX-01 (J0/J1) R15 — the per-coach Roman import-offer answer is keyed
  // `import_offer_decision:<userId>`. It is non-secret and readable only under
  // the owning coach's key, so sign-out removes the signing-out coach's EXACT
  // key (like macro_targets:<userId>) and leaves a bystander coach's answer on
  // a shared device untouched. Sign-out clears local app state only; nothing
  // here claims the desktop extension connection was revoked.
  it('removes only the signing-out coach\'s import_offer_decision:<userId> on sign-out', async () => {
    const signingOutKey = importOfferDecisionKey('user-A'); // readUserCacheSync → user-A
    expect(signingOutKey.startsWith(IMPORT_OFFER_DECISION_KEY_PREFIX)).toBe(true);
    await AsyncStorage.setItem(
      signingOutKey,
      JSON.stringify({ version: 1, userId: 'user-A', decision: 'later' }),
    );
    const bystanderKey = importOfferDecisionKey(BYSTANDER_USER);
    await AsyncStorage.setItem(
      bystanderKey,
      JSON.stringify({ version: 1, userId: BYSTANDER_USER, decision: 'starting_fresh' }),
    );
    // Sentinel: the prefix ends in a colon, so a similarly-named key survives.
    await AsyncStorage.setItem('import_offer_decisionx_unrelated', 'keep');

    await signOut();

    expect(await AsyncStorage.getItem(signingOutKey)).toBeNull();
    expect(await AsyncStorage.getItem(bystanderKey)).not.toBeNull();
    expect(await AsyncStorage.getItem('import_offer_decisionx_unrelated')).toBe('keep');
  });

  // R15 — Audit #2 P1-5 regression coverage. The previous implementation only
  // swept raw AsyncStorage keys, so MMKV-shim namespaced keys (`prefs:foo`,
  // `cache:foo`) and native MMKV keys both survived sign-out. The test seeds
  // every new R15 prefix via the actual storage wrappers, then asserts they
  // are gone after sign-out.
  it('wipes all user-scoped MMKV keys for new R15 surfaces on sign-out', async () => {
    const userId = 'user-abc-123';
    const subCoachId = 'sub-coach-xyz';

    // Seed every new R15 prefix through the typed storage wrappers. This
    // exercises whichever backend `makeStorage()` picked at module load time
    // — native MMKV in release, AsyncStorage-shim in Jest. In either case,
    // the value must be unreadable after signOut().
    await prefsStorage.set(
      `onboarding.package_prompt_dismissed_at:${userId}`,
      new Date().toISOString(),
    );
    await prefsStorage.set(`coach.stripe_banner_dismissed:${userId}`, 'true');
    await prefsStorage.set(`coach.stripe_was_unconfigured:${userId}`, 'true');
    await prefsStorage.set(`home.coach_intro_banner_dismissed:${userId}`, 'true');
    await prefsStorage.set(`home.waiting_banner_dismissed:${userId}`, 'true');
    await prefsStorage.set(`coach.onboarding.is_complete:${userId}`, 'true');
    await prefsStorage.set(`coach.revenue_sharing_${subCoachId}:${userId}`, 'true');
    await prefsStorage.set(
      `onboarding.lean_q5_draft:${userId}`,
      JSON.stringify({ feet: 5, inches: 9 }),
    );
    await prefsStorage.set(
      `onboarding.lean_q6_draft:${userId}`,
      JSON.stringify({ weight: 170 }),
    );
    await prefsStorage.set(`coach.wizard.step_2_invite_code:${userId}`, 'ABC123');
    await prefsStorage.set(
      `onboarding.day1_answers:${userId}`,
      JSON.stringify({ goals: ['mental_health'], checkInTime: { hour: 7, minute: 0 } }),
    );
    await cacheStorage.set(
      `messages_thread_client:${userId}`,
      JSON.stringify([{ id: 'm1', text: 'hi' }]),
    );

    // The intentionally unscoped nudge key must survive — proves we're not
    // over-clearing.
    await prefsStorage.set('coach.first_client_payment_nudge_shown', 'true');

    // Sanity: writes landed.
    expect(
      await prefsStorage.getStringAsync(`coach.stripe_banner_dismissed:${userId}`),
    ).toBe('true');
    expect(
      await cacheStorage.getStringAsync(`messages_thread_client:${userId}`),
    ).toBeTruthy();

    await signOut();

    // Every R15 user-scoped key must be gone.
    expect(
      await prefsStorage.getStringAsync(
        `onboarding.package_prompt_dismissed_at:${userId}`,
      ),
    ).toBeUndefined();
    expect(
      await prefsStorage.getStringAsync(`coach.stripe_banner_dismissed:${userId}`),
    ).toBeUndefined();
    expect(
      await prefsStorage.getStringAsync(`coach.stripe_was_unconfigured:${userId}`),
    ).toBeUndefined();
    expect(
      await prefsStorage.getStringAsync(`home.coach_intro_banner_dismissed:${userId}`),
    ).toBeUndefined();
    expect(
      await prefsStorage.getStringAsync(`home.waiting_banner_dismissed:${userId}`),
    ).toBeUndefined();
    expect(
      await prefsStorage.getStringAsync(`coach.onboarding.is_complete:${userId}`),
    ).toBeUndefined();
    expect(
      await prefsStorage.getStringAsync(
        `coach.revenue_sharing_${subCoachId}:${userId}`,
      ),
    ).toBeUndefined();
    expect(
      await prefsStorage.getStringAsync(`onboarding.lean_q5_draft:${userId}`),
    ).toBeUndefined();
    expect(
      await prefsStorage.getStringAsync(`onboarding.lean_q6_draft:${userId}`),
    ).toBeUndefined();
    expect(
      await prefsStorage.getStringAsync(`coach.wizard.step_2_invite_code:${userId}`),
    ).toBeUndefined();
    expect(
      await prefsStorage.getStringAsync(`onboarding.day1_answers:${userId}`),
    ).toBeUndefined();
    expect(
      await cacheStorage.getStringAsync(`messages_thread_client:${userId}`),
    ).toBeUndefined();

    // Intentionally unscoped key must remain.
    expect(
      await prefsStorage.getStringAsync('coach.first_client_payment_nudge_shown'),
    ).toBe('true');
  });

  // Covers the AsyncStorage-shim path explicitly: in Jest the shim is what
  // backs prefsStorage/cacheStorage, and previously the sign-out sweep only
  // matched bare prefixes — never the shim's `prefs:` / `cache:` namespace.
  // This test seeds the namespaced AsyncStorage keys directly to lock that
  // regression in place even if the wrappers are later swapped out.
  it('clearUserScopedKeys removes namespaced AsyncStorage shim keys', async () => {
    const userId = 'shim-test-user';

    await AsyncStorage.setItem(
      `prefs:onboarding.lean_q5_draft:${userId}`,
      'shim-seeded',
    );
    await AsyncStorage.setItem(
      `prefs:coach.stripe_banner_dismissed:${userId}`,
      'shim-seeded',
    );
    await AsyncStorage.setItem(
      `cache:messages_thread_client:${userId}`,
      'shim-seeded',
    );
    await AsyncStorage.setItem('unrelated_key', 'should-stay');

    await clearUserScopedKeys();

    expect(
      await AsyncStorage.getItem(`prefs:onboarding.lean_q5_draft:${userId}`),
    ).toBeNull();
    expect(
      await AsyncStorage.getItem(`prefs:coach.stripe_banner_dismissed:${userId}`),
    ).toBeNull();
    expect(
      await AsyncStorage.getItem(`cache:messages_thread_client:${userId}`),
    ).toBeNull();
    expect(await AsyncStorage.getItem('unrelated_key')).toBe('should-stay');
  });
});
