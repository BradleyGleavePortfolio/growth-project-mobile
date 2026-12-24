/**
 * COACH-REQUESTS-M: the booking requests of the coach's Calendar tab, one part of its own (K5 Style C, C_requests). The
 * page reads the requests and keeps its loading and "could not load" states; this part draws the cards, sends Confirm
 * and Decline with the start time on the card, and says what came of it where the card stood. A card that was answered, or
 * that a read takes away, keeps its place until the page is left: no other client's button comes under the thumb. It asks
 * for no navigator.
 */
import React, { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { TextLink } from '../../../ui/buttons/PrimaryButton';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { useApproveSession, useDeclineSession } from '../../../hooks/useScheduling';
import type { useUpcomingSessionsByStatus } from '../../../hooks/useCalendar';
import type { CoachingSession } from '../../../api/schedulingApi';
import { calendarErrorMessage } from '../../../calendar/schedulingErrors';
import { spacing, typography } from '../../../theme/tokens';
import { useTheme } from '../../../theme/ThemeProvider';
import { Loading } from '../meals/mealUi';
import { ClientRound, Facts, NothingThere, RequestCard, SectionHead, ShowMore, WhiteCard, cardStyles, notRefreshed } from './RequestCard';
import { clientName, firstToClose, requestsLine } from './requestWords';

const TICK_MS = 30_000;

export type RequestsSectionProps = {
  /** The page's own read: useUpcomingSessionsByStatus(['requested']). */
  requests: ReturnType<typeof useUpcomingSessionsByStatus>;
  /** The page reads its lists again: "Refresh sessions" was pressed, or an answer was refused. */
  onRefresh: () => void;
  /** true: "Pending requests", "Refresh sessions" at its right and the line under them. false: only "Refresh sessions", the page above says the rest. */
  heading: boolean;
  /** false while the page, or the tab this stands behind, is out of view: the clock stands still and the answers go. */
  inView?: boolean;
  /** false until the first read of a visit is over: what closed while the coach was away just goes, from then on a card keeps its place. */
  fresh?: boolean;
  /** Confirm or Decline was pressed: from now on the page minds whether the coach moves on. */
  onSend?: () => void;
  /** The answer to it has come: `place` is the part it stands in. */
  onAnswer?: (place: View) => void;
};

/** A request seen on this visit: `at` is the start time that gave it its place, `text` the last answer to it. */
type Seen = { session: CoachingSession; at: string; text?: string; refused?: boolean };

/** The time now, at every draw and at least every 30 seconds while the page is in view. */
function useNow(inView: boolean): number {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!inView) return undefined;
    const timer = setInterval(tick, TICK_MS);
    return () => clearInterval(timer);
  }, [inView]);
  return Date.now();
}

