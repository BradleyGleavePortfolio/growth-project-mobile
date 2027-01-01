/**
 * ALL-ON-M (V1 row ALL-ON, #ALM-E85): build 11, the store build, ships with every phone switch on, less the holds below.
 *
 * The class: every phone switch whose store value lives in eas.json. Each row below is one switch and the value
 * the three store profiles resolve it to, the way EAS resolves `extends` (scripts/eas-profile.js). "production"
 * is the production profile; "launch A" is the store profile that extends production and builds for the
 * production environment; "launch B" is the profile that extends launch A. They are found by that shape, never by
 * name. `undefined` means the switch is not set, so the reader's default (off) applies.
 *
 * Holds (not "true" on purpose, OR-1217-7 a): TEAM_MODE is "false" in every profile (D7, #203-E159);
 * FEATURE_BLOODWORK, COACH_LESSONS, LEARN_COURSES and LEARN_HUB are "false" in the store build and in every profile
 * built from it: blood tests and Learn are v1.1 (#ALM-E179, #ALM-E180, STORE-SWITCHES-M);
 * GOOGLE_PAY_ENABLED is "false" (D4, #203-E159); COMMUNITY_VOICE_NOTES and COMMUNITY_MENTIONS stay unset in eas.json
 * on purpose: both are on by the reader's own default (featureFlags.ts, SWITCH-ON-M, #203-E181, #ALM-E116), which R1
 * below proves for a release build under every store profile, and eas.json is never edited for them (owner rule);
 * the two stub screens ADMIN_CONTROL_ROOM and PRIVATE_COMMUNITY_HUB stay unset (#203-E162);
 * IMPORT_REVIEW (#ALM-D84 op 3) and COMMUNITY_AI_TRIAGE (v1.1) stay unset; both credit-pack links (store rules,
 * featureFlags.ts) and IOS_HIDE_NON_P2P_PURCHASES (App Review) stay as they were; the two mocks
 * USE_MOCK_COMMAND_CENTER and NOTIFICATIONS_MOCK stay "false"; STORE_AGE (AGE-PART-1) is unset here and off by the
 * reader's own default, and is turned on there, never in eas.json; TGP_ANDROID_HEALTH_CONNECT is a build switch, "1".
 */
import * as path from 'path';

type Profile = { extends?: string; environment?: string; env?: Record<string, string> };
type Env = Record<string, string | undefined>;

const { loadEas, resolveProfile } = require('../../../scripts/eas-profile.js');
const eas = loadEas(path.join(__dirname, '..', '..', '..')) as { build: Record<string, Profile> };
const names = Object.keys(eas.build);
const only = (found: string[], what: string): string => {
  if (found.length !== 1) throw new Error(`eas.json must have exactly one ${what}; found ${found.length}`);
  return found[0];
};
const launchA = only(
  names.filter((n) => eas.build[n].extends === 'production' && eas.build[n].environment === 'production'),
  'launch A profile',
);
const launchB = only(names.filter((n) => eas.build[n].extends === launchA), 'launch B profile');
const envOf = (name: string): Env => resolveProfile(eas, name).env as Env;
const STORE = { production: envOf('production'), launchA: envOf(launchA), launchB: envOf(launchB) };

const T = 'true';
const F = 'false';
const U = undefined;
type Row = [name: string, production: string | undefined, launchA: string | undefined, launchB: string | undefined];
const on = (name: string): Row => [name, T, T, T];

