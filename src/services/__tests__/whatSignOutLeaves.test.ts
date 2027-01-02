/**
 * CUPBOARD-KEY-M: what stays on a phone after its person has signed out, or has deleted the account. Ann's values are written under
 * every key the app writes, then she signs out with the real signOut(), and what is still there is looked at.
 *
 * Every write to AsyncStorage and to the secure store in src has its line below (the last test reads the code). A new one makes that
 * test red until somebody has said what becomes of it: a line under GOES and the key in services/authActions.ts, or a line under KEPT
 * or PHONE and why. No line is needed for what is kept through storage/mmkv (prefs, cache: emptied as a whole), nor for a key that
 * authActions.ts takes out by its name: in SECURE_SIGN_OUT_KEYS or ASYNC_SIGN_OUT_KEYS, or as someKey(userId) in deletedAccountKeys.
 */
import * as fs from 'fs';
import * as path from 'path';
import * as ts from 'typescript';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { QueryClient } from '@tanstack/react-query';
import { CSV_EXPORT_DIR } from '../../lib/money/csvFile';
import { setUserCache } from '../../lib/userCache';
import { need } from '../../screens/client/grocery/changes';
import '../../hooks/useVoiceOutbox';
import { signOut } from '../authActions';
import { noteDeletionState } from '../deletionSchedule';

jest.mock('../api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => ({ data: {} })), patch: jest.fn(async () => ({ data: {} })) },
  usersApi: { updatePushToken: jest.fn(async () => ({ data: {} })) },
  profileApi: { get: jest.fn(async () => ({ data: {} })) },
  listsApi: {},
}));
jest.mock('../sentry', () => ({ setSentryUser: jest.fn() }));
jest.mock('../../lib/analytics', () => ({ reset: jest.fn(), track: jest.fn() }));
jest.mock('../../offline/sync/sync-engine', () => ({
  countQueuedWorkouts: jest.fn(async () => 0), deleteWorkoutLogsForUser: jest.fn(async () => 0), pushQueuedWorkouts: jest.fn(async () => undefined),
}));

const mockFiles = new Set<string>();
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///documents/', cacheDirectory: 'file:///cache/',
  readDirectoryAsync: async (folder: string) => [...mockFiles].filter((file) => file.startsWith(folder)).map((file) => file.slice(folder.length)),
  deleteAsync: async (at: string) => { [...mockFiles].filter((file) => file.startsWith(at)).forEach((file) => mockFiles.delete(file)); },
}));

