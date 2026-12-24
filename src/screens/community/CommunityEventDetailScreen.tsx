/**
 * CommunityEventDetailScreen — the client-facing detail for a single community
 * EVENT (v2-3). Shows the event title, lifecycle state, schedule, description,
 * a live RSVP summary, a state-aware RSVP affordance, and — when present — a
 * single EXTERNAL link the client opens in the system browser.
 *
 * NO NATIVE LIVE ROOM (Step 0): there is no in-app room or player. The
 * `external_url` is an externally-hosted, host-allowlisted link; opening it
 * hands off to the OS browser and the VISIBLE copy says so ("… in browser").
 * Nothing here says "join native room". External links are scheme-guarded
 * (https only) before they ever reach `Linking.openURL`.
 *
 * Style C (COMMUNITY-C-3-M): the state, whole title, day and answers stand on
 * the bar's green, which scrolls and stays green on a bounce; words, link and
 * the RSVP stand on white cards. An answer that failed says so right over the
 * buttons and is brought into view.
 *
 * THREE distinct branches (UX P0.2 / doctrine §6.2): a still wait; an
 * honest error surface with retry on failure (never a calm/empty masquerade);
 * and a NEUTRAL event empty state (a calm line icon + direct copy + one "Back
 * to community" action — no mascot voice or avatar) when the event id resolves
 * to nothing. RSVP is optimistic with rollback, and a failed RSVP surfaces a
 * calm inline error (a 409 also refetches to reconcile).
 *
 * RSVP hierarchy (UX): the affordance is state-specific rather than three equal
 * buttons — when the viewer has not responded, "Going" is the primary action
 * and "Maybe" is secondary; once they are going, the surface shows a calm
 * "You're going" confirmation with quiet Change / Withdraw; a "maybe" viewer
 * gets a primary "Switch to going". A successful save or withdraw shows a brief
 * confirmation. Accessibility labels carry the RSVP'd status; the selected
 * state is never colour-only (a check glyph + label back it up).
 */
import React, { useCallback, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  View,
  Text,
  StyleSheet,
  ScrollView,
  Linking,
  Platform,
  useWindowDimensions,
} from 'react-native';
import CommunityPage from '../../components/community/CommunityPage';
import { CommunityDidNotLoad, CommunityWait } from '../../components/community/CommunityStates';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTheme } from '../../theme/useTheme';
import { colors, gold, layout, radius, spacing, typography, type SemanticTokens } from '../../theme/tokens';
import HapticPressable from '../../components/HapticPressable';
import { stateMeta, formatEventStart, rsvpSummary } from '../../components/community/EventCard';
import CompletionToast, {
  useCompletionToast,
} from '../../components/community/CompletionToast';
import { useCommunityMe } from '../../hooks/useCommunity';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { placeOnPage } from '../../ui/layout/keepInView';
import { StyleCMastheadView } from '../../ui/layout/StyleCPage';
import { useCommunityEvent, useRsvpEvent } from '../../hooks/useCommunityEvents';
import { useTakenAway } from '../../hooks/useTakenAway';
import { describeMutationError } from '../../api/communityEventsApi';
import { safeExternalEventUrl } from '../../utils/safeExternalEventUrl';
import { externalLinkAllowed } from '../../config/purchaseSurfaces';
import type {
  CommunityClientRsvpStatus,
  CommunityEventState,
} from '../../api/communityEventsApi';
import type { CommunityNav, CommunityRoute } from './communityNavTypes';

/** Link affordance copy by state — HONEST that it leaves the app for the browser. */
function linkLabel(state: CommunityEventState | string): string {
  if (state === 'replay' || state === 'reflected') return 'Watch replay in browser';
  return 'Open link in browser';
}