// name | production | launch A | launch B
const TABLE: Row[] = [
  // W1: the 56 switches this job turned on in production (every profile built from it inherits them), less the four
  // that moved to v1.1 and are held below.
  on('EXPO_PUBLIC_FF_AI_CHECK_IN_SUMMARY'),
  on('EXPO_PUBLIC_FF_AI_CLIENT_PATH_SUMMARY'),
  on('EXPO_PUBLIC_FF_AI_COACH_BRIEF_DRAFT'),
  on('EXPO_PUBLIC_FF_AI_FOOD_LOG_EXPLAIN'),
  on('EXPO_PUBLIC_FF_AI_GATEWAY'),
  on('EXPO_PUBLIC_FF_AI_SOURCE_BADGE'),
  on('EXPO_PUBLIC_FF_C3_STYLE_B'),
  on('EXPO_PUBLIC_FF_CLIENT_BILLING_V2'),
  on('EXPO_PUBLIC_FF_CLIENT_CALENDAR_V2'),
  on('EXPO_PUBLIC_FF_CLIENT_HOME_RINGS'),
  on('EXPO_PUBLIC_FF_CLIENT_PATH_COPILOT'),
  on('EXPO_PUBLIC_FF_CLIENT_PROGRESS_V2'),
  on('EXPO_PUBLIC_FF_CLIENT_TIMELINE_V2'),
  on('EXPO_PUBLIC_FF_CLIENT_TRAIN_V2'),
  on('EXPO_PUBLIC_FF_COACH_AI_CREDITS'),
  on('EXPO_PUBLIC_FF_COACH_BRIEF'),
  on('EXPO_PUBLIC_FF_COACH_BRIEF_GATE'),
  on('EXPO_PUBLIC_FF_COACH_CLIENT_LOOKUP'),
  on('EXPO_PUBLIC_FF_COACH_COMMUNITY'),
  on('EXPO_PUBLIC_FF_COACH_HOME_V11'),
  on('EXPO_PUBLIC_FF_COACH_ROMAN_NO_DAILY_LIMIT'),
  on('EXPO_PUBLIC_FF_COACH_TABS_V2'),
  on('EXPO_PUBLIC_FF_COMMUNITY_ACKS'),
  on('EXPO_PUBLIC_FF_COMMUNITY_CHALLENGES'),
  on('EXPO_PUBLIC_FF_COMMUNITY_CLASSROOM_POSTS'),
  on('EXPO_PUBLIC_FF_COMMUNITY_EVENTS'),
  on('EXPO_PUBLIC_FF_COMMUNITY_HOME_V2'),
  on('EXPO_PUBLIC_FF_COMMUNITY_SEARCH'),
  on('EXPO_PUBLIC_FF_COMMUNITY_SPACE_CHAT'),
  on('EXPO_PUBLIC_FF_COMMUNITY_WEARABLE_PROMPTS'),
  on('EXPO_PUBLIC_FF_CONSULT_TILES_V2'),
  on('EXPO_PUBLIC_FF_CRISIS_ACTIONS'),
  on('EXPO_PUBLIC_FF_EXTENSION_IMPORT'),
  on('EXPO_PUBLIC_FF_FIRST_RUN_V2'),
  on('EXPO_PUBLIC_FF_FOOD_PLAN_CHECKLIST'),
  on('EXPO_PUBLIC_FF_HABITS_RING'),
  on('EXPO_PUBLIC_FF_HEALTH_PAGES'),
  on('EXPO_PUBLIC_FF_MEAL_PLANS_V2'),
  on('EXPO_PUBLIC_FF_OFFLINE_FOOD_IN_DAY'),
  on('EXPO_PUBLIC_FF_ROMAN_BODYWEIGHT_POLISH'),
  on('EXPO_PUBLIC_FF_ROMAN_CHECKIN_BACKEND_LIVE'),
  on('EXPO_PUBLIC_FF_ROMAN_COMPETENCE_PILL'),
  on('EXPO_PUBLIC_FF_ROMAN_DRAFT_MARK'),
  on('EXPO_PUBLIC_FF_ROMAN_FIRST_PAYMENT_WOW'),
  on('EXPO_PUBLIC_FF_ROMAN_ONBOARDING_POLISH'),
  on('EXPO_PUBLIC_FF_ROMAN_STREAK_BACKEND_LIVE'),
  on('EXPO_PUBLIC_FF_ROMAN_THREE_ARC_ROUTER'),
  on('EXPO_PUBLIC_FF_SHARE_SEND_V1'),
  on('EXPO_PUBLIC_FF_SHARE_SHEET_V2'),
  on('EXPO_PUBLIC_FF_VERIFIED_PROGRESS_SIGNOFF'),
  on('EXPO_PUBLIC_FF_WEARABLE_AI_INSIGHTS'),
  on('EXPO_PUBLIC_FF_YOU_TAB_V2'),
  // W2: Team Mode, off in every profile (D7, #203-E159).
  ['EXPO_PUBLIC_FF_TEAM_MODE', F, F, F],
  // Blood tests and Learn, v1.1 (#ALM-E179, #ALM-E180).
  ['EXPO_PUBLIC_FEATURE_BLOODWORK', F, F, F],
  ['EXPO_PUBLIC_FF_COACH_LESSONS', F, F, F],
  ['EXPO_PUBLIC_FF_LEARN_COURSES', F, F, F],
  ['EXPO_PUBLIC_FF_LEARN_HUB', F, F, F],
  // Already "true" before this job.
  on('EXPO_PUBLIC_FF_CLIENT_CALENDAR'),
  on('EXPO_PUBLIC_FF_CLIENT_TUTORIAL'),
  on('EXPO_PUBLIC_FF_COMMUNITY_COHORTS'),
  on('EXPO_PUBLIC_FF_COMMUNITY_HALL'),
  on('EXPO_PUBLIC_FF_COMMUNITY_TAB'),
  on('EXPO_PUBLIC_FF_CONSULTATION_ONBOARDING'),
  on('EXPO_PUBLIC_FF_DELIVERABLES'),
  on('EXPO_PUBLIC_FF_MWB_AUTOSAVE'),
  on('EXPO_PUBLIC_FF_MWB_PROGRAMS'),
  on('EXPO_PUBLIC_FF_ROMAN_CHAT'),
  // The Android Health Connect build switch, already on.
  ['TGP_ANDROID_HEALTH_CONNECT', '1', '1', '1'],
  // The holds (U1) as before this job, and plain-text DMs now on in every profile (#203-E145, #ALM-E88).
  ['EXPO_PUBLIC_FF_IMPORT_REVIEW', U, U, U],
  ['EXPO_PUBLIC_FF_COMMUNITY_AI_TRIAGE', U, U, U],
  ['EXPO_PUBLIC_FF_STORE_AGE', U, U, U],
  on('EXPO_PUBLIC_FF_COMMUNITY_DM'),
  ['EXPO_PUBLIC_FF_IOS_US_CREDIT_PACK_LINK', U, T, T],
  ['EXPO_PUBLIC_FF_ANDROID_CREDIT_PACK_LINK', U, U, T],
  on('EXPO_PUBLIC_FF_IOS_HIDE_NON_P2P_PURCHASES'),
  // The ruled holds (OR-1217-7 a): Google Pay "false" (D4); the two stub screens unset (#203-E162); the two mocks
  // "false". Voice notes and mentions are unset here and on by the reader's default (SWITCH-ON-M, R1 below).
  ['EXPO_PUBLIC_GOOGLE_PAY_ENABLED', F, F, F],
  ['EXPO_PUBLIC_FF_COMMUNITY_VOICE_NOTES', U, U, U],
  ['EXPO_PUBLIC_FF_COMMUNITY_MENTIONS', U, U, U],
  ['EXPO_PUBLIC_FF_ADMIN_CONTROL_ROOM', U, U, U],
  ['EXPO_PUBLIC_FF_PRIVATE_COMMUNITY_HUB', U, U, U],
  ['EXPO_PUBLIC_USE_MOCK_COMMAND_CENTER', F, F, F],
  ['EXPO_PUBLIC_NOTIFICATIONS_MOCK', F, F, F],
];