/** The file below src, the store, and the key as it is written there: what it is called for Ann. */
type Keys = Record<string, readonly string[]>;
const GOES: Keys = {
  'components/community/voiceReportedStore.ts AsyncStorage KEY_PREFIX + userId': ['tgp.voiceReported.v1:ann'],
  'db/chatDb.ts AsyncStorage storageKey(userId)': ['gp_chat_ann'],
  'hooks/useMacroTargets.ts AsyncStorage cacheKey': ['macro_targets:ann'],
  'hooks/useSettings.ts AsyncStorage SETTINGS_KEY': ['gp_client_settings'],
  'hooks/useVoiceOutbox.ts AsyncStorage STORE_KEY': ['tgp.voiceOutbox.v1'],
  'lib/builtMeal/keptMenus.ts AsyncStorage KEPT_MENUS_KEY_PREFIX + userId': ['chain_menus_ann'],
  'lib/consultation/storage.ts AsyncStorage installMarkerKey(handle.userId)': ['consult_draft_install:ann'],
  'lib/consultation/storage.ts SecureStore chunkKey(userId, gen, i)': ['consult_draft.ann.a0', 'consult_draft.ann.b3'],
  'lib/consultation/storage.ts SecureStore manifestKey(userId)': ['consult_draft.ann.m'],
  'lib/joinPackage.ts AsyncStorage KEY': ['pending_join_package.v1'],
  'lib/pendingInviteCode.ts AsyncStorage KEY': ['pending_invite_code', 'pending_invite_code:ann'],
  'lib/profileOnboarding.ts AsyncStorage "onboarding_complete"': ['onboarding_complete'],
  'lib/recentClients.ts AsyncStorage KEY': ['tgp.recent_clients.v1'],
  'lib/roleSelectionGate.ts AsyncStorage NEEDS_ROLE_SELECTION_KEY': ['needs_role_selection'],
  'screens/client/grocery/changes.ts AsyncStorage GROCERY_CHANGES_KEY_PREFIX + owner': ['grocery_changes_ann'],
  'screens/client/grocery/changes.ts AsyncStorage neededKey(owner)': ['grocery_changes_ann_needed'],
  'screens/coach/call-page/notes.ts AsyncStorage CLIENT_NOTES_KEY_PREFIX + owner': ['client_notes_unsent_ann'],
  'screens/coach/settings/useCoachBio.ts AsyncStorage copyKey(userId)': ['gp_coach_bio_ann'],
  'screens/day-one/resume.ts AsyncStorage STORAGE_KEY': ['day_one_onboarding_state_v1'],
  'screens/settings/NotificationPreferencesScreen.tsx AsyncStorage STORAGE_KEY': ['gp_notif_category_prefs'],
  'services/foodLogQueue.ts AsyncStorage key': ['pending_food_logs_ann', 'sent_food_logs_ann', 'pending_food_logs_anonymous'],
  'services/health/onDeviceState.ts AsyncStorage key': ['wearables_on_device:auth:healthkit:ann'],
  'services/health/onDeviceState.ts AsyncStorage progressKey(scope)': ['wearables_on_device:progress:healthkit:ann:c1'],
  'services/health/onDeviceState.ts AsyncStorage ON_DEVICE_CONSENT_SESSION_KEY': ['wearables_on_device_session'], // another value takes its place
  'services/health/onDeviceState.ts SecureStore ON_DEVICE_CONSENT_AUTHORITY_KEY': ['wearables_on_device_authority'],
  'services/messageOutbox.ts AsyncStorage `${COACH_KEY_PREFIX}${uid}`': ['messages_thread_coach_ann'],
  'services/messageOutbox.ts AsyncStorage storageKey(uid)': ['messages_thread_outbox_ann'],
  'services/queryClient.ts AsyncStorage k': ['TGP_RQ_CACHE_V1:ann'],
  'services/secureStorage.ts AsyncStorage key': [], // what calls it is read below by itself
  'services/secureStorage.ts SecureStore key': [],
  'storage/physicianOk.ts secureStorage key': [], // its keys stand by name in SECURE_SIGN_OUT_KEYS
  'storage/activeWorkoutSession.ts AsyncStorage activeWorkoutSessionKey(userId)': ['active_workout_session:ann'],
  'storage/activeWorkoutSession.ts AsyncStorage userKey': ['active_workout_session:ann'],
  'storage/autosaveMirror.ts AsyncStorage autosaveMirrorKey(entry.planId)': ['mwb_autosave_mirror:plan-1'],
  'storage/importOfferDecision.ts AsyncStorage importOfferDecisionKey(userId)': ['import_offer_decision:ann'],
  'storage/importPairingMirror.ts AsyncStorage importPairingMirrorKey(session.userId)': ['import_pairing_session:ann'],
  'storage/mmkv.ts AsyncStorage this.key(key)': ['prefs:anything:ann', 'cache:anything:ann', 'secure:anything'],
  'storage/ownDraft.ts AsyncStorage OWN_DRAFT_PREFIX + userId': ['own_workout:ann'],
  'utils/fastingAlert.ts AsyncStorage fastingNotifIdKey(userId)': ['fasting:scheduled_notification_id:ann'],
  'utils/log/browseCache.ts AsyncStorage browseCopyKey(userId)': ['food_browse_copy_ann'],
  'utils/onboardingStore.ts AsyncStorage KEY': ['onboarding_data'],
};
/** Ann's own, kept on purpose for the next time she signs in. Nobody else reads it, and it goes with a deleted account. */
const KEPT: Keys = {
  // Not sent yet: it goes out when she is back.
  'lib/coachConsultation/draft.ts AsyncStorage draftKey(userId)': ['coach_consult_v1:ann'],
  'lib/consultation/aiConsent.ts AsyncStorage aiWithdrawalPendingKey(userId)': ['consultation_ai_withdraw_pending:ann'],
  // Shown, asked or answered once for each account.
  'components/coach/credits/CreditMomentsHost.tsx AsyncStorage key': ['tgp.coachCredits.moment.v1:ann:2027-01-01:half'],
  'lib/bloodworkDisclaimerHelper.ts SecureStore storageKey(userId)': ['bloodwork_disclaimer_ack_v1_ann'],
  'lib/profileOnboarding.ts AsyncStorage onboardingDoneKey(id)': ['onboarding_done:ann'],
  'macros/macroDisplayStore.ts AsyncStorage macroDisplayStorageKey(s.userId)': ['tgp.macroDisplay.v1:ann'],
  'screens/client/WorkoutScreen.tsx AsyncStorage key': ['roman.p3.completion-consumed:ann:workout-1'],
  'screens/coach/ed/firstPaymentGate.ts AsyncStorage firstPaymentSeenKey(coachId)': ['roman.ed3.first-payment-seen.ann'],
  'tour/tourStore.ts AsyncStorage tourCopyKey(userId)': ['tgp.tour.v1:ann'],
  'tutorial/tutorialStorage.ts AsyncStorage tutorialStorageKey(userId)': ['tgp.clientTutorial.v1:ann'],
  // The coach's choice of vibration, which this phone alone knows.
  "screens/coach/SettingsScreen.tsx AsyncStorage COACH_SETTINGS_KEY + '_' + userId": ['gp_coach_settings_ann'],
  // "<account>|<zone>", so that the zone is sent once.
  'services/timezoneSync.ts AsyncStorage TIMEZONE_SYNC_KEY': ['gp_synced_timezone'],
  'written by older versions': ['onboarding_standard_path:ann', 'roman_join_offer:ann'],
};
/** Of the phone, whoever is signed in: it says nothing of a person. */
const PHONE: Keys = {
  'components/coach/ai-budget/AIBudgetTutorialModal.tsx AsyncStorage tutorialSeenKey(budget.period_start)': ['aiTutorialSeenAt:2027-01-01'],
  'hooks/useBiometricGate.ts SecureStore BIOMETRIC_OPT_IN_KEY': ['biometric_unlock_enabled'],
  'screens/client/RecipesScreen.tsx AsyncStorage ALLERGY_PROMPT_FLAG': ['allergy_prompt_shown'],
  'services/appLifecycleEvents.ts AsyncStorage LAST_APP_VERSION_KEY': ['gp_last_app_version'],
  'services/queryCacheCrypto.ts SecureStore QUERY_CACHE_KEY_STORE_KEY': ['tgp_rq_cache_aes_key_v1'],
  'theme/ThemeProvider.tsx AsyncStorage APPEARANCE_KEY': ['gp_appearance'],
  // The id of a Google sign-up that was left open: before there is an account, and gone at the next start.
  'utils/googleAuth.ts AsyncStorage UNFINISHED_SIGNUP_KEY': ['google_signup_unfinished'],
};

