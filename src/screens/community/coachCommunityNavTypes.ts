/**
 * coachCommunityNavTypes — typed param list + shared nav props for the v1-6
 * Coach Community sub-stack. The stack is mounted by CoachNavigator ONLY when
 * `featureFlags.coachCommunity` is true (see CoachNavigator.tsx). When the flag
 * is OFF none of these routes register, so none are reachable by deep link.
 */
import type {
  NavigationProp,
  RouteProp,
  ParamListBase,
} from '@react-navigation/native';

export type CoachCommunityStackParamList = {
  /** Top-level coach landing: unread inbox, active cohorts, flagged today. */
  CoachCommunityHome: undefined;
  /** Aggregated unanswered items across the coach's cohorts. */
  CoachCommunityInbox: undefined;
  /** List of the coach's cohorts with a create-cohort FAB. */
  CoachCommunityCohorts: undefined;
  /** Cohort header + member list + invite / remove flows. */
  CoachCommunityCohortDetail: { cohortId: string; cohortName?: string };
  /** SC-M1: one space as a chat stream. Registered only behind communitySpaceChat. */
  CommunitySpaceChat: { cohortId: string; messageId?: string };
  /** A single post: title, body, author, timestamp, reply thread. */
  CoachCommunityPostDetail: { postId: string; flagged?: boolean };
  /** Flagged-content moderation queue (hide, confirmed). */
  CoachCommunityModeration: undefined;
  /** Coach event list + lifecycle management (v2-3). */
  CoachCommunityEvents: undefined;
  /** COACH-COMMUNITY-SEARCH-M: Search across the community (c10); registered with the S v2 Home and communitySearch. */
  CoachCommunitySearch: undefined;
  /**
   * COACH-ONLY wearable coaching prompts for a single client (v3-4).
   * Registered only behind `featureFlags.communityWearablePrompts`.
   */
  CoachCommunityWearablePrompts: { clientId: string; clientName?: string };
  /**
   * A client's voice note, opened from its inbox row (VOICE-INBOX, #167-4).
   * Registered only behind `featureFlags.communityVoiceNotes`.
   */
  CommunityVoiceNoteDetail: { voiceNoteId: string; excerpt?: string };
  /** COACH-EDIT-LAYOUT-M: Edit layout (C6CHAT-S-V2 l1), from the Home's SPACES line; registered with the S v2 Home only. */
  CoachCommunityEditLayout: undefined;
  /** COACH-DM-M: the coach's community DM list (behind featureFlags.communityDm). */
  CoachCommunityDmList: undefined;
  /** One client's DM thread; `name` is the roster name for a first paint (the screen reads the roster too). */
  CommunityDmThread: { recipientId: string; name?: string };
  /** New message: pick one of the coach's active clients. */
  CoachCommunityDmNew: undefined;
  /**
   * D10-BUILD-COMMUNITY: New space (name and kind, then who can join); registered with the S v2 Home only. From Edit
   * layout (COACH-EDIT-LAYOUT-M): `kind: 'section'` for New section, and `levels`, each section's level in the coach's
   * draft (FIX-CELM-1: LS N1 types them, LO C3 adds levels).
   */
  CoachCommunityNewSpace: { kind?: 'section'; levels?: Record<string, number> } | undefined;
};

/** Loosely-typed nav prop used by the screens (matches the codebase pattern). */
export type CoachCommunityNav = NavigationProp<ParamListBase>;
export type CoachCommunityRoute<T extends keyof CoachCommunityStackParamList> =
  RouteProp<Record<string, CoachCommunityStackParamList[T]>, string>;