export default function CommunityEventDetailScreen(): React.ReactElement {
  const { semanticColors } = useTheme();
  const navigation = useNavigation<CommunityNav>();
  const route = useRoute<CommunityRoute<'CommunityEventDetail'>>();
  const eventId = route.params?.eventId ?? '';
  const me = useCommunityMe();
  const completion = useCompletionToast();

  const eventQuery = useCommunityEvent(eventId.length > 0 ? eventId : undefined);
  const rsvp = useRsvpEvent(eventId, me.data?.workspace_id ?? undefined);
  const event = eventQuery.data;

  // Calm inline error for a failed external-link open or a failed RSVP.
  const [linkError, setLinkError] = useState<string | null>(null);
  const [rsvpError, setRsvpError] = useState<string | null>(null);

  const onOpenLink = useCallback(() => {
    setLinkError(null);
    const safe = safeExternalEventUrl(event?.external_url);
    // Audit #304 B2: on hidden iOS builds a payment / non-attendance link
    // never opens, even if the button were somehow reached.
    if (!safe || !externalLinkAllowed(safe)) {
      setLinkError('This link can’t be opened safely.');
      return;
    }
    void Linking.openURL(safe).catch(() => {
      setLinkError('That link did not open on this phone. Try again, or open it from your browser.');
    });
  }, [event?.external_url]);

  const onRsvp = useCallback(
    (status: CommunityClientRsvpStatus, confirmation: string) => {
      if (rsvp.isPending) return;
      setRsvpError(null);
      rsvp.mutate(status, {
        onSuccess: () => completion.show(confirmation),
        onError: (err) => {
          const info = describeMutationError(err);
          setRsvpError(info.message);
          if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(info.message); // Android reads the live line
          if (info.conflict) void eventQuery.refetch();
        },
      });
    },
    [rsvp, completion, eventQuery],
  );

  // The sentence of an answer that failed comes into view when it is drawn, with the button under it: a press low on the
  // page, or the sentence itself, can put either out of sight.
  const page = useRef<ScrollView>(null);
  const failure = useRef<View>(null);
  const linkFailure = useRef<View>(null);
  const seen = useRef({ y: 0, height: 0 });
  const still = useReducedMotion();
  const showFailure = (sentence: View | null) => {
    const at = placeOnPage(page.current, sentence);
    if (!at) return;
    const { y, height } = seen.current;
    const end = at.top + at.height + layout.buttonHeight + 2 * spacing.md;
    const to = Math.max(0, Math.min(at.top - spacing.md, Math.max(y, end - height)));
    if (to !== y) page.current?.scrollTo({ y: to, animated: !still });
  };
  // The event in hand stays when the read after an answer found no signal; one the server no longer gives does not.
  const kind = (eventQuery.error as { kind?: string } | null)?.kind;
  const gone = useTakenAway(eventQuery.isError && kind !== 'network' && kind !== 'server', eventQuery.isSuccess);
  const card = [styles.card, { backgroundColor: semanticColors.bgSurface, borderColor: semanticColors.surface.sageLine }];
  const green = { backgroundColor: semanticColors.surface.masthead };

  // ── Loading ────────────────────────────────────────────────────────────────
  if (eventQuery.isLoading) {
    return (
      <CommunityPage title="Event" headerTestID="community-event-header" testID="community-event-detail-screen">
        <View
          style={styles.wait}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel="Loading event"
          accessibilityState={{ busy: true }}
          testID="community-event-detail-loading"
        >
          <CommunityWait />
        </View>
      </CommunityPage>
    );
  }

  // ── Error ────────────────────────────────────────────────────────────────────
  if (gone || (eventQuery.isError && !event)) {
    return (
      <CommunityPage title="Event" headerTestID="community-event-header" testID="community-event-detail-screen">
        <CommunityDidNotLoad words="This event did not load. Check your connection and try again." onRetry={() => eventQuery.refetch()}
          busy={eventQuery.isRefetching} retryTestID="community-event-detail-retry" />
      </CommunityPage>
    );
  }

  // ── Empty (no such event) — NEUTRAL, never a mascot voice/avatar ─────────────
  if (!event) {
    return (
      <CommunityPage title="Event" headerTestID="community-event-header" testID="community-event-detail-screen">
        <View style={[card, styles.gone]} testID="community-event-detail-empty">
          <View style={[styles.tile, { backgroundColor: semanticColors.surface.sage }]}>
            <Ionicons name="calendar-outline" size={22} color={semanticColors.accent} />
          </View>
          <Text style={[styles.goneTitle, { color: semanticColors.textPrimary }]}>This event is gone</Text>
          <Text style={styles.goneBody}>
            It may have been removed or never existed. Head back to find what’s
            happening now.
          </Text>
          <HapticPressable
            intent="medium"
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Back to community"
            testID="community-event-detail-empty-action"
            containerStyle={styles.wide}
            style={[styles.filled, { backgroundColor: semanticColors.accent }]}
          >
            <Text style={[styles.filledLabel, { color: semanticColors.textOnAccent }]}>Back to community</Text>
          </HapticPressable>
        </View>
      </CommunityPage>
    );
  }

  const summary = rsvpSummary(event);
  const meta = stateMeta(event.state);
  const viewerStatus = event.viewer_rsvp_status;
  const showRsvp = !event.canceled && event.state !== 'reflected';
  const link = event.external_url && externalLinkAllowed(safeExternalEventUrl(event.external_url)) ? (
    <>
      {linkError ? <View ref={linkFailure} onLayout={() => showFailure(linkFailure.current)}><Failure words={linkError} testID="community-event-detail-link-error" /></View> : null}
      <HapticPressable
        intent="medium"
        onPress={onOpenLink}
        accessibilityRole="link"
        accessibilityLabel={`${linkLabel(event.state)} (opens outside the app)`}
        testID="community-event-detail-link"
        style={[styles.outlined, { borderColor: semanticColors.accent }]}
      >
        <Ionicons name="open-outline" size={16} color={semanticColors.accent} />
        <Text style={[styles.outlinedLabel, { color: semanticColors.accent }]}>{linkLabel(event.state)}</Text>
      </HapticPressable>
    </>
  ) : null;

  return (
    <CommunityPage title="Event" headerTestID="community-event-header" testID="community-event-detail-screen">
      <ScrollView
        ref={page}
        contentContainerStyle={styles.content}
        onLayout={(e) => { seen.current.height = e.nativeEvent.layout.height; }}
        onScroll={(e) => { seen.current.y = e.nativeEvent.contentOffset.y; }}
        scrollEventThrottle={16}
      >
        {/* iOS overscroll above the title stays the bar's green, never a strip of sand. */}
        <View style={[styles.over, green]} importantForAccessibility="no" accessibilityElementsHidden pointerEvents="none" />
        <StyleCMastheadView
          title={event.title}
          compact
          foot="round"
          style={[styles.mast, green]}
          above={
            <View style={[styles.badge, { backgroundColor: semanticColors.surface.sage }]}>
              <Text style={[styles.badgeLabel, { color: semanticColors.accent }]}>{event.canceled ? 'Canceled' : meta.label}</Text>
            </View>
          }
        >
          <MetaRow icon="calendar-outline" words={formatEventStart(event.starts_at)} />
          {summary.length > 0 ? <MetaRow icon="people-outline" words={summary} /> : null}
        </StyleCMastheadView>

        {event.description || link ? (
          <View style={card}>
            {event.description ? <Text style={[typography.body, { color: semanticColors.textPrimary }]}>{event.description}</Text> : null}
            {link}
          </View>
        ) : null}

        {showRsvp ? (
          <View style={card}>
            <RsvpSection
              status={viewerStatus}
              pending={rsvp.isPending}
              onRsvp={onRsvp}
              failed={rsvpError ? <View ref={failure} onLayout={() => showFailure(failure.current)}><Failure words={rsvpError} testID="community-event-rsvp-error" /></View> : null}
              colors={semanticColors}
            />
          </View>
        ) : null}
      </ScrollView>

      <CompletionToast state={completion.toast} />
    </CommunityPage>
  );
}

