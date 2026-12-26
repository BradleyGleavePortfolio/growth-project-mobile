/**
 * MEALBUILD 2/2: Assign to a client (MOCK-K5 Style C, conflict state) on POST
 * coach/daily-meal-plans/:id/assignments. The server takes any overlap and
 * the client sees every plan that covers a day, so conflicts are read here.
 * SEVERAL-GIVE-M: with `clientIds` (picked on the client list) it gives the plan to all of them in one press.
 */
import React, { useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions, ScrollView } from 'react-native';
import { StackActions } from '@react-navigation/native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { useTheme } from '../../../theme/ThemeProvider';
import { radius, typography } from '../../../theme/tokens';
import { Screen } from '../../../ui/layout/Screen';
import { useListInPlace, useSearchOnTop } from '../../../ui/layout/keepInView';
import { PrimaryButton, TextLink } from '../../../ui/buttons/PrimaryButton';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { useAssignDailyMealPlan, useDailyMealPlan, useMealPlanRuns } from '../../../hooks/useMealTemplates';
import { useCurrentMacrosForClient } from '../../../hooks/useMacros';
import { mealTemplatesApi } from '../../../api/mealTemplatesApi';
import { toIsoDate } from '../../../api/programsApi';
import { featureFlags } from '../../../config/featureFlags';
import { joinNames } from '../../../utils/log/foodDay';
import { limitsSpoken } from '../../../utils/coach/foodLimits';
import { hasIt, shortDay, startGiving, whyRefused } from '../several/giving';
import { PeopleCard, PersonRow } from '../several/PeopleRows';
import { LEFT, clientsWord, usePickedNames } from '../several/several';
import type { ProgramsScreenProps } from '../programs/types';
import { Chips, FirstCard, LoadFailed, Loading, Masthead, Notice, count, covering, dayTotals, httpStatus, mealStyles as ms, num, saveFailed, sortedSlots } from './mealUi';
import { FoodLimitsNote, LimitsAtRow, limitsNow, useLimitsRoster } from './FoodLimitsNote';

/** ISO dates at noon, so a clock change never moves a day. */
const noon = (iso: string) => new Date(`${iso}T12:00:00`);
const addDays = (iso: string, n: number) => { const d = noon(iso); d.setDate(d.getDate() + n); return toIsoDate(d); };
const between = (a: string, b: string) => Math.round((noon(b).getTime() - noon(a).getTime()) / 864e5);
const fmt = (iso: string, o: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }) => noon(iso).toLocaleDateString('en-US', o);
/** Any length the coach picks (#MEAL-1): whole weeks say weeks, anything else days; 0 is no end date. */
const span = (d: number) => (!d ? 'No end date' : d % 7 ? count(d, 'day', 'days') : count(d / 7, 'week', 'weeks'));
const LENGTHS = [0, 7, 14, 28];
const ARCHIVED = 'This day plan was archived.';

