/**
 * FAST-FOOD-M, style B (owner #DYN-E125, #DYN-E128): what one client ate, one day a page, with the fasts of the client's own timer
 * among the meals. Opened by Logs in the client's file, and over it, so Back leads to the file and its tabs. The days
 * and the times are read in the zone the server names (clientFood.ts).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, Text, View, type ScrollView } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import type { ClientFast } from '../../../api/coachFoodReviewApi';
import { featureFlags } from '../../../config/featureFlags';
import { useRefreshOnOpen } from '../../../hooks/useRefreshOnOpen';
import { FROM_FILE } from '../../../navigation/backToHome';
import { openInboxChat } from '../../../navigation/coachInbox';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, typography } from '../../../theme/tokens';
import { PrimaryButton, Screen, ScreenTopBar } from '../../../ui';
import { usePullToRefresh } from '../../../ui/layout/StyleCPage';
import { fastWords, placeFasts } from '../../../utils/coach/fastBesideMeals';
import { groupRecordedMeals } from '../../../utils/coach/foodReview';
import { bucketDateLocal, formatDate, getTodayString } from '../../../utils/date';
import { plusDays, weekdayName } from '../../client/habits/ring/ringModel';
import { firstOf } from '../client-detail/StyleCFile';
import { daySum, mealsOfDay, SOFT, weeksBack, windowFor, WEEKS } from './clientFood';
import { FastCard } from './FastCard';
import { MealSheet } from './MealSheet';
import { MealStop } from './MealStop';
import { useClientFood } from './useClientFood';
import { WeekStrip } from './WeekStrip';

/** `today`: the client's own day as the file knows it, for a server that names no zone. */
export type ClientFoodParamList = { ClientFood: { clientId: string; clientName: string; today?: string } };
type Params = ClientFoodParamList['ClientFood'];

const CAP = 1.3;
const EDGE = 20;

export default function ClientFoodScreen() {
  const { params } = useRoute<RouteProp<ClientFoodParamList, 'ClientFood'>>();
  return <ClientFood key={params.clientId} {...params} />;
}