/** One line with its sign, light on the green. */
function MetaRow({ icon, words }: { icon: 'calendar-outline' | 'people-outline'; words: string }): React.ReactElement {
  const muted = useTheme().semanticColors.textOnMastheadMuted;
  return (
    <View style={styles.metaRow}>
      <Ionicons name={icon} size={16} color={muted} />
      <Text style={[styles.meta, { color: muted }]}>{words}</Text>
    </View>
  );
}

/** What went wrong with a press, right over its button: ink with a gold edge at the left. */
function Failure({ words, testID }: { words: string; testID: string }): React.ReactElement {
  return (
    <View accessibilityLiveRegion="polite" style={styles.failure}>
      <Text style={[typography.bodySmall, { color: useTheme().semanticColors.textPrimary }]} testID={testID}>{words}</Text>
    </View>
  );
}

// ─── RSVP section: state-specific hierarchy (UX) ─────────────────────────────

interface RsvpSectionProps {
  status: string | null;
  pending: boolean;
  onRsvp: (status: CommunityClientRsvpStatus, confirmation: string) => void;
  /** The sentence of an answer that failed, drawn right over the buttons. */
  failed: React.ReactNode;
  colors: SemanticTokens;
}

/**
 * Renders ONE primary RSVP path for the viewer's current state (Hick's Law:
 * a single obvious next action, secondary choices de-emphasised):
 *   - not responded → primary "Going" + secondary "Maybe"
 *   - going         → calm "You're going" confirmation + quiet Change / Withdraw
 *   - maybe         → primary "Switch to going" + quiet Change / Withdraw
 *   - declined      → primary "Going" + secondary "Maybe" (re-offer)
 * Selected state is reinforced with a check glyph + label, never colour alone.
 */