describe('build 11: every phone switch on in the store profiles (ALL-ON-M)', () => {
  it.each(TABLE)('%s resolves to production %s, launch A %s, launch B %s', (name, production, a, b) => {
    expect([STORE.production[name], STORE.launchA[name], STORE.launchB[name]]).toEqual([production, a, b]);
  });

  // aiGatewayFlags.ts reads only "1" or "true" (envBool), so a value such as "on" would leave the AI off.
  it('the real AI Gateway reader turns the gateway and every capability on under launch A in a release build', () => {
    const keys = TABLE.map(([name]) => name).filter((name) => name.startsWith('EXPO_PUBLIC_FF_AI_'));
    const saved: Env = { NODE_ENV: process.env.NODE_ENV };
    keys.forEach((k) => (saved[k] = process.env[k]));
    try {
      (process.env as Env).NODE_ENV = 'production';
      keys.forEach((k) => (STORE.launchA[k] === undefined ? delete process.env[k] : (process.env[k] = STORE.launchA[k])));
      jest.isolateModules(() => {
        const { aiGatewayFlags } = require('../aiGatewayFlags');
        expect(aiGatewayFlags).toEqual({
          aiGatewayEnabled: true,
          capabilities: { coach_brief_draft: true, client_path_summary: true, check_in_summary: true, food_log_explain: true },
          showSourceBadge: true,
        });
      });
    } finally {
      Object.entries(saved).forEach(([k, v]) => (v === undefined ? delete process.env[k] : ((process.env as Env)[k] = v)));
    }
  });

  // R1 (SWITCH-ON-M, #203-E181, #ALM-E116): eas.json leaves both names unset (the rows above), so a store build gets
  // the reader's default. In a release build (NODE_ENV as the launch A profile's environment, found by shape) under
  // each store profile's env, voice notes and mentions are on; the name set to "false" still turns each one off.
  const RELEASE = eas.build[launchA].environment as string;
  const SWITCHED = ['EXPO_PUBLIC_FF_COMMUNITY_VOICE_NOTES', 'EXPO_PUBLIC_FF_COMMUNITY_MENTIONS'];
  type Read = { communityVoiceNotes: boolean; communitySpaceMentions: boolean };
  const flagsUnder = (env: Env): Record<string, boolean> => {
    const keys = [...new Set([...Object.keys(env), ...SWITCHED])];
    const saved: Env = { NODE_ENV: process.env.NODE_ENV };
    keys.forEach((k) => (saved[k] = process.env[k]));
    let out: Record<string, boolean> = {};
    try {
      (process.env as Env).NODE_ENV = RELEASE;
      keys.forEach((k) => (env[k] === undefined ? delete process.env[k] : (process.env[k] = env[k])));
      jest.isolateModules(() => {
        out = { ...require('../featureFlags').featureFlags };
      });
    } finally {
      Object.entries(saved).forEach(([k, v]) => (v === undefined ? delete process.env[k] : ((process.env as Env)[k] = v)));
    }
    return out;
  };
  const readUnder = (env: Env): Read => {
    const { communityVoiceNotes, communitySpaceMentions } = flagsUnder(env);
    return { communityVoiceNotes, communitySpaceMentions };
  };
  it.each(Object.keys(STORE) as (keyof typeof STORE)[])(
    'R1 voice notes and mentions are on in a release build under the %s store env; "false" turns each off',
    (which) => {
      const env = STORE[which];
      expect(readUnder(env)).toEqual({ communityVoiceNotes: true, communitySpaceMentions: true });
      expect(readUnder({ ...env, EXPO_PUBLIC_FF_COMMUNITY_VOICE_NOTES: 'false' })).toEqual({ communityVoiceNotes: false, communitySpaceMentions: true });
      expect(readUnder({ ...env, EXPO_PUBLIC_FF_COMMUNITY_MENTIONS: 'false' })).toEqual({ communityVoiceNotes: true, communitySpaceMentions: false });
    },
  );

  // STORE-SWITCHES-M (#ALM-E179, #ALM-E180): blood tests and Learn are v1.1. The store build writes each of the four
  // out as "false" and never leaves one out: Expo's build tool then takes this value over one stored on Expo's site,
  // and the release check stops a build that still got another one.
  const V1_1: [name: string, flag: string][] = [
    ['EXPO_PUBLIC_FEATURE_BLOODWORK', 'bloodwork'],
    ['EXPO_PUBLIC_FF_COACH_LESSONS', 'coachLessons'],
    ['EXPO_PUBLIC_FF_LEARN_COURSES', 'learnCourses'],
    ['EXPO_PUBLIC_FF_LEARN_HUB', 'learnHub'],
  ];
  const isStore = (n?: string): boolean => n === 'production' || (!!n && isStore(eas.build[n].extends));
  const fromStore = names.filter(isStore);

  it.each(V1_1)('v1.1: %s is written out as "false" by the store build alone, and every profile built from it resolves to "false"', (name) => {
    expect(names.filter((n) => name in (eas.build[n].env ?? {}))).toEqual(['production']);
    // The store build, the internal test build and both launch profiles.
    expect(fromStore.map((n) => envOf(n)[name])).toEqual([F, F, F, F]);
  });

  it.each(V1_1)('v1.1: a build in which %s still arrives as "true" is stopped, in every profile built from the store build', (name) => {
    const { checkReleaseEnv } = require('../../../scripts/check-expected-env.js');
    const root = path.join(__dirname, '..', '..', '..');
    const about = (value: string, profile: string): string[] =>
      checkReleaseEnv(root, { [name]: value }, { profile }).errors.filter((e: string) => e.startsWith(`${name} `));
    for (const profile of fromStore) {
      expect(about('true', profile)).toEqual([expect.stringContaining('is "false" in eas.json')]);
      expect(about('false', profile)).toEqual([]);
    }
  });

  it.each(V1_1)('v1.1: with %s the real reader keeps %s off in a release build of every profile built from the store build; "true" turns it on', (name, flag) => {
    for (const profile of fromStore) {
      expect(flagsUnder(envOf(profile))[flag]).toBe(false);
      expect(flagsUnder({ ...envOf(profile), [name]: T })[flag]).toBe(true);
    }
  });
});