function ClientFood({ clientId, clientName, today: known }: Params) {
  const navigation = useNavigation();
  const sc = useTheme().semanticColors;
  const area = useRef<ScrollView>(null);
  /** The day the coach chose; until then the client's today, also when a midnight passes. */
  const [chosen, setChosen] = useState<string | null>(null);
  const [opened, setOpened] = useState<string | null>(null); // the meal whose foods are shown
  const [zone, setZone] = useState<string | null>(null); // as the last answer named it
  const today = zone ? bucketDateLocal(new Date(), zone) : known ?? getTodayString();
  const day = chosen ?? today;
  const week = weeksBack(day, today);
  const furthest = useRef(0); // the days that were read stay read on the way back to today
  furthest.current = Math.max(furthest.current, week);
  const { data, error, goal, goalFailed, readPhotosAgain, refresh } = useClientFood(clientId, windowFor(furthest.current));
  useEffect(() => { if (data) setZone(data.zone); }, [data]);

  const byDay = useMemo(() => new Map(groupRecordedMeals(data?.meals ?? [])), [data]);
  const logged = useMemo(() => new Set(byDay.keys()), [byDay]);
  // A day before those that were read is not an empty one: it waits for its own answer.
  const here = !!data && windowFor(week) <= data.days;
  const meals = useMemo(() => mealsOfDay(byDay.get(day) ?? [], day, zone), [byDay, day, zone]);
  const fasts = placeFasts((data?.fasts ?? []).filter((f) => (f.end_time ? f.day : today) === day && fastWords(f, Date.now())), meals);
  const meal = meals.find((m) => m.type === opened);
  const before = plusDays(day, -1);

  useRefreshOnOpen(() => { void refresh(); });
  const { pulling, onRefresh } = usePullToRefresh(refresh);
  const go = (to: string) => { setChosen(to); area.current?.scrollTo({ y: 0, animated: false }); };
  // PAIR-MENDS-M: Back from the chat in Messages shows this day again. Without the six tabs the chat lies over this page.
  const chat = () => { setOpened(null); openInboxChat(navigation, clientId, clientName, undefined, featureFlags.coachTabsV2 ? FROM_FILE : undefined); };
  const soft = { color: sc.textMuted };
  const cards = (list: ClientFast[]) => list.map((fast) => <View key={fast.id} style={s.card}><FastCard fast={fast} zone={zone} /></View>);

  return (
    <Screen
      edges={['top']} keyboardAware={false} testID="client-food" scrollRef={area} contentStyle={s.page}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={sc.accent} colors={[sc.accent]} />}
      header={(
        <>
          <ScreenTopBar
            onBack={() => navigation.goBack()}
            title={<Text maxFontSizeMultiplier={CAP} style={[s.client, { color: sc.textPrimary }]}>{clientName}</Text>}
            trailing={(
              <Pressable onPress={chat} accessibilityRole="button" accessibilityLabel={`Message ${firstOf(clientName)}`} style={s.chat}>
                <Ionicons name="chatbox-outline" size={22} color={sc.textPrimary} />
              </Pressable>
            )}
          />
          <WeekStrip day={day} today={today} logged={logged} onDay={go} />
        </>
      )}
      footer={weeksBack(before, today) < WEEKS ? (
        <View style={[s.foot, { borderTopColor: sc.border }]}>
          <PrimaryButton wrap testID="food-day-before" icon="chevron-back" label={formatDate(before)} onPress={() => go(before)} />
        </View>
      ) : undefined}
    >
      <View accessible accessibilityRole="header" accessibilityLabel={formatDate(day)}>
        <Text maxFontSizeMultiplier={CAP} style={[s.weekday, { color: sc.textPrimary }]}>{weekdayName(day)}</Text>
      </View>
      <Text maxFontSizeMultiplier={CAP} style={[s.sum, SOFT, { color: sc.textPrimary }]}>{meals.length ? daySum(byDay.get(day) ?? [], goal) : formatDate(day, 'long')}</Text>
      {meals.length && goalFailed ? <Text maxFontSizeMultiplier={CAP} style={[s.small, soft]}>Target unavailable. Pull down to try again.</Text> : null}

      {error ? (
        <View style={s.notice}>
          <Text accessibilityRole="alert" maxFontSizeMultiplier={CAP} style={[s.words, { color: sc.textPrimary }]}>{error}</Text>
          <Pressable onPress={() => { void refresh(); }} accessibilityRole="button" style={s.retry}>
            <Text maxFontSizeMultiplier={CAP} style={[typography.bodyMd, { color: sc.accentText }]}>Retry</Text>
          </Pressable>
        </View>
      ) : !here ? (
        <View style={s.notice}>
          <ActivityIndicator color={sc.accent} />
          <Text maxFontSizeMultiplier={CAP} style={[s.words, soft]}>Loading meals…</Text>
        </View>
      ) : null}

      {here ? (
        <View style={s.day}>
          {cards(fasts.now)}
          {meals.map((m, i) => (
            <React.Fragment key={m.type}>
              {cards(fasts.over.get(m.type) ?? [])}
              <MealStop
                meal={m} timed={meals.some((x) => x.time)} last={i === meals.length - 1 || !!fasts.over.get(meals[i + 1].type)}
                onOpen={() => setOpened(m.type)} onPhotoError={readPhotosAgain}
              />
            </React.Fragment>
          ))}
          {cards(fasts.after)}
          {meals.length || fasts.now.length || fasts.after.length ? null : <Text maxFontSizeMultiplier={CAP} style={[s.words, soft]}>No food logged</Text>}
        </View>
      ) : null}
      {meal ? <MealSheet meal={meal} first={firstOf(clientName)} onClose={() => setOpened(null)} onMessage={chat} /> : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: EDGE, paddingTop: 10 },
  foot: { marginHorizontal: -layout.gutter, marginTop: -layout.footerTopGap, paddingHorizontal: EDGE, paddingTop: layout.footerTopGap, borderTopWidth: 1 },
  client: { ...typography.bodyMd, fontSize: 15, lineHeight: 21, letterSpacing: 0, textAlign: 'center' },
  chat: { width: layout.touchMin, height: layout.touchMin, alignItems: 'flex-end', justifyContent: 'center', paddingRight: 6, marginRight: -8 }, // as far in as Back
  weekday: { fontFamily: 'CormorantGaramond_500Medium', fontSize: 40, lineHeight: 50 },
  sum: { ...typography.body, fontSize: 15, lineHeight: 21, letterSpacing: 0, fontVariant: ['tabular-nums'] },
  small: { ...typography.bodySmall, marginTop: 4 },
  notice: { alignItems: 'center', gap: 8, paddingVertical: 24 },
  words: { ...typography.body, textAlign: 'center' },
  retry: { minHeight: layout.touchMin, minWidth: layout.touchMin, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  day: { marginTop: 16 },
  card: { marginBottom: 22 },
});