export default function MealPlanAssignScreen({ route, navigation }: ProgramsScreenProps<'MealPlanAssign'>) {
  const { semanticColors: sc } = useTheme();
  const { planId, clientIds } = route.params;
  const { plans, runs: read, error: readError } = useMealPlanRuns();
  const p = useDailyMealPlan(planId).data ?? (clientIds ? plans.data?.find((x) => x.id === planId) : undefined);
  const qc = useQueryClient();
  const rereading = useIsFetching({ queryKey: ['daily-meal-plans'] }) > 0;
  const roster = useLimitsRoster();
  const assign = useAssignDailyMealPlan();
  const held = useListInPlace(2); // the page's parts: the green top, all that opens over the list, the search, the list
  const page = useRef<ScrollView>(null);
  const search = useSearchOnTop<TextInput>(page);
  const [clientId, setClientId] = useState<string>();
  const today = toIsoDate(new Date());
  const [starts, setStarts] = useState(today);
  const [days, setDays] = useState(0);
  const [picking, setPicking] = useState<'start' | 'end'>();
  const [q, setQ] = useState('');
  const target = useCurrentMacrosForClient(clientId).data;
  const ends = days ? addDays(starts, days - 1) : undefined;
  // A week of start chips and four lengths; a date or length picked beyond them shows on the Pick a date chip.
  const startChips = [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(today, n))
    .map((iso, n): [string, string] => [iso, n ? `${fmt(iso, { weekday: 'short' })} ${Number(iso.slice(8))}` : 'Today']);
  const lengthChips = LENGTHS.map((d): [number, string] => [d, span(d)]);
  const customStart = startChips.some(([iso]) => iso === starts) ? undefined : fmt(starts);
  const customLength = LENGTHS.includes(days) ? undefined : span(days);
  const toggle = (which: 'start' | 'end') => setPicking(picking === which ? undefined : which);
  // Android's dialog closes on any answer; iOS keeps its calendar open (changing month can move the date) until Done.
  const onPick = (e: DateTimePickerEvent, d?: Date) => {
    if (Platform.OS !== 'ios') setPicking(undefined);
    if (e.type !== 'set' || !d) return;
    if (picking === 'start') setStarts(toIsoDate(d));
    else setDays(Math.max(1, between(starts, toIsoDate(d)) + 1));
  };
  const runs = read ?? [];
  const client = roster.data?.find((c) => c.id === clientId);
  const first = client?.name.split(' ')[0] ?? '';
  const onTheseDays = (id?: string) => runs.filter((r) => r.client === id && r.from <= (ends ?? '9999-12-31') && (!r.to || r.to >= starts));
  const mine = onTheseDays(clientId);
  const same = mine.find((r) => r.plan.id === planId);
  const other = mine.find((r) => r.plan.id !== planId);
  const kcal = p ? dayTotals(sortedSlots(p)).calories_kcal : 0;
  const bold = { fontFamily: 'Inter_600SemiBold' };
  const shown = (roster.data ?? []).filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()));
  // Overlaps are read from every plan's assignments: until all of them are in, Assign waits (button and handler alike).
  const blocked = !client || !p || !read || !!same;

  // The picked: whose food limits are named or not known first, who has the plan on these days last and not asked for again.
  const pickedName = usePickedNames(clientIds ?? [], true);
  const fresh = !!roster.data && !roster.isError && roster.isFetchedAfterMount;
  const picked = (clientIds ?? []).map((id) => {
    const known = roster.data?.find((c) => c.id === id);
    const held = onTheseDays(id).filter((r) => r.plan.id === planId);
    const last = held.some((r) => !r.to) ? undefined : held.map((r) => r.to ?? '').sort().pop();
    const had = fresh && !known ? LEFT : held.length ? hasIt(last, ends) : undefined;
    const limits = known && limitsNow(roster, known);
    const now = covering(runs, id, today);
    const on = now.length ? `On ${joinNames([...new Set(now.map((r) => r.plan.name))])}${now.length === 1 && now[0].to ? ` until ${shortDay(now[0].to)}` : ''}` : 'No meal plan now';
    return { id, name: pickedName([id])[0] ?? known?.name ?? clientsWord(1), had, limits, line: had ?? (read ? on : undefined),
      place: had ? 3 : limits?.kind === 'named' ? 0 : !limits || limits.kind === 'none' ? 2 : 1 };
  }).sort((a, b) => a.place - b.place);
  const to = picked.filter((c) => !c.had);
  // It waits until the food limits and the plans of everyone are read; what they say never blocks.
  const waits = !p || !read || !fresh;
  // Where text is so large for the phone that the note goes under the foot, its short form stands over the button.
  const { fontScale, height } = useWindowDimensions();
  const tight = !!clientIds && fontScale / height > 0.0021;
  const given = useRef(false);
  const give = () => {
    if (waits || given.current) return;
    given.current = true;
    const run = startGiving({
      name: p.name, from: starts, to: ends, people: picked.map(({ id, name }) => ({ id, name })), had: Object.fromEntries(picked.flatMap((c) => (c.had ? [[c.id, c.had]] : []))),
      send: (client_ids) => mealTemplatesApi.assignPlanToSeveral(planId, { client_ids, starts_on: starts, ...(ends ? { ends_on: ends } : {}) }).then((r) => r.data),
      refusal: (err) => (httpStatus(err) === 404 ? ARCHIVED : whyRefused(err, 'give the meal plan')),
      after: () => {
        void qc.invalidateQueries({ queryKey: ['daily-meal-plans', planId, 'assignments'] });
        void qc.invalidateQueries({ queryKey: ['meal-plan', 'today'] });
      },
    });
    navigation.dispatch(StackActions.replace('SeveralGiven', { run }));
  };

  const submit = async () => {
    if (blocked || !client || !p) return;
    void HapticService.mediumImpact();
    // UI-3c (owner 10-19): the client's other plans on these days show with this one on their Food tab, so say so.
    const others = [...new Map(mine.map((r) => [r.plan.id, r.plan.name])).values()];
    const both = featureFlags.foodPlanChecklist && others.length > 0
      ? ` ${first} now has ${joinNames([p.name, ...others])}. ${others.length > 1 ? 'All' : 'Both'} show on ${first}’s Food tab.` : '';
    try {
      await assign.mutateAsync({ planId, input: { client_id: client.id, starts_on: starts, ...(ends ? { ends_on: ends } : {}) } });
      void HapticService.success();
      navigation.popTo('DayPlanBuilder', { planId, assigned: `Assigned to ${first} from ${fmt(starts)}.${both}` });
    } catch {
      void HapticService.error();
    }
  };
  const message = String((assign.error as { response?: { data?: { message?: unknown } } } | null)?.response?.data?.message ?? '');
  const failed = assign.error && (httpStatus(assign.error) !== 404 ? saveFailed(assign.error)
    : /client/i.test(message) ? `${first} is no longer your client.` : ARCHIVED);

  return (
    // As on the page that assigns a program: the button stays at the foot, under the keyboard, so that what the search finds
    // is seen. One client is picked here: a pick puts the keyboard away, and the button is there.
    <Screen edges={['bottom']} contentStyle={styles.content} inPlace={held.page} keyboardAware={false} scrollClearsKeyboard scrollRef={page} scrollArea={search.list} footer={clientIds ? <>
      {tight && to.length ? <ScrollView style={{ flexGrow: 0, maxHeight: height * 0.3 }}><FoodLimitsNote roster={roster} ids={clientIds} short /></ScrollView> : null}
      {to.length ? <PrimaryButton label={`Give to ${clientsWord(to.length)}`} wrap disabled={waits} onPress={give} testID="give-submit" />
        : picked.some((c) => c.had === LEFT) ? null : <Text style={[typography.body, { color: sc.textPrimary }]} testID="give-none">Everyone has it already.</Text>}
    </> : <>
      {failed ? <Text accessibilityRole="alert" style={[typography.body, { color: sc.textPrimary }]}>{failed}</Text> : null}
      <PrimaryButton label={client ? `Assign to ${first}` : 'Assign to a client'} haptic={false} disabled={blocked}
        accessibilityHint={client ? undefined : 'Pick a client first'}
        loading={assign.isPending} onPress={() => void submit()} testID="assign-submit" /></>}>
      <Masthead title={clientIds ? 'Give a meal plan' : 'Assign to a client'} sub={p ? `${p.name} · ${num(kcal)} kcal a day` : undefined} onBack={() => navigation.goBack()}>
        <Chips label="Starts" items={startChips} value={starts} onChange={setStarts} scroll
          pick={{ label: 'Pick a start date', open: picking === 'start', chosen: customStart, onPress: () => toggle('start') }} />
        {/* For the picked one row, as drawn, and no line under it: their food limits come into sight on a small phone with larger text. */}
        <Chips label="Ends" items={lengthChips} value={days} onChange={setDays} scroll={!!clientIds}
          pick={{ label: 'Pick an end date', open: picking === 'end', chosen: customLength, onPress: () => toggle('end') }} />
        {clientIds ? null : <Text style={[typography.body, styles.range, { color: sc.textOnAccent }]}>
          {days === 1 ? `On ${fmt(starts)} only` : `From ${fmt(starts)}${ends ? ` to ${fmt(ends)}` : ', no end date'}`}
        </Text>}
      </Masthead>
      <View style={styles.over} testID="over-the-list" {...held.over}>
        <View />
        <FoodLimitsNote roster={roster} ids={clientIds ?? (client ? [client.id] : [])} />
        {picking ? (
          <View style={Platform.OS === 'ios' ? [ms.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }] : undefined}>
            <DateTimePicker mode="date" display={Platform.OS === 'ios' ? 'inline' : 'default'} accentColor={sc.accent} onChange={onPick} testID="assign-date"
              value={noon(picking === 'start' ? starts : ends ?? starts)} minimumDate={noon(picking === 'start' ? today : starts)} />
            {Platform.OS === 'ios' ? <TextLink label="Done" tone="accent" underline={false} align="end" onPress={() => setPicking(undefined)} /> : null}
          </View>
        ) : null}
        {readError ? (
          <LoadFailed title="Your meal plans didn’t load." error={readError} retrying={rereading}
            onRetry={() => void qc.refetchQueries({ queryKey: ['daily-meal-plans'], type: 'active' })} />
        ) : null}
        {same ? (
          <Notice icon="alert-circle-outline"><Text style={bold}>{`${first} is already on ${same.plan.name} from ${fmt(same.from)}.`}</Text></Notice>
        ) : other ? (
          <Notice icon="information-circle-outline">{`${first} is on ${other.plan.name} from ${fmt(other.from)}. On days both plans cover, ${first} sees both.`}</Notice>
        ) : null}
        {client && target ? <Text style={[typography.body, { color: sc.textMuted }]}>{`Plan ${num(kcal)} · target ${num(target.calories_kcal)} kcal`}</Text> : null}
      </View>
      {!roster.data ? (
        roster.isLoading ? <Loading label="Loading your clients" /> : (
          <LoadFailed title="Your clients didn’t load." error={roster.error} onRetry={() => void roster.refetch()} retrying={roster.isFetching} />
        )
      ) : clientIds ? (
        <PeopleCard>
          {picked.map((c, i) => (
            <PersonRow key={c.id} id={c.id} name={c.name} first={i === 0} heavy={<LimitsAtRow limits={c.limits} />} line={c.line}
              spoken={[c.name, c.limits && limitsSpoken(c.limits), c.line].filter(Boolean).join(', ')} />
          ))}
        </PeopleCard>
      ) : !roster.data.length ? (
        <FirstCard title="No clients yet." body="When a client joins you, you can assign this plan here." />
      ) : (
        <>
          <TextInput ref={search.row} {...search.box} value={q} onChangeText={setQ} placeholder="Search your clients" placeholderTextColor={sc.textMuted} accessibilityLabel="Search"
            style={[styles.search, { color: sc.textPrimary, borderColor: sc.border, backgroundColor: sc.bgSurface }]} />
          <View ph-no-capture accessibilityRole="radiogroup" accessibilityLabel="Your clients" {...held.list} style={[ms.card, styles.list, { backgroundColor: sc.bgSurface, borderColor: sc.border }]}>
            {shown.map((c, i) => {
              const on = c.id === clientId;
              const now = [...new Set(covering(runs, c.id, today).map((r) => r.plan.name))].join(' and ');
              const limits = limitsNow(roster, c);
              return (
                // While an assignment is on its way the pick stands: what failed is said of the client picked now.
                <Pressable key={c.id} accessibilityRole="radio" accessibilityState={{ checked: on }} disabled={assign.isPending} testID={`client-${c.id}`}
                  accessibilityLabel={[c.name, limits && limitsSpoken(limits), now && `on ${now}`].filter(Boolean).join(', ')}
                  // The search lets go now: told so later, the page would go up to it once more as the note opens, and take the row along.
                  onPress={() => { search.box.onBlur(); Keyboard.dismiss(); if (!on) { void HapticService.selection(); setClientId(c.id); if (assign.error) assign.reset(); } }}
                  style={({ pressed }) => [styles.row, i > 0 && { borderTopColor: sc.border, borderTopWidth: StyleSheet.hairlineWidth }, pressed && ms.pressed]}>
                  <View style={[styles.radio, { borderColor: on ? sc.accent : sc.textMuted }]}>{on ? <View style={[styles.dot, { backgroundColor: sc.accent }]} /> : null}</View>
                  <View style={ms.fill}>
                    <Text style={[typography.h2, { color: sc.textPrimary }]}>{c.name}</Text>
                    <LimitsAtRow limits={limits} />
                  </View>
                  {now ? <Text style={[typography.bodySmall, styles.on, { color: sc.textMuted }]}>{`On ${now}`}</Text> : null}
                </Pressable>
              );
            })}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingBottom: 24 },
  over: { gap: 14, marginTop: -14 }, // its first part has no height, so that with nothing open it takes no room
  range: { marginTop: 6 },
  search: { ...typography.body, lineHeight: undefined, minHeight: 48, // an iPhone draws a box's text at the foot of a line height
    paddingHorizontal: 14, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.input },
  list: { padding: 0, gap: 0, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingHorizontal: 16, paddingVertical: 10 },
  radio: { width: 26, height: 26, borderRadius: radius.chip, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 14, height: 14, borderRadius: radius.chip },
  on: { maxWidth: '45%', textAlign: 'right' },
});