const names = (keys: Keys) => [...new Set(Object.values(keys).flat())].sort();
const SECURE = new Set(Object.entries({ ...GOES, ...KEPT, ...PHONE }).flatMap(([site, keys]) => (site.includes(' SecureStore ') ? keys : [])));
const MINE = '"Ann was here"';
const read = (key: string) => (SECURE.has(key) ? SecureStore.getItemAsync(key) : AsyncStorage.getItem(key));
const write = (key: string) => (SECURE.has(key) ? SecureStore.setItemAsync(key, MINE) : AsyncStorage.setItem(key, MINE));
/** What Ann wrote and is still there. */
async function left(): Promise<string[]> {
  const all = names({ ...GOES, ...KEPT, ...PHONE });
  const now = await Promise.all(all.map(read));
  return all.filter((_, i) => now[i] === MINE);
}

beforeEach(async () => {
  await AsyncStorage.clear();
  await setUserCache({ id: 'ann', role: 'student', email: 'ann@example.com' } as never);
  await Promise.all(names({ ...GOES, ...KEPT, ...PHONE }).map(write));
});

it('after a sign-out only what is kept on purpose is left', async () => {
  await signOut();
  expect(await left()).toEqual(names({ ...KEPT, ...PHONE }));
});

it('after the account is deleted nothing of the person is left', async () => {
  await signOut(undefined, { accountDeleted: true });
  expect(await left()).toEqual(names(PHONE));
});

it('the same when the deletion is scheduled, but a "no" to Roman that waits can still go out if the deletion is taken back', async () => {
  noteDeletionState('confirmed');
  await signOut();
  noteDeletionState(null);
  expect(await left()).toEqual([...names(PHONE), 'consultation_ai_withdraw_pending:ann'].sort());
});

