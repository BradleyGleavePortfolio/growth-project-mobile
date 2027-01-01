/**
 * featureFlags.ts — Centralised feature toggles.
 *
 * Surfaces introduced behind flags are NOT YET WIRED to live endpoints.
 * Each surface is gated here so the production build can ship the
 * scaffolding without exposing empty states to clients/coaches.
 *
 * Resolution order:
 *   1. Explicit `EXPO_PUBLIC_*` env var (string "true" or "1" enables).
 *   2. Default value below.
 *
 * Wave 11 flags default OFF in production, ON when __DEV__ is true so
 * local builds can preview the scaffolding without env juggling.
 *
 * Bloodwork flag defaults OFF unconditionally — flip on per build once
 * backend storage, audit log, and consent capture are live.
 */

const isDev =
  process.env.NODE_ENV !== 'production' &&
  !!(globalThis as { __DEV__?: boolean }).__DEV__;

/**
 * Static env reads. `babel-preset-expo` only inlines *literal*
 * `process.env.EXPO_PUBLIC_<NAME>` member expressions into release bundles;
 * a computed `process.env[key]` lookup survives to runtime, where React
 * Native's `process.env` is empty, so every flag would silently resolve to
 * its fallback in production regardless of EAS env. Every key read by
 * `readFlag` MUST appear here as a literal property (typechecked below).
 */
