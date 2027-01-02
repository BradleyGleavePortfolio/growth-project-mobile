/**
 * TIME-PICKERS-M: a coach taps one open time (owner's sheet 42). The days of the coach's calendar in one row, the times of
 * the open day under them, and "Pick any other time" with the phone's own calendar and wheels.
 *
 * It draws on the page's white card. The page owns the choice: `value` comes from it, `onChange` tells it the start, nothing
 * else is sent or kept. Every 30 seconds the list is read again: the open day and a chosen or refused time keep their place.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type HostInstance, type LayoutRectangle } from 'react-native';
import { groupSlotsByDay, nowToMinuteIso } from '../../../calendar/calendarTime';
import { useOpenSlots } from '../../../hooks/useCalendar';
import { useToday } from '../../../hooks/useToday';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, spacing, typography } from '../../../theme/tokens';
import { TextLink } from '../../../ui/buttons/PrimaryButton';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { bringInSight, PhonePicker, SECOND_TAP_MS } from '../../../ui/pickers/PhonePicker';
import { loadFailureMessage, QuietError, QuietLoading } from '../../../ui/states/QuietStates';
import {
  clientWords, clockWords, columnsFor, dayAloud, dayKey, dayWords, FIRST_TIMES, holdOn, joined, lastDay, longWords, noneWords, sameMoment, startFrom, startOfDay, tooNear, wheelsAt, type Held,
} from './timeChoice';

export interface TimeChoiceProps {
  coachId: string;
  kind: { id: string; duration_minutes: number }; // an archived kind goes in with an empty id: the server then goes by the length
  value: string | null;
  onChange: (start: string) => void;
  from?: Date; // the first day it shows; now when absent
  leaveOut?: string; // a start that is never offered
  taken?: string; // a start that was just refused
  clientZone?: string | null;
  clientName?: string;
  onWheels?: (open: boolean) => void; // the phone's own calendar or wheels came, or went: a moment on them is not chosen yet
}

const NOTHING: Held = { asked: '', day: '', value: null, listed: [] };
const TOO_NEAR = 'Pick a time at least 5 minutes from now.';

interface ChipProps { word: string; aloud?: string; role?: 'radio' | 'tab'; on: boolean; gone?: boolean; onPress: () => void; style?: object; testID: string; ref?: React.Ref<View> }
function Chip({ word, aloud = word, role = 'radio', on, gone = false, onPress, style, testID, ref }: ChipProps) {
  const { semanticColors: sc } = useTheme();
  const [fill, edge, ink] = gone ? [sc.disabledBg, sc.disabledBg, sc.textOnDisabled] : on ? [sc.accent, sc.accent, sc.textOnAccent] : [sc.bgSurface, sc.border, sc.accentText];
  return (
    <Pressable ref={ref} accessibilityRole={role} accessibilityLabel={gone ? `${aloud}, just taken` : aloud} disabled={gone} testID={testID}
      accessibilityState={role === 'tab' ? { selected: on } : { checked: on }}
      onPress={onPress}
      style={({ pressed }) => [s.chip, { backgroundColor: fill, borderColor: edge }, style, pressed && s.pressed]}>
      <Text style={[s.word, { color: ink }, gone && s.struck]}>{word}</Text>
    </Pressable>
  );
}

export function TimeChoice({ coachId, kind, value, onChange, from, leaveOut, taken, clientZone, clientName, onWheels }: TimeChoiceProps): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const today = useToday();
  const now = Date.now();
  const starts = Math.max(from ? startOfDay(from).getTime() : 0, today.getTime());
  const later = starts > today.getTime() ? new Date(starts) : undefined;
  const first = useMemo(() => (starts > today.getTime() ? new Date(starts).toISOString() : nowToMinuteIso()), [starts, today]);
  const list = useOpenSlots(coachId, kind, first);

  const everyDay = useMemo(() => groupSlotsByDay(list.data?.slots ?? []), [list.data]);
  const days = everyDay.map((d) => ({ ...d, slots: d.slots.filter((t) => !sameMoment(t.start_at, leaveOut) && !tooNear(t.start_at, now)) })).filter((d) => d.slots.length);
  const [before, hold] = useState(NOTHING);
  const held = list.data ? holdOn(before, days, [coachId, kind.id, kind.duration_minutes, first].join(), value, taken) : NOTHING;
  if (list.data && held !== before) hold(held);

  const day = held.day;
  const open = days.find((d) => d.key === day)?.slots.map((t) => t.start_at) ?? [];
  const stay = held.listed.filter((start) => dayKey(start) === day && !open.some((o) => sameMoment(o, start)));
  const times = [...open, ...stay].sort((a, b) => Date.parse(a) - Date.parse(b));
  const isTaken = (start: string) => sameMoment(start, taken);
  const isChosen = (start: string) => sameMoment(start, value) && !isTaken(start);
  const kept = [...days.map((d) => d.key), ...held.listed.map(dayKey)];
  const row = kept.length ? [...new Set([...kept, day])].sort() : [];
  const empty = !row.length;
  const wish = value ?? (taken && !row.includes(dayKey(taken)) ? taken : null); // a refused start whose day does not stand open
  const loading = empty && !list.isFetchedAfterMount;
  const [stood] = useState(value); // it may have its place in the list, so it waits for the first read; one picked meanwhile is shown at once
  const alone = [...new Set([value, taken])].filter((start): start is string => !!start && !held.listed.includes(start) && !(loading && start === stood && isChosen(start)));

  const [more, setMore] = useState(''); // the day whose times are all shown
  const shown = more === day || times.findIndex(isChosen) >= FIRST_TIMES ? times : times.slice(0, FIRST_TIMES);
  const columns = columnsFor(width, fontScale);
  const lines = Array.from({ length: Math.ceil(shown.length / columns) }, (_, i) => shown.slice(i * columns, (i + 1) * columns));

  // The row slides no further than it must for the open day to be seen whole.
  const strip = useRef<ScrollView>(null);
  const places = useRef<Record<string, LayoutRectangle>>({});
  const follow = useCallback((key: string) => {
    const [place, sight] = [places.current[key], strip.current as (ScrollView & HostInstance) | null];
    if (!place || !sight) return;
    const x = Math.max(0, Math.min(place.x - spacing.lg, Math.max(sight.scrollLeft, place.x + place.width + spacing.lg - sight.clientWidth)));
    if (Math.abs(x - sight.scrollLeft) >= 1) void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => sight.scrollTo({ x, animated: !reduced }));
  }, []);
  useEffect(() => follow(day), [day, follow]);

  const [wheels, setWheels] = useState<{ mode: 'day' | 'time'; at: Date } | null>(null);
  const turning = !!wheels;
  useEffect(() => onWheels?.(turning), [turning, onWheels]);
  const [near, setNear] = useState(0); // so many times too near a moment was picked; each time the wheels come into sight again
  const turned = useRef<Date | null>(null); // Android says a moment and closes in one go
  const chosen = useRef<View>(null);
  const fresh = useRef(false); // a moment was picked just now: its chip comes into sight
  useEffect(() => { if (fresh.current) bringInSight(chosen.current); fresh.current = false; }, [value, wheels]);
  const show = (next: typeof wheels) => { turned.current = null; setNear(0); setWheels(next); };
  const tapped = useRef(false); // a day was tapped since the last choice
  const choose = (start: string) => {
    tapped.current = false;
    show(null);
    if (days.some((d) => d.key === dayKey(start))) hold({ ...held, day: dayKey(start) }); // also when it was chosen already and another day stands open
    onChange(start);
  };
  const refuse = (next: typeof wheels) => {
    show(next);
    setNear(near + 1);
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(TOO_NEAR); // Android reads the live region by itself
  };
  const tapAt = useRef(0);
  /** The second tap of a double tap does nothing: what the first one did may have moved a time, or these words, under the finger. */
  const once = (act: () => void) => () => {
    const again = Date.now() - tapAt.current < SECOND_TAP_MS;
    tapAt.current = Date.now();
    if (!again) act();
  };
  const tap = (start: string) => once(() => {
    if (tooNear(start, Date.now())) { refuse(null); return; }
    if (!isChosen(start)) void HapticService.selection();
    choose(start);
  });
  const closed = () => {
    if (!wheels) return;
    const at = turned.current ?? (Platform.OS === 'ios' ? wheels.at : null); // an iPhone's Done takes what the wheels show
    turned.current = null;
    if (!at || (wheels.mode === 'time' && sameMoment(at.toISOString(), leaveOut))) show(null);
    else if (wheels.mode === 'day') show({ mode: 'time', at });
    else if (tooNear(at, Date.now())) refuse(Platform.OS === 'ios' ? { mode: 'time', at } : null);
    else { fresh.current = true; choose(everyDay.flatMap((d) => d.slots).find((t) => sameMoment(t.start_at, at.toISOString()))?.start_at ?? at.toISOString()); }
  };
  const picked = (date: Date) => {
    if (!wheels) return;
    turned.current = wheels.mode === 'day' ? joined(date, wheels.at) : joined(wheels.at, date);
    setWheels({ ...wheels, at: turned.current });
  };

  const say = (words: string | null, testID: string, small = false) => words && <Text style={[small ? typography.bodySmall : typography.body, { color: sc.textPrimary }]} testID={testID}>{words}</Text>;
  const forClient = say(value && !isTaken(value) ? clientWords(value, clientZone, clientName) : null, 'time-client', true);
  const why = useRef<unknown>(null); // while a failed first read is tried again there is no error for a moment: its words stay
  if (list.error) why.current = list.error;
  return (
    <View style={s.all} testID="time-choice">
      {alone.map((start) => (
        <Chip key={start} ref={isChosen(start) ? chosen : undefined} word={longWords(start)} on={isChosen(start)} gone={isTaken(start)} onPress={tap(start)} testID="time-alone" />
      ))}
      {alone.some(isChosen) ? forClient : null}
      {empty && list.isFetchedAfterMount && (list.error || !list.data) ? (
        <QuietError layout="inline" message={loadFailureMessage(why.current, 'Open times')} onRetry={once(() => void list.refetch())} retrying={list.isFetching} testID="time-error" />
      ) : loading ? (
        <View style={s.loading}><QuietLoading label="Loading open times" rows={2} testID="time-loading" /></View>
      ) : empty ? say(noneWords(later), 'time-none') : (
        <>
          <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} style={s.strip} contentContainerStyle={s.days} accessibilityRole="tablist" testID="time-days">
            {row.map((key) => (
              <View key={key} onLayout={(e) => { places.current[key] = e.nativeEvent.layout; if (key === day) follow(key); }}>
                <Chip role="tab" word={dayWords(key, today)} aloud={dayAloud(key, today)} on={key === day} style={s.day} testID={`time-day-${key}`}
                  onPress={() => { if (key !== day) void HapticService.selection(); tapped.current = true; show(null); hold({ ...held, day: key }); }} />
              </View>
            ))}
          </ScrollView>
          {times.length ? (
            <View accessibilityRole="radiogroup" accessibilityLabel={dayAloud(day, today)} style={s.times} testID="time-list">
              {lines.map((line) => (
                <View key={line[0]} style={s.line}>
                  {Array.from({ length: columns }, (_, i) => line[i]).map((start, i) => (
                    <View key={start ?? i} style={s.time}>
                      {start ? <Chip ref={isChosen(start) ? chosen : undefined} word={clockWords(start)} on={isChosen(start)} gone={isTaken(start)} onPress={tap(start)} testID={`time-${start}`} /> : null}
                    </View>
                  ))}
                </View>
              ))}
            </View>
          ) : say('No open times left on this day.', 'time-day-none')}
          {times.some(isChosen) ? forClient : null}
          {shown.length < times.length ? <TextLink label="More times" tone="accent" underline={false} align="start" labelStyle={SEMIBOLD} style={s.more} onPress={once(() => setMore(day))} testID="time-more" /> : null}
        </>
      )}
      <View>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: !!wheels }} onPress={once(() => show(wheels ? null : { mode: 'day', at: wheelsAt(startFrom(wish, tapped.current && !!day, day || (later ? dayKey(later) : ''), open), Date.now()) }))}
          style={({ pressed }) => [s.other, pressed && s.pressed]} testID="time-other">
          <Text style={[s.otherWord, { color: sc.accentText }]}>Pick any other time</Text>
        </Pressable>
        {near ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[typography.bodySmall, { color: sc.textPrimary }]} testID="time-near">{TOO_NEAR}</Text> : null}
        {wheels ? <PhonePicker key={near} mode={wheels.mode} value={wheels.at} minDay={today} maxDay={lastDay(today)} onPicked={picked} onClose={closed} testID="time-wheels" /> : null}
      </View>
    </View>
  );
}