it('the next person on the phone keeps what is theirs, and finds nothing of Ann under a key without a name', async () => {
  const theirs = names({ ...GOES, ...KEPT }).filter((key) => /(grocery_changes_|voiceReported|gp_chat_|coach_settings|coach_consult|macroDisplay|moment|consumed|standard_path)/.test(key))
    .map((key) => key.replace('ann', 'ben'));
  expect(theirs).toHaveLength(10);
  await Promise.all(theirs.map((key) => AsyncStorage.setItem(key, 'Ben')));
  await signOut(undefined, { accountDeleted: true });
  expect(await Promise.all(theirs.map((key) => AsyncStorage.getItem(key)))).toEqual(theirs.map(() => 'Ben'));
  // Of the phone: no id and no words of a person in the name.
  expect(names(PHONE).filter((key) => key.includes('ann'))).toEqual([]);
});

it('the foods of the cupboard a client has to buy go at sign-out, as the page itself keeps them', async () => {
  await AsyncStorage.clear();
  await setUserCache({ id: 'ann', role: 'student', email: 'ann@example.com' } as never);
  need(new QueryClient(), 'olive oil', true);
  for (let i = 0; i < 20; i += 1) await new Promise((done) => setImmediate(done));
  expect((await AsyncStorage.getAllKeys()).filter((key) => key.startsWith('grocery_'))).toEqual(['grocery_changes_ann_needed']);
  await signOut();
  expect((await AsyncStorage.getAllKeys()).filter((key) => key.startsWith('grocery_'))).toEqual([]);
});

it.each([['signing out', {}], ['deleting the account', { accountDeleted: true }]])('after %s the list a coach picked, the money file made for taxes, a voice note that was not sent and the pictures that were looked at are gone', async (_how, opts) => {
  // A take is written to ExpoAudio/ on an iPhone and to Audio/ on Android (expo-audio), and Delete, Re-record and Cancel leave it there.
  // On Android each picture that was loaded (coach chat, meals) is kept in image_cache/ (Fresco, under React Native's Image).
  ['DocumentPicker/invites.csv', `${CSV_EXPORT_DIR}/tgp-money-2026.csv`, 'ExpoAudio/recording-1.m4a', 'Audio/recording-2.m4a', 'image_cache/v2.ols100.1/42/photo.cnt', 'other.bin'].forEach((file) => mockFiles.add(`file:///cache/${file}`));
  await signOut(undefined, opts);
  for (let i = 0; i < 20; i += 1) await new Promise((done) => setImmediate(done));
  expect([...mockFiles]).toEqual(['file:///cache/other.bin']);
});

it('every write to this phone has its line above', () => {
  const src = path.join(__dirname, '..', '..');
  const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const at = path.join(dir, entry.name);
    if (entry.isDirectory()) return /^(__|testSupport|screenshots)/.test(entry.name) ? [] : files(at);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [at] : [];
  });
  const signOutCode = fs.readFileSync(path.join(src, 'services', 'authActions.ts'), 'utf8');
  const lists = signOutCode.match(/const SECURE_SIGN_OUT_KEYS[\s\S]*?\n\];\nconst ASYNC_SIGN_OUT_KEYS[\s\S]*?\n\];/)![0];
  const deleted = signOutCode.match(/function deletedAccountKeys[\s\S]*?\n\}/)![0].match(/\b\w+\(userId\)/g)!.map((call) => call.replace('(userId)', ''));
  const takenOut = (key: string) => lists.includes(`\n  ${key},`) || deleted.some((name) => key.startsWith(`${name}(`));
  const writes = new Set<string>();
  for (const file of files(src)) {
    const text = fs.readFileSync(file, 'utf8');
    if (!/\.(setItem|setItemAsync|mergeItem|setMany|multiSet|multiMerge)\b/.test(text)) continue;
    const walk = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && /^(setItem|setItemAsync|mergeItem|setMany|multiSet|multiMerge)$/.test(node.expression.name.text)) {
        const key = node.arguments[0].getText().replace(/\s+/g, ' ');
        if (!takenOut(key)) writes.add(`${path.relative(src, file).split(path.sep).join('/')} ${node.expression.expression.getText()} ${key}`);
      }
      ts.forEachChild(node, walk);
    };
    walk(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  }
  expect(writes.size).toBeGreaterThan(40);
  const known = { ...GOES, ...KEPT, ...PHONE };
  expect([...writes].filter((site) => !(site in known))).toEqual([]);
});
