/**
 * communityNavTypes — typed param list + shared nav props for the Community
 * sub-stack (v1-5). The stack is mounted by ClientNavigator ONLY when
 * `featureFlags.communityTab` is true (see ClientNavigator.tsx). The deep-link
 * route is likewise registered only behind that flag.
 */
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { MoreStackParamList } from '../../navigation/ClientNavigator';

export type CommunityStackParamList = {
  /** Container with the Space sub-tab switcher (Today / Hall / Cohorts / DMs). */
  CommunityTab: undefined;
  /** The "today" object — universal home for what's happening for the client. */
  CommunityToday: undefined;
  /** A Space view: Hall (workspace) or a specific Cohort. */
  CommunitySpace: { space: 'hall' | 'cohort'; cohortId?: string };
  /** SC-M1: one space as a chat stream. Registered only behind communitySpaceChat. */
  CommunitySpaceChat: { cohortId: string; messageId?: string };
  /** Single thread / post detail. */
  CommunityThread: { postId: string };
  /**
   * PUBLIC-SPACE-JOIN-M: a coach's public space opened by its link (Style 1 preview, then Join). The token is held in
   * memory only; join '1' is a stranger's Join carried across sign-up by the router, never by a link.
   */
  PublicSpacePreview: { token: string; join?: string };
  /** Single community event detail (v2-3). */
  CommunityEventDetail: { eventId: string };
  /** DM inbox. */
  CommunityDmList: undefined;
  /** Community guidelines, report/block help, contact and block list (Apple 1.2). */
  CommunitySafety: undefined;
  /** Opt-in roster leaderboard (the client's coach roster only). */
  Leaderboard: undefined;
  /** Leaderboard opt-in, display name and what is measured. */
  LeaderboardSettings: { at?: 'what-counts' } | undefined;
  /** Single DM conversation. */
  CommunityDmThread: { recipientId: string; participantLabel?: string };
  /** Compose a post (or, with a recipient, a DM). */
  CommunityComposer:
    | { mode: 'post' }
    | { mode: 'dm'; recipientId: string }
    | undefined;
  /** Single challenge detail (v3-1). Registered only behind communityChallenges. */
  CommunityChallengeDetail: { challengeId: string };
  /** Challenge discovery list (v3-1). Registered only behind communityChallenges. */
  CommunityChallenges: undefined;
  /** Full-text community search (v3-4). Registered only behind communitySearch. */
  CommunityFind: undefined;
  /** Classroom lesson feed (v3-2). Registered only behind communityClassroom. */
  CommunityClassroom: undefined;
  /** Single classroom lesson detail (v3-2). Registered only behind communityClassroom. */
  CommunityLessonDetail: { postId: string };
  /**
   * Single voice-note detail (v3-4 search target). Registered only behind
   * `communitySearch` — a `voice_note_transcript` search hit opens HERE with the
   * underlying voice-note id (NOT a postId), plus the PII-stripped transcript
   * `excerpt` the search row already carried, so the detail can show the matched
   * text without a second round-trip for the transcript body.
   */
  CommunityVoiceNoteDetail: { voiceNoteId: string; excerpt?: string };
  /**
   * Record + send a voice note (v3-3). Registered only behind
   * `communityVoiceNotes`. The target picks the audience the recording is
   * published to (and is disclosed before send):
   *   - { target: 'hall' }                       → the whole community
   *   - { target: 'cohort'; cohortId; cohortName? } → a named cohort
   *   - { target: 'dm'; conversationId; recipientId?; recipientName? } → a DM
   */
  CommunityVoiceComposer:
    | { target: 'hall' }
    | { target: 'cohort'; cohortId: string; cohortName?: string }
    | {
        target: 'dm';
        conversationId: string;
        recipientId?: string;
        recipientName?: string;
      };
  /** BACK-TO-ORIGIN-M: the chat with the coach, over the page the client is on, its contact card and the check-in it opens. */
} & Pick<MoreStackParamList, 'Messages' | 'ContactView' | 'Habits'>;

/** Typed nav prop for the Community sub-stack (route names + params checked). */
export type CommunityNav = NativeStackNavigationProp<CommunityStackParamList>;
export type CommunityRoute<T extends keyof CommunityStackParamList> = RouteProp<
  Record<string, CommunityStackParamList[T]>,
  string
>;