const PUBLIC_ENV = {
  EXPO_PUBLIC_FF_CLIENT_PROGRESS_V2: process.env.EXPO_PUBLIC_FF_CLIENT_PROGRESS_V2,
  EXPO_PUBLIC_FF_CLIENT_TIMELINE_V2: process.env.EXPO_PUBLIC_FF_CLIENT_TIMELINE_V2,
  EXPO_PUBLIC_FF_CLIENT_TRAIN_V2: process.env.EXPO_PUBLIC_FF_CLIENT_TRAIN_V2,
  EXPO_PUBLIC_FEATURE_BLOODWORK: process.env.EXPO_PUBLIC_FEATURE_BLOODWORK,
  EXPO_PUBLIC_FF_ADMIN_CONTROL_ROOM: process.env.EXPO_PUBLIC_FF_ADMIN_CONTROL_ROOM,
  EXPO_PUBLIC_FF_ANDROID_CREDIT_PACK_LINK: process.env.EXPO_PUBLIC_FF_ANDROID_CREDIT_PACK_LINK,
  EXPO_PUBLIC_FF_C3_STYLE_B: process.env.EXPO_PUBLIC_FF_C3_STYLE_B,
  EXPO_PUBLIC_FF_CLIENT_CALENDAR: process.env.EXPO_PUBLIC_FF_CLIENT_CALENDAR,
  EXPO_PUBLIC_FF_CLIENT_CALENDAR_V2: process.env.EXPO_PUBLIC_FF_CLIENT_CALENDAR_V2,
  EXPO_PUBLIC_FF_CLIENT_HOME_RINGS: process.env.EXPO_PUBLIC_FF_CLIENT_HOME_RINGS,
  EXPO_PUBLIC_FF_CLIENT_PATH_COPILOT: process.env.EXPO_PUBLIC_FF_CLIENT_PATH_COPILOT,
  EXPO_PUBLIC_FF_CLIENT_TUTORIAL: process.env.EXPO_PUBLIC_FF_CLIENT_TUTORIAL,
  EXPO_PUBLIC_FF_CLIENT_BILLING_V2: process.env.EXPO_PUBLIC_FF_CLIENT_BILLING_V2,
  EXPO_PUBLIC_FF_COACH_AI_CREDITS: process.env.EXPO_PUBLIC_FF_COACH_AI_CREDITS,
  EXPO_PUBLIC_FF_COACH_BRIEF: process.env.EXPO_PUBLIC_FF_COACH_BRIEF,
  EXPO_PUBLIC_FF_COACH_BRIEF_GATE: process.env.EXPO_PUBLIC_FF_COACH_BRIEF_GATE,
  EXPO_PUBLIC_FF_COACH_CLIENT_LOOKUP: process.env.EXPO_PUBLIC_FF_COACH_CLIENT_LOOKUP,
  EXPO_PUBLIC_FF_COACH_COMMUNITY: process.env.EXPO_PUBLIC_FF_COACH_COMMUNITY,
  EXPO_PUBLIC_FF_COACH_HOME_V11: process.env.EXPO_PUBLIC_FF_COACH_HOME_V11,
  EXPO_PUBLIC_FF_COACH_LESSONS: process.env.EXPO_PUBLIC_FF_COACH_LESSONS,
  EXPO_PUBLIC_FF_COACH_ROMAN_NO_DAILY_LIMIT: process.env.EXPO_PUBLIC_FF_COACH_ROMAN_NO_DAILY_LIMIT,
  EXPO_PUBLIC_FF_COACH_TABS_V2: process.env.EXPO_PUBLIC_FF_COACH_TABS_V2,
  EXPO_PUBLIC_FF_COMMUNITY_ACKS: process.env.EXPO_PUBLIC_FF_COMMUNITY_ACKS,
  EXPO_PUBLIC_FF_CONSULTATION_ONBOARDING: process.env.EXPO_PUBLIC_FF_CONSULTATION_ONBOARDING,
  EXPO_PUBLIC_FF_CONSULT_TILES_V2: process.env.EXPO_PUBLIC_FF_CONSULT_TILES_V2,
  EXPO_PUBLIC_FF_CRISIS_ACTIONS: process.env.EXPO_PUBLIC_FF_CRISIS_ACTIONS,
  EXPO_PUBLIC_FF_COMMUNITY_AI_TRIAGE: process.env.EXPO_PUBLIC_FF_COMMUNITY_AI_TRIAGE,
  EXPO_PUBLIC_FF_COMMUNITY_CHALLENGES: process.env.EXPO_PUBLIC_FF_COMMUNITY_CHALLENGES,
  EXPO_PUBLIC_FF_COMMUNITY_CLASSROOM_POSTS: process.env.EXPO_PUBLIC_FF_COMMUNITY_CLASSROOM_POSTS,
  EXPO_PUBLIC_FF_COMMUNITY_COHORTS: process.env.EXPO_PUBLIC_FF_COMMUNITY_COHORTS,
  EXPO_PUBLIC_FF_COMMUNITY_DM: process.env.EXPO_PUBLIC_FF_COMMUNITY_DM,
  EXPO_PUBLIC_FF_COMMUNITY_EVENTS: process.env.EXPO_PUBLIC_FF_COMMUNITY_EVENTS,
  EXPO_PUBLIC_FF_COMMUNITY_HALL: process.env.EXPO_PUBLIC_FF_COMMUNITY_HALL,
  EXPO_PUBLIC_FF_COMMUNITY_HOME_V2: process.env.EXPO_PUBLIC_FF_COMMUNITY_HOME_V2,
  EXPO_PUBLIC_FF_COMMUNITY_SEARCH: process.env.EXPO_PUBLIC_FF_COMMUNITY_SEARCH,
  EXPO_PUBLIC_FF_COMMUNITY_TAB: process.env.EXPO_PUBLIC_FF_COMMUNITY_TAB,
  EXPO_PUBLIC_FF_COMMUNITY_VOICE_NOTES: process.env.EXPO_PUBLIC_FF_COMMUNITY_VOICE_NOTES,
  EXPO_PUBLIC_FF_COMMUNITY_SPACE_CHAT: process.env.EXPO_PUBLIC_FF_COMMUNITY_SPACE_CHAT,
  EXPO_PUBLIC_FF_COMMUNITY_MENTIONS: process.env.EXPO_PUBLIC_FF_COMMUNITY_MENTIONS,
  EXPO_PUBLIC_FF_COMMUNITY_WEARABLE_PROMPTS: process.env.EXPO_PUBLIC_FF_COMMUNITY_WEARABLE_PROMPTS,
  EXPO_PUBLIC_FF_DELIVERABLES: process.env.EXPO_PUBLIC_FF_DELIVERABLES,
  EXPO_PUBLIC_FF_EXTENSION_IMPORT: process.env.EXPO_PUBLIC_FF_EXTENSION_IMPORT,
  EXPO_PUBLIC_FF_FIRST_RUN_V2: process.env.EXPO_PUBLIC_FF_FIRST_RUN_V2,
  EXPO_PUBLIC_FF_FOOD_PLAN_CHECKLIST: process.env.EXPO_PUBLIC_FF_FOOD_PLAN_CHECKLIST,
  EXPO_PUBLIC_FF_HABITS_RING: process.env.EXPO_PUBLIC_FF_HABITS_RING,
  EXPO_PUBLIC_FF_HEALTH_PAGES: process.env.EXPO_PUBLIC_FF_HEALTH_PAGES,
  EXPO_PUBLIC_FF_IOS_HIDE_NON_P2P_PURCHASES: process.env.EXPO_PUBLIC_FF_IOS_HIDE_NON_P2P_PURCHASES,
  EXPO_PUBLIC_FF_IOS_US_CREDIT_PACK_LINK: process.env.EXPO_PUBLIC_FF_IOS_US_CREDIT_PACK_LINK,
  EXPO_PUBLIC_FF_IMPORT_REVIEW: process.env.EXPO_PUBLIC_FF_IMPORT_REVIEW,
  EXPO_PUBLIC_FF_LEARN_COURSES: process.env.EXPO_PUBLIC_FF_LEARN_COURSES,
  EXPO_PUBLIC_FF_LEARN_HUB: process.env.EXPO_PUBLIC_FF_LEARN_HUB,
  EXPO_PUBLIC_FF_MEAL_PLANS_V2: process.env.EXPO_PUBLIC_FF_MEAL_PLANS_V2,
  EXPO_PUBLIC_FF_MWB_AUTOSAVE: process.env.EXPO_PUBLIC_FF_MWB_AUTOSAVE,
  EXPO_PUBLIC_FF_MWB_PROGRAMS: process.env.EXPO_PUBLIC_FF_MWB_PROGRAMS,
  EXPO_PUBLIC_FF_OFFLINE_FOOD_IN_DAY: process.env.EXPO_PUBLIC_FF_OFFLINE_FOOD_IN_DAY,
  EXPO_PUBLIC_FF_PRIVATE_COMMUNITY_HUB: process.env.EXPO_PUBLIC_FF_PRIVATE_COMMUNITY_HUB,
  EXPO_PUBLIC_FF_ROMAN_BODYWEIGHT_POLISH: process.env.EXPO_PUBLIC_FF_ROMAN_BODYWEIGHT_POLISH,
  EXPO_PUBLIC_FF_ROMAN_CHAT: process.env.EXPO_PUBLIC_FF_ROMAN_CHAT,
  EXPO_PUBLIC_FF_ROMAN_CHECKIN_BACKEND_LIVE: process.env.EXPO_PUBLIC_FF_ROMAN_CHECKIN_BACKEND_LIVE,
  EXPO_PUBLIC_FF_ROMAN_COMPETENCE_PILL: process.env.EXPO_PUBLIC_FF_ROMAN_COMPETENCE_PILL,
  EXPO_PUBLIC_FF_ROMAN_DRAFT_MARK: process.env.EXPO_PUBLIC_FF_ROMAN_DRAFT_MARK,
  EXPO_PUBLIC_FF_ROMAN_FIRST_PAYMENT_WOW: process.env.EXPO_PUBLIC_FF_ROMAN_FIRST_PAYMENT_WOW,
  EXPO_PUBLIC_FF_ROMAN_ONBOARDING_POLISH: process.env.EXPO_PUBLIC_FF_ROMAN_ONBOARDING_POLISH,
  EXPO_PUBLIC_FF_ROMAN_STREAK_BACKEND_LIVE: process.env.EXPO_PUBLIC_FF_ROMAN_STREAK_BACKEND_LIVE,
  EXPO_PUBLIC_FF_ROMAN_THREE_ARC_ROUTER: process.env.EXPO_PUBLIC_FF_ROMAN_THREE_ARC_ROUTER,
  EXPO_PUBLIC_FF_SHARE_SEND_V1: process.env.EXPO_PUBLIC_FF_SHARE_SEND_V1,
  EXPO_PUBLIC_FF_SHARE_SHEET_V2: process.env.EXPO_PUBLIC_FF_SHARE_SHEET_V2,
  EXPO_PUBLIC_FF_STORE_AGE: process.env.EXPO_PUBLIC_FF_STORE_AGE,
  EXPO_PUBLIC_FF_TEAM_MODE: process.env.EXPO_PUBLIC_FF_TEAM_MODE,
  EXPO_PUBLIC_FF_VERIFIED_PROGRESS_SIGNOFF: process.env.EXPO_PUBLIC_FF_VERIFIED_PROGRESS_SIGNOFF,
  EXPO_PUBLIC_FF_WEARABLE_AI_INSIGHTS: process.env.EXPO_PUBLIC_FF_WEARABLE_AI_INSIGHTS,
  EXPO_PUBLIC_FF_YOU_TAB_V2: process.env.EXPO_PUBLIC_FF_YOU_TAB_V2,
  EXPO_PUBLIC_NOTIFICATIONS_MOCK: process.env.EXPO_PUBLIC_NOTIFICATIONS_MOCK,
} as const;

type PublicEnvKey = keyof typeof PUBLIC_ENV;

function readFlag(key: PublicEnvKey, fallback: boolean): boolean {
  const raw = PUBLIC_ENV[key];
  if (raw == null || raw === '') return fallback;
  const v = String(raw).trim().toLowerCase();
  if (v === '1' || v === 'true' || v === 'yes' || v === 'on') return true;
  if (v === '0' || v === 'false' || v === 'no' || v === 'off') return false;
  return fallback;
}

