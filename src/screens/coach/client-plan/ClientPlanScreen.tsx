/**
 * PLAN-DAY-PAGE-M: the coach looks at one client's own days, week by week. It shows; changing and sending come with
 * PLAN-DAY-SEND-M, the way in with PLAN-DAY-DOORS-M. Everything is kept by client and by week, never on the phone's store.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, type ScrollView } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getPlanWeek } from '../../../api/clientPlanApi';
import LoadFailedNotice from '../../../components/coach/LoadFailedNotice';
import { ForestStatusBar } from '../../../components/StatusBarBand';
import { useRefreshOnOpen } from '../../../hooks/useRefreshOnOpen';
import { useTheme } from '../../../theme/ThemeProvider';
import { errorStatus } from '../../../types/common';
import { Screen } from '../../../ui/layout/Screen';
import { StyleCLoadingLines, usePullToRefresh } from '../../../ui/layout/StyleCPage';
import { firstNameOrNull, nameOrNull } from '../../../utils/userName';
import { PlanDayBody } from './PlanDayBody';
import { openDraft } from './planDraft';
import { PlanTop } from './PlanTop';
import type { PlanWeek } from './planTypes';
import { isDay, lastWeekOf, mondayOf, placeAfterArrow, placeFor, plusDays, workoutsOn, type Place } from './planWeek';

export type ClientPlanParamList = { ClientPlan: { clientId: string; clientName: string; day?: string; workoutId?: string } };
type Params = ClientPlanParamList['ClientPlan'];

const ROOT = 'coach-client-plan';
/** Stands for the client's current week until the server has said which one that is. */
const NOW = 'now';
const NOT_ON_THE_PHONE = { meta: { persist: false } };
/** The client is not the coach's any more, or was never. */
const isRefused = (error: unknown) => [403, 404].includes(errorStatus(error) ?? 0);

export default function ClientPlanScreen() {
  const { params } = useRoute<RouteProp<ClientPlanParamList, 'ClientPlan'>>();
  // Another client, day or workout is another page: nothing of the one before is drawn, not for a moment.
  return <ClientPlan key={[params.clientId, params.day, params.workoutId].join('|')} {...params} />;
}

function ClientPlan({ clientId, clientName, day, workoutId }: Params) {
  const navigation = useNavigation();
  const sc = useTheme().semanticColors;
  const cache = useQueryClient();
  const area = useRef<ScrollView>(null);
  /** The open week and, once a read has settled or the coach has tapped, its open day. */
  const [at, setAt] = useState<{ week: string } & Partial<Place>>({ week: isDay(day) ? mondayOf(day) : NOW });
  const [arrived, setArrived] = useState(false); // by an arrow: what the page was opened for no longer counts
  /** The client's current week, when it was read a moment ago. */
  const seen = () => cache.getQueryCache().findAll({ queryKey: [ROOT, clientId] }).map((q) => q.state as { data?: PlanWeek; dataUpdatedAt: number; error: unknown })
    .find(({ data, error }) => data && !isRefused(error) && mondayOf(data.today) === data.week_start);

  const read = useQuery({
    queryKey: [ROOT, clientId, at.week],
    queryFn: ({ signal }) => getPlanWeek(clientId, at.week === NOW ? undefined : at.week, signal),
    staleTime: 5_000, // a week that was seen shows at once and is read again behind it
    retry: (count, error) => count < 2 && !((errorStatus(error) ?? 500) < 500),
    ...(at.week === NOW && { gcTime: 0, initialData: () => seen()?.data, initialDataUpdatedAt: () => seen()?.dataUpdatedAt }),
    ...NOT_ON_THE_PHONE,
  });
  const { refetch, isFetching } = read;
  // Then nothing that was read of the client stays in sight, in no week.
  const refused = read.isError && isRefused(read.error);
  useEffect(() => { if (refused) cache.removeQueries({ queryKey: [ROOT, clientId], type: 'inactive' }); }, [refused, cache, clientId]);
  const data = refused ? undefined : read.data;
  const failed = !data && read.isError;

  const place = useMemo<Place | null>(() => {
    if (at.day) return { week: at.week, day: at.day, id: at.id ?? null };
    if (!data) return null;
    return arrived ? placeAfterArrow(data) : placeFor(data, { day, workoutId });
  }, [at, arrived, data, day, workoutId]);
  // The first answer decides the open day; from then on it stays, through every later read and through a night.
  useEffect(() => {
    if (at.day || !place || !data || isFetching) return;
    if (at.week === NOW) {
      cache.setQueryDefaults([ROOT], NOT_ON_THE_PHONE);
      cache.setQueryData([ROOT, clientId, data.week_start], data); // counts as read just now, so it is not read twice
    }
    setAt(place);
  }, [at, place, data, isFetching, cache, clientId]);

  const week = at.week === NOW ? data?.week_start ?? null : at.week;
  /** Every answer names the last planned day, so the arrow keeps its end while the next week loads. */
  const last = useRef<string | null>(null);
  if (data) last.current = lastWeekOf(data);
  const toTop = () => area.current?.scrollTo({ y: 0, animated: false });
  const turn = (days: 7 | -7) => {
    setArrived(true);
    // From the week of this very moment: quick taps count one by one, and stop at the end.
    setAt((now) => {
      const to = plusDays(now.week === NOW ? week ?? now.week : now.week, days);
      return days > 0 && last.current && to > last.current ? now : { week: to };
    });
    toTop();
  };
  const go = (to: { week: string } & Partial<Place>) => { setAt(to); toTop(); };
  const again = useCallback(() => refetch({ cancelRefetch: false }), [refetch]);
  useRefreshOnOpen(() => { void again(); });
  const { pulling, onRefresh } = usePullToRefresh(again);

  const first = firstNameOrNull(clientName);
  const on = data && place ? workoutsOn(data, place.day) : [];
  const open = on.find((w) => w.id === place?.id) ?? (on.length === 1 ? on[0] : null);
  const draft = useMemo(() => (open ? openDraft(open) : null), [open]);
  return (
    <Screen
      edges={[]} testID="plan-day" scrollRef={area}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={sc.accentText} colors={[sc.accentText]} />}
      header={(
        <PlanTop
          name={nameOrNull(clientName) ?? 'Your client'} first={first} week={week} data={data} place={place} failed={failed} last={last.current}
          onBack={() => navigation.goBack()} onDay={(d) => go({ week: mondayOf(d), day: d })} onWeek={turn}
        />
      )}
    >
      <ForestStatusBar />
      {data && place ? <PlanDayBody week={data} day={place.day} draft={draft} first={first} onOpen={(id) => go({ ...place, id })} /> : null}
      {failed ? <LoadFailedNotice message="The plan did not load." onRetry={() => { void again(); }} testID="plan-failed" /> : null}
      {!data && !failed ? <StyleCLoadingLines label="Loading" /> : null}
    </Screen>
  );
}