const SEMIBOLD = { fontFamily: typography.micro.fontFamily, fontWeight: '600' } as const;
const s = StyleSheet.create({
  all: { gap: spacing.md },
  strip: { marginHorizontal: -spacing.lg }, // to the edges of the card, so that a day cut in two shows that the row slides
  days: { gap: spacing.sm, paddingHorizontal: spacing.lg },
  times: { gap: spacing.sm }, line: { flexDirection: 'row', gap: spacing.sm },
  chip: { minHeight: layout.touchMin, borderWidth: 1, borderRadius: radius.button, paddingVertical: spacing.sm, paddingHorizontal: 2, alignItems: 'center', justifyContent: 'center' },
  day: { paddingHorizontal: spacing.md }, time: { flex: 1 }, more: { paddingHorizontal: 0 },
  word: { ...typography.bodySmall, ...SEMIBOLD, lineHeight: 20, textAlign: 'center', fontVariant: ['tabular-nums'] }, otherWord: { ...typography.body, ...SEMIBOLD },
  struck: { textDecorationLine: 'line-through' }, pressed: { opacity: 0.7 },
  loading: { height: 2 * layout.touchMin + spacing.md, overflow: 'hidden', justifyContent: 'center' },
  other: { minHeight: layout.touchMin, justifyContent: 'center', alignSelf: 'flex-start' },
});
