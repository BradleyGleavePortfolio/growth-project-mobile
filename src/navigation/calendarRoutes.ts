import type { MoreStackParamList } from './ClientNavigator';

/**
 * S-SCHED — client Calendar tab stack routes. Registered only when
 * featureFlags.clientCalendar is on (see ClientNavigator).
 */
export type CalendarStackParamList = {
  CalendarHome: undefined;
  /**
   * Pick a time and book (or move an existing session).
   *   - no sessionTypeId: the client picks what to book first; no coachId either: from every coach they have.
   *   - welcome: resolve the coach's welcome appointment type (tutorial end).
   *   - rescheduleSessionId: move that session instead of booking a new one.
   *   - fromChoice: the choice opened this page; once it is booked or may be, the choice leaves the stack.
   */
  CalendarBook: {
    coachId?: string;
    sessionTypeId?: string;
    rescheduleSessionId?: string;
    welcome?: boolean;
    fromChoice?: boolean;
  };
  CalendarSession: { sessionId: string };
  /** BACK-TO-ORIGIN-M: a planned workout and the coach's chat, with the check-in it opens, open here, so Back leads to the calendar. */
} & Pick<MoreStackParamList, 'WorkoutAssignmentDetail' | 'Messages' | 'ContactView' | 'Habits'>;
