/**
 * ALL-ON-M (V1 row ALL-ON, #ALM-E85): build 10 ships with every phone switch on.
 *
 * The class: every phone switch whose store value lives in eas.json. Each row below is one switch and the value
 * the three store profiles resolve it to, the way EAS resolves `extends` (scripts/eas-profile.js). "production"
 * is the production profile; "launch A" is the store profile that extends production and builds for the
 * production environment; "launch B" is the profile that extends launch A. They are found by that shape, never by
 * name. `undefined` means the switch is not set, so the reader's default (off) applies.
 *
 * Holds (not "true" on purpose): FOOD_PLAN_CHECKLIST stays "false" in launch A and B (R4); TEAM_MODE goes on in
 * launch A and B only (R4, deviceLoop.test.js); IMPORT_REVIEW (#ALM-D84 op 3) and COMMUNITY_AI_TRIAGE (v1.1) stay
 * unset; COMMUNITY_DM stays "false" (#203-E141); both credit-pack links (store rules, featureFlags.ts) and
 * IOS_HIDE_NON_P2P_PURCHASES (App Review) stay as they were; TGP_ANDROID_HEALTH_CONNECT is a build switch, "1".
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
  // W1: the 60 switches this job turns on in production (every profile built from it inherits them).
  on('EXPO_PUBLIC_FEATURE_BLOODWORK'),
  on('EXPO_PUBLIC_FF_ADMIN_CONTROL_ROOM'),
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
  on('EXPO_PUBLIC_FF_COACH_LESSONS'),
  on('EXPO_PUBLIC_FF_COACH_ROMAN_NO_DAILY_LIMIT'),
  on('EXPO_PUBLIC_FF_COACH_TABS_V2'),
  on('EXPO_PUBLIC_FF_COMMUNITY_ACKS'),
  on('EXPO_PUBLIC_FF_COMMUNITY_CHALLENGES'),
  on('EXPO_PUBLIC_FF_COMMUNITY_CLASSROOM_POSTS'),
  on('EXPO_PUBLIC_FF_COMMUNITY_EVENTS'),
  on('EXPO_PUBLIC_FF_COMMUNITY_HOME_V2'),
  on('EXPO_PUBLIC_FF_COMMUNITY_SEARCH'),
  on('EXPO_PUBLIC_FF_COMMUNITY_SPACE_CHAT'),
  on('EXPO_PUBLIC_FF_COMMUNITY_VOICE_NOTES'),
  on('EXPO_PUBLIC_FF_COMMUNITY_WEARABLE_PROMPTS'),
  on('EXPO_PUBLIC_FF_CONSULT_TILES_V2'),
  on('EXPO_PUBLIC_FF_CRISIS_ACTIONS'),
  on('EXPO_PUBLIC_FF_EXTENSION_IMPORT'),
  on('EXPO_PUBLIC_FF_FIRST_RUN_V2'),
  ['EXPO_PUBLIC_FF_FOOD_PLAN_CHECKLIST', T, F, F],
  on('EXPO_PUBLIC_FF_HABITS_RING'),
  on('EXPO_PUBLIC_FF_HEALTH_PAGES'),
  on('EXPO_PUBLIC_FF_LEARN_COURSES'),
  on('EXPO_PUBLIC_FF_LEARN_HUB'),
  on('EXPO_PUBLIC_FF_MEAL_PLANS_V2'),
  on('EXPO_PUBLIC_FF_OFFLINE_FOOD_IN_DAY'),
  on('EXPO_PUBLIC_FF_PRIVATE_COMMUNITY_HUB'),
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
  on('EXPO_PUBLIC_GOOGLE_PAY_ENABLED'),
  // W2: Team Mode, on in launch A and B only.
  ['EXPO_PUBLIC_FF_TEAM_MODE', F, T, T],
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
  // The six holds (U1), as before this job.
  ['EXPO_PUBLIC_FF_IMPORT_REVIEW', U, U, U],
  ['EXPO_PUBLIC_FF_COMMUNITY_AI_TRIAGE', U, U, U],
  ['EXPO_PUBLIC_FF_COMMUNITY_DM', U, F, F],
  ['EXPO_PUBLIC_FF_IOS_US_CREDIT_PACK_LINK', U, T, T],
  ['EXPO_PUBLIC_FF_ANDROID_CREDIT_PACK_LINK', U, U, T],
  on('EXPO_PUBLIC_FF_IOS_HIDE_NON_P2P_PURCHASES'),
];

describe('build 10: every phone switch on in the store profiles (ALL-ON-M)', () => {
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
});