function RsvpSection({
  status,
  pending,
  onRsvp,
  failed,
  colors: sc,
}: RsvpSectionProps): React.ReactElement {
  const going = status === 'going';
  const maybe = status === 'maybe';
  // Two halves of a small phone are too narrow for these words from about 160 percent on: then they stand one under the other.
  const row = useWindowDimensions().fontScale >= 1.6 ? styles.rsvpStack : styles.rsvpQuietRow;

  if (going) {
    return (
      <>
        <View
          style={styles.rsvpConfirmRow}
          accessibilityRole="text"
          accessibilityLabel="You're going. RSVP'd: going."
          testID="community-event-rsvp-going-state"
        >
          <Ionicons name="checkmark-circle" size={22} color={sc.accent} />
          <Text style={[styles.strong, { color: sc.textPrimary }]}>You’re going</Text>
        </View>
        {failed}
        <View style={row}>
          <QuietRsvpButton
            label="Change to maybe"
            a11y="Change RSVP to maybe"
            disabled={pending}
            onPress={() => onRsvp('maybe', 'Changed to maybe.')}
            color={sc.accent}
            testID="community-event-rsvp-maybe"
          />
          <QuietRsvpButton
            label="Withdraw"
            a11y="Withdraw your RSVP"
            disabled={pending}
            onPress={() => onRsvp('declined', 'RSVP withdrawn.')}
            color={sc.accent}
            testID="community-event-rsvp-declined"
          />
        </View>
      </>
    );
  }

  // maybe → primary switch to going; not-responded / declined → offer Going.
  const heading = maybe ? 'You said maybe' : 'Will you be there?';
  return (
    <>
      <Text style={[typography.h3, { color: sc.textPrimary }]}>{heading}</Text>
      {failed}
      <PrimaryRsvpButton
        label={maybe ? 'Switch to going' : 'Going'}
        a11y={maybe ? "Switch RSVP to going" : "RSVP going"}
        selected={false}
        disabled={pending}
        onPress={() => onRsvp('going', "You're going.")}
        colors={sc}
        testID="community-event-rsvp-going"
      />
      <View style={row}>
        <QuietRsvpButton
          label={maybe ? 'Selected: maybe' : 'Maybe'}
          a11y={maybe ? "RSVP'd: maybe" : 'RSVP maybe'}
          disabled={pending}
          selected={maybe}
          onPress={() => onRsvp('maybe', 'Marked as maybe.')}
          color={sc.accent}
          testID="community-event-rsvp-maybe"
        />
        {!maybe ? (
          <QuietRsvpButton
            label="Can’t make it"
            a11y="RSVP can't make it"
            disabled={pending}
            onPress={() => onRsvp('declined', 'Marked as can’t make it.')}
            color={sc.accent}
            testID="community-event-rsvp-declined"
          />
        ) : null}
      </View>
    </>
  );
}

