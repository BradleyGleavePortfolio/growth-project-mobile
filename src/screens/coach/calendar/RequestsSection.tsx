/**
 * COACH-REQUESTS-M: the booking requests of the coach's Calendar tab, one part of its own. The page reads the requests
 * and keeps its loading and "could not load" states; this part draws the cards, sends Confirm and Decline, says what
 * came of it, and offers the next page. It asks for no navigator and draws no page around itself.
 */
import React, { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TextLink } from '../../../ui/buttons/PrimaryButton';
import { useApproveSession, useDeclineSession } from '../../../hooks/useScheduling';
import type { useUpcomingSessionsByStatus } from '../../../hooks/useCalendar';
import type { CoachingSession } from '../../../api/schedulingApi';
import { calendarErrorMessage } from '../../../calendar/schedulingErrors';
import { spacing, typography } from '../../../theme/tokens';
import { useTheme } from '../../../theme/ThemeProvider';
import { NothingThere, RequestCard, SectionHead, ShowMore } from './RequestCard';

export type RequestsSectionProps = {
  /** The page's own read: useUpcomingSessionsByStatus(['requested']). */
  requests: ReturnType<typeof useUpcomingSessionsByStatus>;
  /** "Refresh sessions", and after a refusal: the page reads its lists again. */
  onRefresh: () => void;
  /** true: "Pending requests" with "Refresh sessions" at its right. false: only "Refresh sessions", the page above says Requests. */
  heading: boolean;
};

export function RequestsSection({ requests, onRefresh, heading }: RequestsSectionProps) {
  const { colors, semanticColors: sc } = useTheme();
  const approve = useApproveSession();
  const decline = useDeclineSession();
  const [message, setMessage] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const inFlight = useRef(false);
  const actOnRequest = (s: CoachingSession, confirm: boolean) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setMessage(null);
    const handlers = {
      onSuccess: () => {
        setMessage({
          tone: 'ok',
          text: confirm
            ? `Confirmed. ${s.title} is now under Upcoming sessions and in your client's Calendar.`
            : `Declined. Your client sees the request as not accepted and can pick another time.`,
        });
      },
      onError: (err: unknown) => {
        setMessage({
          tone: 'error',
          text: calendarErrorMessage(
            err,
            confirm ? 'confirm the request' : 'decline the request',
            'coach',
            confirm ? 'approve' : 'decline',
          ),
        });
        onRefresh();
      },
      onSettled: () => { inFlight.current = false; },
    };
    // The start time on this card: a request moved since is refused, not confirmed.
    if (confirm) approve.mutate({ id: s.id, expectedStartAt: s.start_at }, handlers);
    else decline.mutate({ id: s.id, input: { expected_start_at: s.start_at } }, handlers);
  };

  // Server-filtered pages; the status check stays as a guard for an older
  // backend that ignores the filter.
  const pending = useMemo<CoachingSession[]>(
    () => (requests.data?.pages ?? []).flat().filter((s) => s.status === 'requested'),
    [requests.data],
  );

  return (
    <>
      <View style={[styles.head, !heading && styles.headAlone]}>
        {heading ? <SectionHead first title="Pending requests" /> : null}
        <TextLink label="Refresh sessions" tone="accent" underline={false} onPress={onRefresh} style={styles.refresh} />
      </View>
      {message ? <Text accessibilityLiveRegion="polite" style={[typography.body, { color: message.tone === 'error' ? colors.error : sc.textPrimary }]} testID="coach-request-message">{message.text}</Text> : null}
      {pending.length === 0 ? <NothingThere>No pending requests.</NothingThere> : null}
      {pending.map((s) => (
        <RequestCard
          key={s.id}
          session={s}
          busy={(approve.isPending && approve.variables?.id === s.id) || (decline.isPending && decline.variables?.id === s.id)}
          onAnswer={actOnRequest}
        />
      ))}
      {requests.hasNextPage ? (
        <ShowMore label="Show more requests" disabled={requests.isFetchingNextPage} onPress={() => void requests.fetchNextPage()} testID="coach-requests-more" />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' },
  headAlone: { justifyContent: 'flex-end' },
  refresh: { marginHorizontal: -spacing.xs, flexShrink: 1 }, // the word itself ends on the gutter
});