export function RequestsSection({ requests, onRefresh, heading, inView = true, fresh = true, onSend, onAnswer }: RequestsSectionProps) {
  const { colors, semanticColors: sc } = useTheme();
  const now = useNow(inView);
  const approve = useApproveSession();
  const decline = useDeclineSession();
  const [seen, setSeen] = useState<Record<string, Seen>>({});
  const [last, setLast] = useState<{ id: string } | null>(null); // the request answered last, anew at every answer
  // Answered requests by id, with the state they were answered in: an older read does not bring one back, a new move does.
  const [answered, setAnswered] = useState<Record<string, string>>({});
  const inFlight = useRef(false);
  const drawn = useRef<Record<string, number>>({}); // how high each card stands in the list
  const foot = useRef<View>(null);

  const actOnRequest = (s: CoachingSession, confirm: boolean) => {
    if (inFlight.current) return;
    inFlight.current = true;
    onSend?.();
    const name = clientName(s, rows);
    setSeen((all) => ({ ...all, [s.id]: { ...all[s.id], session: s, at: all[s.id]?.at ?? s.start_at } })); // it keeps its place until the answer is there
    const say = (text: string, refused: boolean) => {
      setSeen((all) => ({ ...all, [s.id]: { session: s, at: all[s.id]?.at ?? s.start_at, text, refused } }));
      setLast({ id: s.id });
      void (refused ? HapticService.error() : HapticService.success());
      AccessibilityInfo.announceForAccessibilityWithOptions?.(text, { queue: true });
    };
    const handlers = {
      onSuccess: () => {
        setAnswered((all) => ({ ...all, [s.id]: s.updated_at ?? '' }));
        say(confirm
          ? `Confirmed. ${s.title} is now in your Calendar and in ${name ?? 'your client'}'s.`
          : `Declined. ${name ?? 'Your client'} sees the request as not accepted and can pick another time.`, false);
      },
      onError: (err: unknown) => {
        say(calendarErrorMessage(err, confirm ? 'confirm the request' : 'decline the request', 'coach', confirm ? 'approve' : 'decline'), true);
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
    () => (requests.data?.pages ?? []).flat().filter((s) => s.status === 'requested' && answered[s.id] !== (s.updated_at ?? '')),
    [requests.data, answered],
  );
  const more = requests.hasNextPage;
  const underWay = approve.isPending ? approve.variables.id : decline.isPending ? decline.variables.id : null;
  // Off the list, but still in its place: an answered request, one whose answer is under way (the server has it before the
  // phone hears of it), and one that a read took away (with another page it may only have moved on to that).
  const gone = Object.values(seen).filter((r) => (r.text || !more || r.session.id === underWay) && !pending.some((s) => s.id === r.session.id)).map((r) => r.session);
  const at = (s: CoachingSession) => Date.parse(seen[s.id]?.at ?? s.start_at);
  const rows = [...pending, ...gone].sort((a, b) => at(a) - at(b) || (a.id < b.id ? -1 : 1)); // the server's own order (start_at, id)
  const first = firstToClose(pending, more, now);
  const line = requestsLine(pending, more, now);

  useEffect(() => { if (!inView) { setSeen({}); setLast(null); } }, [inView]);
  useEffect(() => {
    if (!inView || !fresh) return;
    // A refusal stays on its card; a request that is asked anew lets its old "Confirmed" go.
    setSeen((all) => ({ ...all, ...Object.fromEntries(pending.map((s) => [s.id, { ...(all[s.id]?.refused ? all[s.id] : null), session: s, at: all[s.id]?.at ?? s.start_at }])) }));
  }, [pending, inView, fresh]);

  // The page brings the answer into sight before anything is painted, and once more when a refused card gets its new time.
  const startsAt = rows.find((s) => s.id === last?.id)?.start_at;
  useLayoutEffect(() => { if (last && foot.current) onAnswer?.(foot.current); }, [last, startsAt, onAnswer]);

  return (
    <>
      <View>
        <View style={[styles.head, !heading && styles.headAlone]}>
          {heading ? <SectionHead first title="Pending requests" /> : null}
          <TextLink label="Refresh sessions" tone="accent" underline={false} onPress={onRefresh} style={styles.refresh} />
        </View>
        {heading && (line || rows.length) ? <Facts line={requests.isRefetchError ? notRefreshed(line ?? '') : line ?? ' '} letter={6.8} style={[typography.bodySmall, cardStyles.grey]} testID="coach-requests-line" /> : null}
      </View>
      {rows.length > 0 ? (
        <View style={styles.list}>
          {rows.map((s) => {
            const { text, refused } = seen[s.id] ?? {};
            const name = clientName(s, rows);
            const closed = gone.includes(s) && s.id !== underWay;
            const said = text && closed && refused && name ? `${name}: ${text}` : text; // the name went with the card
            const words = <Text style={[typography.body, { color: refused ? colors.error : sc.textPrimary }]} testID="coach-request-message">{said ?? `${name ? `${name}'s` : 'This'} request is no longer open.`}</Text>;
            const place = s.id === last?.id ? foot : undefined;
            return (
              <View key={s.id} onLayout={(e) => { drawn.current[s.id] = e.nativeEvent.layout.height; }}>
                {closed ? (
                  <WhiteCard style={[styles.answer, { minHeight: drawn.current[s.id] }]}>
                    <View ref={place} style={cardStyles.who}><ClientRound session={s} /><View style={styles.words}>{words}</View></View>
                  </WhiteCard>
                ) : (
                  <RequestCard session={s} name={name} now={now} first={s.id === first?.id} busy={s.id === underWay}
                    twice={pending.some((o) => o.id !== s.id && o.client_id === s.client_id)} onAnswer={actOnRequest} refusal={refused ? words : null} foot={place} />
                )}
              </View>
            );
          })}
        </View>
      ) : null}
      {pending.length > 0 || requests.isError ? null
        : requests.isFetchedAfterMount || !requests.isFetching ? <NothingThere>No pending requests.</NothingThere>
          : <Loading label="Loading" />}
      {more ? (
        <ShowMore label="Show more requests" disabled={requests.isFetchingNextPage} onPress={() => void requests.fetchNextPage()} testID="coach-requests-more" />
      ) : null}
      {pending.length > 0 ? (
        <Text style={[typography.bodySmall, cardStyles.grey]} testID="coach-requests-rule">
          {"A request you don't answer closes after 48 hours, or an hour before it starts, and the time opens again. Only your own clients can ask you for time."}
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' },
  headAlone: { justifyContent: 'flex-end' },
  refresh: { marginHorizontal: -spacing.xs, flexShrink: 1 }, // the word itself ends on the gutter
  list: { gap: spacing.md },
  answer: { justifyContent: 'center' }, // as high as the card it stands for, so nothing under it moves
  words: { flex: 1, justifyContent: 'center' },
});