function PrimaryRsvpButton({
  label,
  a11y,
  selected,
  disabled,
  onPress,
  colors: sc,
  testID,
}: {
  label: string;
  a11y: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
  colors: SemanticTokens;
  testID: string;
}): React.ReactElement {
  return (
    <HapticPressable
      intent="success"
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ selected, disabled }}
      testID={testID}
      style={[styles.filled, { backgroundColor: sc.accent }]}
    >
      {selected ? (
        <Ionicons name="checkmark" size={16} color={sc.textOnAccent} />
      ) : null}
      <Text style={[styles.filledLabel, { color: sc.textOnAccent }]}>{label}</Text>
    </HapticPressable>
  );
}

function QuietRsvpButton({
  label,
  a11y,
  disabled,
  selected = false,
  onPress,
  color,
  testID,
}: {
  label: string;
  a11y: string;
  disabled: boolean;
  selected?: boolean;
  onPress: () => void;
  color: string;
  testID: string;
}): React.ReactElement {
  return (
    <HapticPressable
      intent="light"
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ selected, disabled }}
      testID={testID}
      containerStyle={useWindowDimensions().fontScale >= 1.6 ? undefined : styles.half}
      style={[styles.outlined, { borderColor: color }]}
    >
      {selected ? <Ionicons name="checkmark" size={14} color={color} /> : null}
      <Text style={[styles.outlinedLabel, { color }]}>{label}</Text>
    </HapticPressable>
  );
}

const semibold = { fontFamily: typography.micro.fontFamily, fontWeight: typography.micro.fontWeight };
const button = { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, borderRadius: radius.button, paddingVertical: spacing.sm } as const;
const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xl },
  over: { position: 'absolute', left: 0, right: 0, top: -1000, height: 1000 },
  mast: { paddingTop: spacing.xs },
  badge: { alignSelf: 'flex-start', marginBottom: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.pill },
  badgeLabel: { ...semibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.4, textTransform: 'uppercase' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  meta: { ...typography.bodySmall, flex: 1 },
  wait: { marginHorizontal: layout.gutter, marginTop: spacing.lg },
  card: { marginHorizontal: layout.gutter, marginTop: spacing.lg, borderWidth: 1, borderRadius: radius.card, padding: spacing.lg, gap: spacing.md },
  tile: { width: 44, height: 44, borderRadius: radius.input, alignItems: 'center', justifyContent: 'center' },
  gone: { alignItems: 'center', padding: layout.gutter },
  goneTitle: { ...typography.h2, textAlign: 'center' },
  goneBody: { ...typography.bodySmall, color: colors.graphite, textAlign: 'center' },
  failure: { borderLeftWidth: 3, borderLeftColor: gold[500], paddingLeft: spacing.md },
  filled: { ...button, minHeight: layout.buttonHeight, paddingHorizontal: spacing.lg },
  filledLabel: { ...typography.bodyMd, lineHeight: 22, textAlign: 'center' },
  // Two of them in a row are of one width and one height: the words of either may take a second line.
  outlined: { ...button, minHeight: 48, flexGrow: 1, paddingHorizontal: spacing.sm, borderWidth: 1 },
  outlinedLabel: { ...typography.bodySmall, ...semibold, flexShrink: 1, textAlign: 'center' },
  half: { flex: 1 },
  wide: { alignSelf: 'stretch' },
  strong: { ...typography.body, ...semibold },
  rsvpConfirmRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rsvpQuietRow: { flexDirection: 'row', gap: spacing.md },
  rsvpStack: { gap: spacing.md },
});
