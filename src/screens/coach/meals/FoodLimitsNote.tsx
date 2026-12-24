/**
 * FOOD-LIMITS-M (owner #203-D113, option 1): the clients' food limits at the top of the pages where a coach gives, writes
 * and fills a meal plan. Every word is in utils/coach/foodLimits.ts. It says, it never blocks.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useIsFetching, useQueries, useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../../../theme/ThemeProvider';
import { colors, gold, typography } from '../../../theme/tokens';
import { TextLink } from '../../../ui/buttons/PrimaryButton';
import { useAssignableClients } from '../../../hooks/usePrograms';
import { useMealPlanRuns } from '../../../hooks/useMealTemplates';
import { useRefreshOnOpen } from '../../../hooks/useRefreshOnOpen';
import { consultationQueryKey, loadClientConsultation } from '../../../api/coachConsultationApi';
import {
  CHECK_THE_MEALS, MAYBE_OLD, MOST_BY_NAME, NONE_READ, UNREAD, limitsAtRow, ownWords, sayLimits, saysSomethingElse, type FoodLimits, type Said,
} from '../../../utils/coach/foodLimits';
import { clientsOn, mealStyles as ms } from './mealUi';

/** The coach's clients, asked for again each time the page opens and comes back into view. */
export function useLimitsRoster(enabled = true) {
  const roster = useAssignableClients({ enabled, staleTime: 0 });
  useRefreshOnOpen(() => { if (enabled) void roster.refetch({ cancelRefetch: false }); });
  return roster;
}
type Roster = ReturnType<typeof useLimitsRoster>;

/** What may be said of one client now: until this page's own read is back, an older "none" is no answer. */
export function limitsNow(roster: Roster, client: { limits?: FoodLimits }): FoodLimits | undefined {
  const limits = client.limits ?? UNREAD;
  return roster.isFetchedAfterMount || limits.kind === 'named' || limits.kind === 'not_said' ? limits : undefined;
}

/** The words under a client's name in a list. */
export function LimitsAtRow({ limits }: { limits?: FoodLimits }) {
  const { semanticColors: sc } = useTheme();
  const words = limits && limitsAtRow(limits);
  return words ? <Text style={[typography.bodySmall, styles.heavy, { color: sc.textPrimary }]}>{words}</Text> : null;
}

/**
 * What the page says of the clients in `ids`. Someone who is not on the roster any more is left out. With nobody in it, it
 * speaks only when the roster on the page is an older one.
 */
export function FoodLimitsNote({ roster, ids, short = false }: { roster: Roster; ids: string[]; short?: boolean }) {
  const mine = (roster.data ?? []).filter((c) => ids.includes(c.id));
  const eaters = mine
    .flatMap((c) => { const limits = limitsNow(roster, c); return limits ? [{ ...c, limits }] : []; });
  const talking = eaters.filter((e) => e.limits.kind !== 'none');
  const asked = talking.length <= MOST_BY_NAME ? talking.filter((e) => saysSomethingElse(e.limits)) : [];
  // The text is the client's own: never logged, and not kept on the phone (as the Consultation page reads it).
  const answers = useQueries({ queries: asked.map(({ id }) => ({
    queryKey: consultationQueryKey(id), queryFn: () => loadClientConsultation(id), meta: { persist: false }, retry: false, staleTime: 30_000,
  })) });
  const other = new Map(asked.map(({ id }, i) => { const read = answers[i]?.data; return [id, read?.kind === 'ok' ? ownWords(read.view) : undefined]; }));

  const old = !!roster.data && roster.isError;
  const lost = ids.length > 0 && (old || (!roster.data && roster.isFetchedAfterMount));
  const said = eaters.length ? sayLimits(eaters.map((e) => ({ ...e, other: other.get(e.id) })), (roster.data ?? []).map((c) => c.name), short, mine.length)
    : lost ? NONE_READ : old ? { lead: 'Food limits.', text: MAYBE_OLD } : undefined;
  if (!said || (short && said.quiet && !old)) return null;
  return <SaidNote said={said} old={old && said.text !== MAYBE_OLD} short={short}
    again={said.unread || old ? () => void roster.refetch({ cancelRefetch: false }) : undefined} reading={roster.isFetching} />;
}

/** The food limits of everyone who follows a plan. Nobody follows it: nothing is said and the roster is not read. */
export function PlanFoodLimits({ planId, short }: { planId: string; short?: boolean }) {
  const { runs, error } = useMealPlanRuns();
  const ids = runs ? [...clientsOn(runs, planId)] : [];
  const roster = useLimitsRoster(ids.length > 0);
  const qc = useQueryClient();
  const reading = useIsFetching({ queryKey: ['daily-meal-plans'] }) > 0;
  if (runs) return <FoodLimitsNote roster={roster} ids={ids} short={short} />;
  return error ? <SaidNote said={NONE_READ} short={short} reading={reading}
    again={() => void qc.refetchQueries({ queryKey: ['daily-meal-plans'], type: 'active' })} /> : null;
}

function SaidNote({ said, old, short, again, reading }: { said: Said; old?: boolean; short?: boolean; again?: () => void; reading: boolean }) {
  const { semanticColors: sc } = useTheme();
  if (said.quiet && !old) {
    return <Text testID="food-limits" accessibilityLiveRegion="polite" style={[typography.body, { color: sc.textMuted }]}>{said.text}</Text>;
  }
  const ink = [typography.bodySmall, { color: colors.ink }];
  return (
    // ph-no-capture: a touch here never carries a client's own words into the app's statistics.
    <View ph-no-capture testID="food-limits" accessibilityLiveRegion="polite"
      style={short ? styles.line : [ms.notice, { backgroundColor: colors.limitsBg, borderColor: gold[200] }]}>
      <Ionicons name="alert-circle-outline" size={20} color={colors.warningInk} />
      <View style={[ms.fill, styles.words]}>
        <Text style={ink}>
          {said.lead ? <Text style={styles.heavy}>{said.lead}</Text> : null}
          {said.lead && said.text ? ' ' : null}
          {said.text}
        </Text>
        {said.names && !short ? <Text style={ink}>{CHECK_THE_MEALS}</Text> : null}
        {old ? <Text style={ink}>{MAYBE_OLD}</Text> : null}
        {again ? <TextLink label="Try again" size="small" tone="accent" underline={false} align="start" loading={reading} onPress={again}
          labelStyle={styles.heavy} style={short ? styles.again : [styles.again, styles.last]} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  heavy: { fontFamily: 'Inter_600SemiBold' },
  words: { gap: 4 },
  line: { flexDirection: 'row', gap: 12 },
  again: { paddingHorizontal: 0 },
  last: { marginBottom: -11 }, // the touch area is 44 high and reaches into the note's own edge
});