/** Centralised, typed flag map. Add new flags here as new surfaces land. */
export const featureFlags = {
  /** C8 v2 chart parts; off in every build until the Progress page is ready. */
  clientProgressV2: readFlag('EXPO_PUBLIC_FF_CLIENT_PROGRESS_V2', false),
  /** TIMELINE: the Style C Timeline page, its door on Progress and its push route; off in every build. */
  clientTimelineV2: readFlag('EXPO_PUBLIC_FF_CLIENT_TIMELINE_V2', false),
  /** C1-TRAIN-TAB: the Style C v2 top of the Train tab (week masthead, coach note, today's workout); off in every build. */
  clientTrainV2: readFlag('EXPO_PUBLIC_FF_CLIENT_TRAIN_V2', false),
  /** C5: the Style C buying pages (slice 2: the success moment and what unlocks); off in every build. */
  clientBillingV2: readFlag('EXPO_PUBLIC_FF_CLIENT_BILLING_V2', false),
  /** ROMANMARK: off by default in every build; the operator switches it on once the backend gates in m#731 hold. */
  romanDraftMark: readFlag('EXPO_PUBLIC_FF_ROMAN_DRAFT_MARK', false),
  /** Team management stays hidden for launch, including in development. */
  teamMode: readFlag('EXPO_PUBLIC_FF_TEAM_MODE', false),
  /** The coach Home (spec m#688), only with coachTabsV2 (PK-2a); off, no eas.json line. env: EXPO_PUBLIC_FF_COACH_HOME_V11 */
  coachHomeV11: readFlag('EXPO_PUBLIC_FF_COACH_HOME_V11', false),

  /**
   * COACHTABS: the coach bar becomes Overview, Programs, Money, Calendar,
   * Messages, Clients. Settings opens from Overview, Community from Messages
   * and Team from Clients. Default off; off, the bar is today's.
   *
   * env: EXPO_PUBLIC_FF_COACH_TABS_V2
   */
  coachTabsV2: readFlag('EXPO_PUBLIC_FF_COACH_TABS_V2', false),

  /**
   * LEARN-B (#LEARN-LESSONS op 1): the coach's Lessons editor in Programs
   * (title, text, optional video link, order, delete). Default off; off,
   * Programs is today's.
   *
   * env: EXPO_PUBLIC_FF_COACH_LESSONS
   */
  coachLessons: readFlag('EXPO_PUBLIC_FF_COACH_LESSONS', false),

  /**
   * CRISIS-BTN (owner "#CRISIS-2B - all 3 buttons"): Call 911, Call 988, Text
   * 988 and Message <coach> under Roman's fixed crisis reply, only when the
   * server marks that reply. Default off; off, the room and transcript are today's.
   *
   * env: EXPO_PUBLIC_FF_CRISIS_ACTIONS
   */
  crisisActions: readFlag('EXPO_PUBLIC_FF_CRISIS_ACTIONS', false),

  // ─── Bloodwork ────────────────────────────────────────────────────────────
  /**
   * Client-entered bloodwork / labs review surface. OFF by default —
   * flip on per build (or remotely, once a remote-config layer lands)
   * once backend storage, audit log, and consent capture are live.
   *
   * env: EXPO_PUBLIC_FEATURE_BLOODWORK
   */
  bloodwork: readFlag('EXPO_PUBLIC_FEATURE_BLOODWORK', false),

  // ─── Consultation onboarding (consult-v1) ────────────────────────────────
  /**
   * The full personal-training consultation (chapters 0-8, single P0
   * "I agree" box, readiness screening, summary, macro and plan reveals)
   * replaces the lean flow for new clients. OFF by default in every general
   * build (not `isDev`), ON only in the `clinic` EAS build profile. Rollback
   * is this flag: off mounts the lean flow exactly as before.
   *
   * env: EXPO_PUBLIC_FF_CONSULTATION_ONBOARDING
   */
  consultationOnboarding: readFlag('EXPO_PUBLIC_FF_CONSULTATION_ONBOARDING', false),

  // ─── Launch — Roman-led client tutorial (C08 + C09) ──────────────────────
  /**
   * Roman's tips, one card at the top of each page the first time it is opened
   * (src/tour/README.md), the pinned macro card and the "Message your coach"
   * row on the older Home, the Profile and more "Connected devices" / "Health and sleep" rows at
   * the top of the list (AUDIT-11-125: without it they still show after the
   * plan rows on iPhone and in Health Connect builds), and Settings > Tutorial. OFF by default unconditionally (owner decision
   * T-1); ON only in the `clinic` EAS build profile. Turning it off is the
   * whole rollback: no tips, no cards, no rows.
   *
   * env: EXPO_PUBLIC_FF_CLIENT_TUTORIAL
   */
  clientTutorial: readFlag('EXPO_PUBLIC_FF_CLIENT_TUTORIAL', false),

  // ─── S-SCHED — client Calendar tab (native scheduling) ───────────────────
  /**
   * The client Calendar bottom tab (coach, appointment types, open slots,
   * booking, upcoming sessions, Add to my calendar), the booking
   * push routes into it, and the two Roman tutorial steps that depend on it
   * (Calendar intro, welcome call). OFF by default unconditionally; the
   * kill switch. ON in the clinic and production EAS profiles once the
   * S-SCHED audits pass. Off means: no tab, no Calendar routes, booking
   * pushes open the notification center, the tutorial is exactly as before.
   * Google Calendar sync is unrelated and stays off.
   *
   * env: EXPO_PUBLIC_FF_CLIENT_CALENDAR
   */
  clientCalendar: readFlag('EXPO_PUBLIC_FF_CLIENT_CALENDAR', false),
  /** C4 Style C week. Independent rollout; off in every build unless explicitly enabled. */
  clientCalendarV2: readFlag('EXPO_PUBLIC_FF_CLIENT_CALENDAR_V2', false),

  // ─── Wave 11 — runtime scaffolding ───────────────────────────────────────
  /** Client Path Copilot — AI summaries + drafts on the client home tab. */
  clientPathCopilot: readFlag('EXPO_PUBLIC_FF_CLIENT_PATH_COPILOT', isDev),
  /** Coach Brief — daily morning brief on the coach home tab. */
  coachBrief: readFlag('EXPO_PUBLIC_FF_COACH_BRIEF', isDev),
  /** BRIEFA: today's brief as Concept A, "Roman in the light" (full screen,
   *  at most two suggested actions, list rows for busy kinds). Needs coachBrief
   *  too. Off in every profile; off shows today's brief screen unchanged. */
  coachBriefGate: readFlag('EXPO_PUBLIC_FF_COACH_BRIEF_GATE', false),
  /** Admin Control Room. No route reads it since HIDDEN-OUT-M; it goes with the page's file. */
  adminControlRoom: readFlag('EXPO_PUBLIC_FF_ADMIN_CONTROL_ROOM', isDev),
  /** Private community hub. No route reads it since HIDDEN-OUT-M; it goes with the page's file. */
  privateCommunityHub: readFlag('EXPO_PUBLIC_FF_PRIVATE_COMMUNITY_HUB', isDev),
  /** Voice notes in community chat: hold the mic to record, rows play them back. ON in v1 on iPhone and Android
   *  (#203-E181, SWITCH-ON-M under #ALM-E116), free for every member. The server's own switch is the off switch:
   *  while it is off the server answers 404 and the phone shows one calm line with Try again. "false" here hides it all. */
  communityVoiceNotes: readFlag('EXPO_PUBLIC_FF_COMMUNITY_VOICE_NOTES', true),
  /** SC-M1: a space opens as one chat stream (CommunitySpaceChatScreen). OFF: today's space screens. */
  communitySpaceChat: readFlag('EXPO_PUBLIC_FF_COMMUNITY_SPACE_CHAT', false),
  /** COMMUNITY-MENTIONS-M (#ALM-E88): "@" in a space chat lists who can read it, a pick sends a tag, rows draw tags.
   *  ON in v1 (#203-E181 (4), SWITCH-ON-M under #ALM-E116): the server half, growth-project-backend#1288, is live.
   *  "false" here gives today's box, send and rows. */
  communitySpaceMentions: readFlag('EXPO_PUBLIC_FF_COMMUNITY_MENTIONS', true),
  /** Verified-progress signoff surfaces. Coach + client see status chips
   *  and submission flow even before the backend signoff endpoints land. */
  verifiedProgressSignoff: readFlag(
    'EXPO_PUBLIC_FF_VERIFIED_PROGRESS_SIGNOFF',
    isDev,
  ),

  // ─── PR-13 / PR-15B — Buyer-facing Deliverables timeline + Purchase unpack ─
  /**
   * Buyer-facing Deliverables CTA on `ClientPackagesScreen`, the
   * `DeliverablesScreen` it routes into, and the post-checkout
   * `PurchaseUnpackScreen` (PR-15B).
   *
   * Default posture:
   *   • __DEV__              → ON (`isDev` fallback) so the screens are
   *                            reachable for local development against
   *                            the live PR-15A endpoint or a stub.
   *   • Production / staging → OFF until ops flips
   *                            `EXPO_PUBLIC_FF_DELIVERABLES=true` once
   *                            PR-15A
   *                            (`GET /v1/checkout/purchases/:purchaseId/drops`)
   *                            is deployed. The mobile client is wired
   *                            to gracefully degrade if the endpoint is
   *                            absent (404/501 → calm "deliverables
   *                            coming" state, never an error banner),
   *                            but keeping the flag OFF until rollout
   *                            avoids surfacing the unpack screen at all
   *                            before the contract is live.
   *
   * PR-15B does NOT change the prod default — the rollout toggle stays
   * with ops. Only the docstring is updated; the `isDev` fallback was
   * already the intended dev posture.
   *
   * env: EXPO_PUBLIC_FF_DELIVERABLES
   */
  deliverables: readFlag('EXPO_PUBLIC_FF_DELIVERABLES', isDev),

  // ─── Community v1-5 — mobile client tab ──────────────────────────────────
  // The v1-4 backend (realtime / push / telemetry) is merged; v1-5 is the
  // client mobile surface that consumes it. ALL FOUR flags default OFF
  // UNCONDITIONALLY (not `isDev`) — when the master tab flag is false the
  // Community tab MUST NOT appear in ClientNavigator and its deep-link route
  // MUST NOT register. v1-5 is otherwise dead code at build time. The backend
  // gates are also OFF in prod (FEATURE_COMMUNITY_*), so a dev build that
  // flips these on still degrades gracefully to a calm empty state.

  /** Master Community tab on/off. OFF → no tab, no deep-link route. */
  communityTab: readFlag('EXPO_PUBLIC_FF_COMMUNITY_TAB', false),
  /** Hall space type (coach-wide announcements + cohort posts). */
  communityHall: readFlag('EXPO_PUBLIC_FF_COMMUNITY_HALL', false),
  /** Cohort spaces (coach-defined groups / training blocks). */
  communityCohorts: readFlag('EXPO_PUBLIC_FF_COMMUNITY_COHORTS', false),
  /** Direct messages (client↔coach and client↔client per §2.10 gates). */
  communityDm: readFlag('EXPO_PUBLIC_FF_COMMUNITY_DM', false),
  /**
   * C6-M1S (C6CHAT-S-V2 c01 and x1, MOCK-COMMX2): the Community tab opens on
   * the Forest Pop Community Home (masthead, segment, spaces, Direct messages)
   * and a space page gets the space-list drawer. Needs communityTab. Default
   * off; off, the tab is today's shell.
   *
   * env: EXPO_PUBLIC_FF_COMMUNITY_HOME_V2
   */
  communityHomeV2: readFlag('EXPO_PUBLIC_FF_COMMUNITY_HOME_V2', false),

  // ─── Community v1-6 — mobile coach surface ───────────────────────────────
  // The v1-6 backend (community-cohort-write, community-cohort-members,
  // community-coach-inbox controllers) is merged; v1-6 is the coach-only
  // mobile surface that consumes it: a coach home, aggregated inbox, private
  // drafting lab, cohort management, cohort detail, and a moderation queue.
  //
  // Defaults OFF UNCONDITIONALLY (not `isDev`). When this flag is false the
  // coach navigator MUST NOT register the six CoachCommunity routes and the
  // coach lands on the existing home as today. When true the six routes
  // register and a Community tab appears in the coach bottom nav. The backend
  // gates are also OFF in prod, so a dev build that flips this on still
  // degrades gracefully to a calm Roman-voiced empty state.
  //
  // env: EXPO_PUBLIC_FF_COACH_COMMUNITY
  coachCommunity: readFlag('EXPO_PUBLIC_FF_COACH_COMMUNITY', false),

  // ─── Community v2-2 — coach ack signals + inbox SLA ──────────────────────
  // The v2-2 backend (FEATURE_COMMUNITY_ACKS) adds explicit coach ack-signal
  // transitions (seen -> acked -> replied) plus a read-time SLA snapshot per
  // message. This mobile flag gates the coach-side surface that consumes them:
  // the CoachAckBadge on each inbox row and the per-row "Mark acked"
  // quick-action. Defaults OFF UNCONDITIONALLY (not `isDev`). When false the
  // inbox renders exactly as the v1-6 surface does today (no badge, no
  // quick-action) so the kill switch hides the new UI without breaking the
  // existing inbox. The backend gate is also OFF in prod, so a dev build that
  // flips this on still degrades gracefully.
  //
  // env: EXPO_PUBLIC_FF_COMMUNITY_ACKS
  communityAcks: readFlag('EXPO_PUBLIC_FF_COMMUNITY_ACKS', false),

  // ─── Community v2-4 — AI inbox triage ──────────────────────────
  // The v2-4 backend (FEATURE_COMMUNITY_AI_TRIAGE) adds a read-only AI
  // inbox-triage endpoint (GET /community/ai-triage) that sorts a coach's
  // unanswered community inbox into five fixed categories. This mobile flag
  // gates the coach-side surface that consumes it: a single AiTriageCard
  // banner above the inbox list, visually distinct from human rows and clearly
  // labelled AI-generated. Defaults OFF UNCONDITIONALLY (not `isDev`). When
  // false the inbox renders exactly as it does today (no triage card, no
  // triage fetch) so the kill switch hides the new UI without disturbing the
  // v1-6 inbox or the v2-2 ack surface. The backend gate is also OFF in prod
  // and answers a byte-identical 404 when off, so a dev build that flips this
  // on still degrades gracefully to a calm, typed state.
  //
  // env: EXPO_PUBLIC_FF_COMMUNITY_AI_TRIAGE
  communityAiTriage: readFlag('EXPO_PUBLIC_FF_COMMUNITY_AI_TRIAGE', false),

  // ─── Community v2-3 — event objects (client RSVP + coach lifecycle) ───────
  // The v2-3 backend (community/events controller — create / list / detail /
  // edit / transition / rsvp / replay / reflect) is behind FEATURE_COMMUNITY_
  // EVENTS. This flag gates the matching mobile surface: the client event
  // detail (RSVP + external link) and the coach event list + lifecycle screen.
  //
  // Defaults OFF UNCONDITIONALLY (not `isDev`). When false, the
  // CommunityEventDetail / CoachCommunityEvents routes are NOT registered on
  // the (already flag-gated) community stacks at all — the route screens are
  // wrapped in a `featureFlags.communityEvents && ...` guard in both navigators
  // — so there is zero event UI, no navigator target, and no reachable event
  // surface. Consuming surfaces also read this flag before exposing entry
  // points (discovery cards), giving belt-and-braces containment.
  // There is NO native live room — events carry an external, host-allowlisted
  // link only (Step 0).
  //
  // env: EXPO_PUBLIC_FF_COMMUNITY_EVENTS
  communityEvents: readFlag('EXPO_PUBLIC_FF_COMMUNITY_EVENTS', false),
  romanChat: readFlag('EXPO_PUBLIC_FF_ROMAN_CHAT', false),
  /**
   * Roman P4 / ED.3 — First Payment Wow Screen (coach app). Mobile mirror of
   * the backend's FEATURE_ROMAN_FIRST_PAYMENT gate (Option C —
   * ROMAN_ED3_REWRITE_PLAN.md). When ON, the coach shell subscribes to the
   * backend's FIRST_PAYMENT domain notification (useFirstPaymentNotification)
   * and overlays the celebration screen once (MMKV once-only gate). The mobile
   * client no longer reads the ClientPurchase table directly — the backend owns
   * the first-payment decision and emits a normal notification. Default OFF
   * (production-safe scaffolding); flip on per build once the backend
   * FIRST_PAYMENT emitter is live. Both old and new paths are killable from the
   * server via the backend gate.
   *
   * env: EXPO_PUBLIC_FF_ROMAN_FIRST_PAYMENT_WOW
   */
  romanFirstPaymentWow: readFlag('EXPO_PUBLIC_FF_ROMAN_FIRST_PAYMENT_WOW', false),
  /**
   * Roman P4 / ED.4 — Bodyweight progress chart polish (client app). When ON,
   * the client ProgressScreen mounts the ED.4 `ProgressChartCard` (the SVG +
   * Reanimated draw-in chart with the haptic scrubber) for the weight trend.
   * When OFF, the screen renders the legacy chart/empty state and never mounts
   * the ED.4 animated surface (audit R5 P2 — ED.4 must be flag-gated, with the
   * legacy behaviour preserved off). Default OFF (production-safe scaffolding);
   * flip on per build once the ED.4 polish is signed off.
   *
   * env: EXPO_PUBLIC_FF_ROMAN_BODYWEIGHT_POLISH
   */
  romanFirstPaymentBodyweightPolish: readFlag(
    'EXPO_PUBLIC_FF_ROMAN_BODYWEIGHT_POLISH',
    false,
  ),
  // NOTE (roman-p4 / Option C): the former
  // `romanFirstPaymentRequireBackendHistory` forward-hook flag
  // (EXPO_PUBLIC_FF_ROMAN_REQUIRE_BACKEND_HISTORY) was removed. It was a
  // band-aid for the client-side ClientPurchase same-row replay problem, which
  // no longer exists now that the backend owns the first-payment decision and
  // the mobile client only reacts to the FIRST_PAYMENT notification.

  // ─── Community v3-1 — opt-in challenges ──────────────────────────────────
  // Cohort challenges with personal-progress logging and a STRICTLY OPT-IN,
  // cohort-local leaderboard. Defaults OFF UNCONDITIONALLY (not `isDev`): when
  // false the CommunityChallengeDetail route MUST NOT register and the screen
  // is dead code at build time. The backend gate (FEATURE_COMMUNITY_CHALLENGES)
  // is also OFF in prod, so a dev build that flips this on degrades gracefully.
  //
  // env: EXPO_PUBLIC_FF_COMMUNITY_CHALLENGES
  communityChallenges: readFlag('EXPO_PUBLIC_FF_COMMUNITY_CHALLENGES', false),

  // ─── Community v3-2 — classroom posts (media-backed lessons) ─────────────
  // Coach-authored, media-backed lessons (video/audio/pdf/image) with a
  // release-time lock and pinned ordering. This mobile flag gates the
  // READ-ONLY student surface: the CommunityClassroom feed + the
  // CommunityLessonDetail screen. Defaults OFF UNCONDITIONALLY (not `isDev`):
  // when false neither route registers and both screens are dead code at build
  // time. The backend gate (FEATURE_COMMUNITY_CLASSROOM_POSTS) is also OFF in
  // prod and gates the write routes, so a dev build that flips this on still
  // degrades gracefully to a calm empty/not-available state.
  //
  // env: EXPO_PUBLIC_FF_COMMUNITY_CLASSROOM_POSTS
  communityClassroom: readFlag(
    'EXPO_PUBLIC_FF_COMMUNITY_CLASSROOM_POSTS',
    false,
  ),

  // ─── Community v3-4 — search + wearable-aware coaching prompts ───────────
  // Two paired surfaces consuming the v3-4 backend (FEATURE_COMMUNITY_SEARCH +
  // FEATURE_COMMUNITY_WEARABLE_PROMPTS):
  //   • communitySearch — the CommunityFindScreen (search posts / lessons /
  //     voice-note transcripts / events across the workspace, RLS-scoped).
  //   • communityWearablePrompts — the COACH-ONLY CommunityWearablePromptsScreen
  //     (AI coaching prompts sourced from already-opted-in wearable insights;
  //     never surfaced to clients).
  // Both default OFF UNCONDITIONALLY (not `isDev`): when false neither route
  // registers and both screens are dead code at build time. The backend gates
  // are also OFF in prod, so a dev build that flips these on still degrades
  // gracefully to a calm empty / not-available state.
  //
  // env: EXPO_PUBLIC_FF_COMMUNITY_SEARCH
  communitySearch: readFlag('EXPO_PUBLIC_FF_COMMUNITY_SEARCH', false),
  // env: EXPO_PUBLIC_FF_COMMUNITY_WEARABLE_PROMPTS
  communityWearablePrompts: readFlag(
    'EXPO_PUBLIC_FF_COMMUNITY_WEARABLE_PROMPTS',
    false,
  ),
  // ─── MWB-4 — workout-builder autosave (Google-Docs-style save) ───────────
  // The MWB-3 backend (PATCH /workout-plans/:planId/autosave + POST .../undo,
  // FEATURE_MWB_AUTOSAVE_UNDO) is merged; MWB-4 is the mobile half: a reusable
  // useAutosave hook, an AsyncStorage offline mirror that lets an edit survive
  // an app kill and replay on reconnect, a strict-Zod autosave API layer, and a
  // calm save-state header pill on the coach workout builder.
  //
  // Defaults OFF UNCONDITIONALLY (not `isDev`). When this flag is false the
  // CoachWorkoutBuilderScreen MUST behave byte-identically to its legacy
  // explicit-Save (PUT replace-all) form: zero autosave network calls, zero
  // offline-mirror writes, and no save-state pill rendered. The backend gate
  // (FEATURE_MWB_AUTOSAVE_UNDO) is ALSO off in prod and returns 404 for the
  // autosave route while dark, so even a dev build that flips this flag on
  // degrades to a calm offline/`gone` state rather than an error banner.
  //
  // env: EXPO_PUBLIC_FF_MWB_AUTOSAVE
  mwbAutosave: readFlag('EXPO_PUBLIC_FF_MWB_AUTOSAVE', false),
  // ─── S-MWB — coach Programs library (master workout builder) ────────────
  // ON: the coach "Programs" tab (library, week x day grid that opens the
  // workout builder for each day, saved workouts, bulk assign, add to package,
  // history, promote to regime) replaces the hard-coded Templates tab, and the
  // package content form offers a program picker. Needs the backend
  // FEATURE_MWB_TEMPLATES (the API answers 404 programs_unavailable while off;
  // the screens show that state with a support path). OFF (default): the legacy
  // Templates tab, unchanged.
  //
  // env: EXPO_PUBLIC_FF_MWB_PROGRAMS
  mwbPrograms: readFlag('EXPO_PUBLIC_FF_MWB_PROGRAMS', false),
  // UI-4 (V1_1_UI_SPEC, owner 2026-10-09): the Clients tab becomes the client
  // lookup (Needs you under 15 clients, Search first with A to Z at 15 or
  // more). OFF (default, and in every eas.json profile): today's Clients list,
  // unchanged. Switching it on is its own one-line PR.
  //
  // env: EXPO_PUBLIC_FF_COACH_CLIENT_LOOKUP
  coachClientLookup: readFlag('EXPO_PUBLIC_FF_COACH_CLIENT_LOOKUP', false),
  // ─── UI-3 food logging (V1_1_UI_SPEC UI-3, owner 2026-10-09) ─────────────
  // ON: a coached client's Food tab opens on the day's plan as a checklist:
  // the coach's meals in order, "Ate it as planned" logs one in a tap. No plan
  // for the day, or no coach: today's Food log. OFF (default in every eas.json
  // profile): today's Food log, unchanged. The switch-on is its own PR.
  //
  // env: EXPO_PUBLIC_FF_FOOD_PLAN_CHECKLIST
  foodPlanChecklist: readFlag('EXPO_PUBLIC_FF_FOOD_PLAN_CHECKLIST', false),

  /**
   * OFFLINE-FOOD-M (owner #191-E3): a food saved offline shows in the day, marked "Saved offline",
   * and counts in the totals at once; the pending note says so (W1, waiting on the owner's words).
   * Default off; off, the day and the note are today's (C2-S-17).
   *
   * env: EXPO_PUBLIC_FF_OFFLINE_FOOD_IN_DAY
   */
  offlineFoodInDay: readFlag('EXPO_PUBLIC_FF_OFFLINE_FOOD_IN_DAY', false),
  // UI-1 (owner 10-09, V1_1_UI_SPEC; v1 since owner 10-17 "home-v1"): the rings
  // and tiles client Home. Default off and set by no eas.json profile until the
  // owner switches it on in its own PR; off renders today's Home unchanged.
  //
  // env: EXPO_PUBLIC_FF_CLIENT_HOME_RINGS
  clientHomeRings: readFlag('EXPO_PUBLIC_FF_CLIENT_HOME_RINGS', false),
  // ─── Roman P3 — backend-authority gates ──────────────────────────────────
  // Two P3 Roman surfaces speak from signals the backend `main` does NOT yet
  // expose authoritatively, so each is held behind its own backend-live gate
  // (separate from the master `romanChat` flag). Both default OFF
  // UNCONDITIONALLY so the proxy-signal surfaces stay hidden until the backend
  // ships the real field — flip the matching env var to `true` only once the
  // authoritative contract is live.

  /**
   * §2.4 Coach-brief check-in notice. The host currently derives the notice
   * from a mobile-only Wave 11 scaffold (`latestVerifiedProgress.kind ===
   * 'check_in_consistency'`) that backend `main` does not return. Keep the
   * §2.4 surface hidden until backend `main` exposes an authoritative
   * `latestVerifiedProgress` check-in claim field. OFF until then.
   *
   * env: EXPO_PUBLIC_FF_ROMAN_CHECKIN_BACKEND_LIVE
   */
  romanCheckInBackendLive: readFlag(
    'EXPO_PUBLIC_FF_ROMAN_CHECKIN_BACKEND_LIVE',
    false,
  ),
  /**
   * §2.7 client streak milestone card. The host currently derives the
   * milestone tier from a client-side recomputed logging count, which is not
   * an authoritative backend milestone event. Keep the §2.7 card hidden until
   * the backend exposes an authoritative streak-milestone event (event id,
   * date, tier). OFF until then.
   *
   * env: EXPO_PUBLIC_FF_ROMAN_STREAK_BACKEND_LIVE
   */
  romanStreakBackendLive: readFlag(
    'EXPO_PUBLIC_FF_ROMAN_STREAK_BACKEND_LIVE',
    false,
  ),

  // ─── Roman ED.6 — coach-is-watching competence pill ──────────────────────
  /**
   * ED.6 competence pill ("Your coach reviewed this {relative}."). When OFF the
   * CompetencePill renders nothing on ClientCheckInScreen / ClientMessageScreen
   * even if a real coach_reviewed_at timestamp is present. The backend write
   * path is gated independently by FEATURE_ROMAN_COACH_REVIEWED_AT, so this
   * flag can ship asymmetrically: mobile ON + backend OFF → field always null →
   * pill never renders → no behaviour change. Default OFF UNCONDITIONALLY (not
   * `isDev`) so a dev build never surfaces the pill before the backend lands.
   *
   * env: EXPO_PUBLIC_FF_ROMAN_COMPETENCE_PILL
   */
  romanCompetencePill: readFlag('EXPO_PUBLIC_FF_ROMAN_COMPETENCE_PILL', false),

  // ─── Roman ED.2 — three-arc check-in / brief / review router ─────────
  /**
   * ED.2 three-arc router widget on Coach Home — three completion arcs
   * (check-ins reviewed, brief opened, threads reviewed) that deep-link into
   * the matching coach surfaces on tap. When OFF the CoachThreeArcRouter is
   * NOT mounted on CoachHomeScreen at all (no fetch, no render). The backend
   * counts endpoint is gated independently by FEATURE_ROMAN_THREE_ARC_COUNTS,
   * so this can ship asymmetrically: mobile ON + backend OFF → endpoint returns
   * a zeroed shape → three empty rings → no behaviour change. Default OFF
   * UNCONDITIONALLY (not `isDev`) so a dev build never surfaces the widget
   * before the backend lands.
   *
   * env: EXPO_PUBLIC_FF_ROMAN_THREE_ARC_ROUTER
   */
  romanThreeArcRouter: readFlag('EXPO_PUBLIC_FF_ROMAN_THREE_ARC_ROUTER', false),
  // ─── Roman ED.5 — onboarding polish pass (mobile-only) ───────────────────
  /**
   * ED.5 onboarding polish layer over the existing onboarding flow. When ON,
   * three pure-presentation primitives mount inside the onboarding surfaces:
   *   • StepTransitionView — a cross-fade + 8px upward slide wrapping each
   *     onboarding step's content (replaces the prior hard-cut).
   *   • StripeConnectCard  — a 180deg flip card on the Stripe Connect step that
   *     reveals the connected state on a successful deep-link return.
   *   • PermanenceMarker   — a calm Roman-voiced confirmation marker under the
   *     package / pricing inputs once a coach sets them.
   *
   * When OFF the onboarding screens behave EXACTLY as today (hard-cut
   * transitions, static Stripe card, no permanence marker) and none of the
   * three new components mount — the ED.5 flag-off doctrine pin asserts this.
   * This is a PRESENTATION-ONLY flag: there are zero backend changes and no
   * new telemetry. Default OFF UNCONDITIONALLY (not `isDev`) so a dev build
   * never surfaces the polish before sign-off.
   *
   * env: EXPO_PUBLIC_FF_ROMAN_ONBOARDING_POLISH
   */
  romanOnboardingPolish: readFlag(
    'EXPO_PUBLIC_FF_ROMAN_ONBOARDING_POLISH',
    false,
  ),

  // ─── Importer v0.3 — coach-facing extension import entry ─────────────────
  /**
   * Coach-facing "Import Data" entry. Kill switch: OFF by default
   * (unconditionally, not `isDev`) hides the Settings row, skips the ImportData
   * route, and mounts no network path. Mirrors backend FEATURE_EXTENSION_PAIRING.
   *
   * env: EXPO_PUBLIC_FF_EXTENSION_IMPORT
   */
  extensionImport: readFlag('EXPO_PUBLIC_FF_EXTENSION_IMPORT', false),
  /**
   * Reconstruction-review READ surface (GET /api/scout/reconstruct/entities).
   * A SEPARATE kill switch from `extensionImport`, because the two gate
   * different risks: `extensionImport` gates whether a coach can pair at all,
   * while this gates a polling read against a backend contract that is still
   * moving. Coupling them meant the only way to stop the read was to also stop
   * every coach mid-pairing.
   *
   * Both must be ON for the review surface to fetch: turning this OFF leaves
   * pairing fully working and mounts no reconstruct query or listener.
   *
   * env: EXPO_PUBLIC_FF_IMPORT_REVIEW
   */
  importReview: readFlag('EXPO_PUBLIC_FF_IMPORT_REVIEW', false),

  // ─── Store launch (C11) — App Review 3.1 risk removal ────────────────────
  /**
   * Store launch (App Review): hide, on iOS only, purchases that are NOT
   * 1:1 person-to-person services. Client purchases of 1:1 coach packages
   * stay available: they are real-time 1:1 coaching between a client and an
   * individual coach, filed under Guideline 3.1.3(d) and paid through
   * Stripe. Hidden when ON: coach AI credit packs (CreditPackCheckout and
   * every "Buy credits" entry), coach subscription / seat CTAs in Billing,
   * and any one-to-many (group, cohort, community) paid product.
   *
   * Default: ON in release builds (production + preview), OFF in dev.
   * eas.json also sets it to "true" for the preview and production profiles.
   * Read through `src/config/purchaseSurfaces.ts` (it adds the iOS check).
   *
   * env: EXPO_PUBLIC_FF_IOS_HIDE_NON_P2P_PURCHASES
   */
  iosHideNonP2PPurchases: readFlag('EXPO_PUBLIC_FF_IOS_HIDE_NON_P2P_PURCHASES', !isDev),

  /**
   * Owner decision 10 fallback (09-30): on an iOS store build offered only on
   * the US App Store, coach AI credit packs show again and their Stripe
   * Checkout opens in the system browser (Guideline 3.1.1(a), US storefront
   * external purchase link), never in the in-app WebView. The app cannot read
   * the App Store storefront without a new native module, so this build-time
   * switch stands in for it. OFF unless a build profile sets "true"; eas.json
   * sets it only for the clinic (App Store) profile. Owner action before that
   * build ships: offer the app only on the US storefront (App Store Connect)
   * and mention the US external link in the App Review notes.
   * Read through `src/config/purchaseSurfaces.ts` (creditPackCheckoutMode).
   *
   * env: EXPO_PUBLIC_FF_IOS_US_CREDIT_PACK_LINK
   */
  iosUsCreditPackLink: readFlag('EXPO_PUBLIC_FF_IOS_US_CREDIT_PACK_LINK', false),

  /**
   * PACKS-BOTH-131 (owner 10-08: AI packs must be purchasable on Android and
   * iOS): on an Android release build, coach AI credit packs show and their
   * Stripe Checkout opens in the system browser with the same tgp:// return
   * links as the iOS US link. Every other digital purchase stays hidden on
   * Android (digitalPurchasesHidden is unchanged). OFF unless a build profile
   * sets "true"; eas.json sets it only for the preview profile (the Android
   * test app, installed directly). A Google Play build with it on is an owner
   * decision (Google charges a fee on linked purchases in the US).
   * Read through `src/config/purchaseSurfaces.ts` (creditPackCheckoutMode).
   *
   * env: EXPO_PUBLIC_FF_ANDROID_CREDIT_PACK_LINK
   */
  androidCreditPackLink: readFlag('EXPO_PUBLIC_FF_ANDROID_CREDIT_PACK_LINK', false),

  // ─── CREDITBUILD-143 — coach AI credit pool screens (CREDIT-1/W/S/SW) ─────
  /**
   * The coach AI credit screens the owner approved on 10-13 (Concept 1 "A
   * page in setup" in the S3 look): the "Your AI credits." page after K6/K7
   * in the coach consultation and the "AI credits" row on "Your practice is
   * ready.". Head coaches only; sub-coaches never see them (TM-W). OFF by
   * default unconditionally (not `isDev`) and in every EAS profile. Turn it
   * on only once the Money page shows the AI pool with "Buy more credits"
   * (mobile #686), because the page says that is where they live.
   *
   * env: EXPO_PUBLIC_FF_COACH_AI_CREDITS
   */
  coachAiCredits: readFlag('EXPO_PUBLIC_FF_COACH_AI_CREDITS', false),
  /**
   * Nothing reads it since CREDITS-CLEAR-M (12-27): Roman's line N7 ("Ask me
   * as often as you like. Every conversation uses your AI credits.") left the
   * setup. It stays because eas.json names it and may not change. OFF by
   * default unconditionally.
   *
   * env: EXPO_PUBLIC_FF_COACH_ROMAN_NO_DAILY_LIMIT
   */
  coachRomanNoDailyLimit: readFlag('EXPO_PUBLIC_FF_COACH_ROMAN_NO_DAILY_LIMIT', false),

  // ─── S14 — client AI wearable insight panel ──────────────────────────────
  /**
   * The client Health and Sleep views can show an AI-written insight panel
   * (backend WearableInsightsService, drafted through the AI gateway). AI
   * processing is opt-in (owner D2, consent box 2), and the server checks the
   * client's live box-2 grant on both insight routes, before the cache and
   * before any AI call. Without it the panel shows "AI help is off" with
   * "Allow AI help" (the box-2 sheet); a client with no coach sees "Roman works
   * with a coach" (403 ROMAN_REQUIRES_COACH). Live notes also need the server
   * allow-list value with wearable_insight.* (WEAR-AI-BE); the ALL-ON PR flips
   * this default. No EAS profile sets it. Off, the views show only the client's
   * own data.
   *
   * env: EXPO_PUBLIC_FF_WEARABLE_AI_INSIGHTS
   */
  wearableAiInsights: readFlag('EXPO_PUBLIC_FF_WEARABLE_AI_INSIGHTS', false),

  // ─── C3B-THREAD — client coach thread in Style B "Focus" ─────────────────
  /**
   * The client's coach thread drawn as MOCK-C3 Style B (owner pick: "I like c3
   * option b"): bubbles, a visible tap to send a failed message again,
   * "Waiting to send" while offline, and the coach's read time. OFF
   * UNCONDITIONALLY; with it off the thread is exactly main's.
   *
   * env: EXPO_PUBLIC_FF_C3_STYLE_B
   */
  c3StyleB: readFlag('EXPO_PUBLIC_FF_C3_STYLE_B', false),

  // ─── ONBQ-TILES — consultation questions in Quiet Tiles ──────────────────
  /**
   * Owner pick MOCK-ONBQ option A (path op 1): the consultation questions
   * T1, B1 to B4, N1 and N2 drawn as cream tiles, pills and wheel cards.
   * Answers, order, skips and the saved body are the same either way. OFF
   * UNCONDITIONALLY; off, the questions are exactly main's.
   *
   * env: EXPO_PUBLIC_FF_CONSULT_TILES_V2
   */
  consultTilesV2: readFlag('EXPO_PUBLIC_FF_CONSULT_TILES_V2', false),
  /**
   * HEALTH-1 (owner 10-17 #HEALTH-PAGES op 1, #SLEEP-PLACE op 2): the You row
   * Sleep and recovery opens Health and sleep on Recovery; the Fitness tab gets
   * the forest masthead. Off in every build; off, both are main's.
   * env: EXPO_PUBLIC_FF_HEALTH_PAGES
   */
  healthPages: readFlag('EXPO_PUBLIC_FF_HEALTH_PAGES', false),
  /** HB-B1 (#HABITS-CONCEPT, concept B): Habits opens on the ring, the week strip and tiles.
   * Off in every build; off, Habits is main's list. env: EXPO_PUBLIC_FF_HABITS_RING */
  habitsRing: readFlag('EXPO_PUBLIC_FF_HABITS_RING', false),
  /**
   * SHARE-A (#SHARE-SEND op 1): Share on Progress and the Session summary opens
   * one ShareSheet over the screen; no ShareCard route. Off in every build.
   * env: EXPO_PUBLIC_FF_SHARE_SHEET_V2
   */
  shareSheetV2: readFlag('EXPO_PUBLIC_FF_SHARE_SHEET_V2', false),
  /** SHARE-A: Send to {coach} on the ShareSheet (backend SHARE-BE). Off in every build. env: EXPO_PUBLIC_FF_SHARE_SEND_V1 */
  shareSendV1: readFlag('EXPO_PUBLIC_FF_SHARE_SEND_V1', false),

  // ─── C7 Style B — sign-in and first run (MOCKUP3/C7, index-b-join) ───────
  /**
   * Slice 1: Welcome, Sign in, role choice, Create account, Forgot and Reset
   * password drawn in Style B. Create account keeps today's optional code
   * field (owner #C7-JOIN op 2); the role step drops "I have an invite code"
   * only while the signup policy says the code is optional. Every sign-in,
   * sign-up and reset request is unchanged. OFF by default; with it off every
   * auth screen is exactly main's.
   *
   * env: EXPO_PUBLIC_FF_FIRST_RUN_V2
   */
  firstRunV2: readFlag('EXPO_PUBLIC_FF_FIRST_RUN_V2', false),

  // ─── LEARN-A — Learn: the coach's guidelines and lessons (MOCK-LEARN) ───
  /**
   * Learn as one page for what the client's coach wrote: the guidelines card,
   * the numbered lessons with one next step, and the lesson view with Mark as
   * complete (boards 3, 4, 11-13). The server is the only record of
   * completions. OFF in every build; with it off there is no Learn page and no
   * row or button that opens one.
   *
   * env: EXPO_PUBLIC_FF_LEARN_HUB
   */
  learnHub: readFlag('EXPO_PUBLIC_FF_LEARN_HUB', false),
  /** LEARN-M5 (MOCK-LEARN2 A): Train's course banner and the course home, week and lesson. Off; off, Train is main's. env: EXPO_PUBLIC_FF_LEARN_COURSES */
  learnCourses: readFlag('EXPO_PUBLIC_FF_LEARN_COURSES', false),
  /** MEALBUILD (MOCK-K5 C): Programs > Meal plans and Meals. Off; off, Programs is main's. env: EXPO_PUBLIC_FF_MEAL_PLANS_V2 */
  mealPlansV2: readFlag('EXPO_PUBLIC_FF_MEAL_PLANS_V2', false),

  // ─── C9-S1 — the You tab home in Style C (MOCK-C9) ──────────────────────
  /**
   * The You tab as MOCK-C9 Style C (owner pick C9 = Style C); the tab, the title and the
   * screen reader all say You. OFF UNCONDITIONALLY; off, the tab is exactly main's More list.
   *
   * env: EXPO_PUBLIC_FF_YOU_TAB_V2
   */
  youTabV2: readFlag('EXPO_PUBLIC_FF_YOU_TAB_V2', false),

  /**
   * AGE-PART-1 (#CABO-E78): the app asks the store for the age range of the phone's account, only where the store says a
   * law applies; under 16 gets the stop page (lib/storeAge). Off: no store is asked and nothing is read. It is turned on
   * by this default alone, never in eas.json: that file counts into the native number, so no small update would reach a
   * phone. env: EXPO_PUBLIC_FF_STORE_AGE
   */
  storeAge: readFlag('EXPO_PUBLIC_FF_STORE_AGE', false),
} as const;

export type FeatureFlagKey = keyof typeof featureFlags;

export function isFeatureEnabled(key: FeatureFlagKey): boolean {
  return featureFlags[key];
}

/**
 * Phase 9 — Notification center mock flag.
 * When true, all notification API calls use the in-memory mock store in
 * src/services/notificationsApi.ts. When false, calls hit the real backend
 * at EXPO_PUBLIC_API_URL.
 *
 * Default OFF (production-safe). Demo / screenshot builds opt in via the env
 * var. Production is hard-pinned to "false" in eas.json so a release binary
 * can never accidentally ship with the mock store.
 *
 * env: EXPO_PUBLIC_NOTIFICATIONS_MOCK
 */
export const NOTIFICATIONS_MOCK_ENABLED = __DEV__ && readFlag('EXPO_PUBLIC_NOTIFICATIONS_MOCK', false);
