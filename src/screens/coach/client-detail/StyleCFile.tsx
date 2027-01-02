/**
 * K1-OVERVIEW — the client file in Style C (planning/MOCKUP3/K1, owner pick "K1 - STYLE C"), behind
 * featureFlags.coachTabsV2: a deep-forest masthead (radius 24 at the bottom) with the name, the week ring and
 * day strip (StyleCMarks, onDark) and light text tabs with a leaf underline, pinned while the file scrolls.
 */
import React, { useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../theme/ThemeProvider';
import { colors, layout, radius, typography } from '../../../theme/tokens';
import { DayMark, SegmentedRing } from '../../../ui/charts/StyleCMarks';
import { DAY_LABELS } from '../../client/habits/constants';
import MonogramBadge from '../../../components/community/coach/MonogramBadge';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { resolveCoachTargets } from '../../../utils/coach/foodReview';
import { checkInLine, dayLabel, doneLine, foodLine, plusDays, toGoLine, weekHeadline, workoutsLine, type WorkoutWeek } from './thisWeek';
import type { ThisWeekRead } from './useThisWeek';
import type { TabKey } from './types';

const CAP = 1.3;
export const firstOf = (name: string) => name.trim().split(/\s+/)[0] || name;

/**
 * The masthead above the tabs: Back, More, the name ("Archived client" under it when archived) and, on This week when
 * known, the week. `onMore` is absent while the archive status is unknown (never a dead button); `drawKey` draws the
 * ring once per client per week; `rounded`: no tabs below (loading, error), so the masthead rounds its own bottom.
 * `onDay` (PLAN-DAY-DOORS-M): each day of the strip is a button that opens it; absent, the strip only shows the week.
 */
export function FileHead({ personId, name, onBack, onMore, onDay, week, drawKey, rounded, archived }: {
  personId?: string; name: string; onBack: () => void; onMore?: () => void; onDay?: (day: string) => void; week?: WorkoutWeek | null; drawKey?: string; rounded?: boolean; archived?: boolean;
}) {
  const sc = useTheme().semanticColors;
  const light = { color: sc.textOnAccent };
  const muted = { color: sc.textOnMastheadMuted };
  const lastDone = week ? week.segments.lastIndexOf('done') : -1;
  // The ring says how many are done; beside it stands only what it does not say: a missed day, what is to go.
  const weekLines = week ? [week.missed != null ? weekHeadline(week) : null, toGoLine(week)].filter((line) => line !== null) : [];
  return (
    <View style={[s.head, rounded && s.rounded, { backgroundColor: sc.surface.masthead }]} testID="file-masthead">
      <View style={s.bar}>
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={s.icon} testID="file-back">
          <Ionicons name="chevron-back" size={26} color={sc.textOnAccent} />
        </Pressable>
        {onMore ? (
          <Pressable onPress={onMore} accessibilityRole="button" accessibilityLabel="More" style={s.icon} testID="file-more">
            <Ionicons name="ellipsis-horizontal" size={24} color={sc.textOnAccent} />
          </Pressable>
        ) : null}
      </View>
      <View style={s.who}>
        <MonogramBadge personId={personId} name={name} tile={s.face}>{null}</MonogramBadge>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.2} numberOfLines={2} style={[typography.h1, light, s.name]}>{name}</Text>
      </View>
      {archived ? <Text maxFontSizeMultiplier={CAP} style={[typography.bodySmall, muted]}>Archived client</Text> : null}
      {week && week.total > 0 ? (
        <View testID="file-week">
          <View style={s.weekRow}>
            <SegmentedRing
              onDark size={104} segments={week.segments} label={doneLine(week)} testID="file-week-ring"
              drawIndex={lastDone >= 0 ? lastDone : undefined} event={drawKey}
            >
              <Text maxFontSizeMultiplier={1.15} style={[typography.h2, light]}>{`${week.done} of ${week.total}`}</Text>
              <Text maxFontSizeMultiplier={1.15} style={[typography.eyebrow, muted]}>done</Text>
            </SegmentedRing>
            <View style={s.weekWords}>
              <Text maxFontSizeMultiplier={CAP} style={[typography.eyebrow, muted]}>This week · Workouts</Text>
              {weekLines.map((line, i) => <Text key={line} maxFontSizeMultiplier={CAP} style={i === 0 ? [typography.h1, light] : [typography.body, muted]}>{line}</Text>)}
            </View>
          </View>
          <View style={[s.strip, onDay && s.stripOfDoors]}>
            {week.days.map((state, d) => {
              const id = `file-day-${d}`;
              const mark = (
                <>
                  <Text maxFontSizeMultiplier={CAP} style={[typography.caption, muted]} importantForAccessibility="no" aria-hidden>{DAY_LABELS[d]}</Text>
                  <DayMark onDark state={state} day={week.dates[d]} label={dayLabel(week, d)} testID={onDay ? undefined : id} />
                </>
              );
              if (!onDay) return <View key={d} style={s.day}>{mark}</View>;
              return (
                <Pressable
                  key={d} testID={id} accessibilityRole="button" accessibilityLabel={dayLabel(week, d)}
                  accessibilityHint={`Opens this day on ${name.trim() ? `${firstOf(name)}'s` : 'the'} plan`}
                  onPress={() => onDay(plusDays(week.week, d))} style={({ pressed }) => [s.door, pressed && s.pressed]}
                >
                  <View style={s.day} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden>{mark}</View>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** The light text tabs with a leaf underline, the bottom of the masthead. The open tab scrolls into view. */
export function FileTabs({ tabs, active, onTab }: { tabs: { key: TabKey; label: string }[]; active: TabKey; onTab: (k: TabKey) => void }) {
  const sc = useTheme().semanticColors;
  const reduceMotion = useReducedMotion();
  const row = useRef<ScrollView>(null);
  const xs = useRef<Partial<Record<TabKey, number>>>({});
  const show = (x: number, animated: boolean) => row.current?.scrollTo({ x: Math.max(0, x - layout.gutter), animated });
  useEffect(() => { const x = xs.current[active]; if (x != null) show(x, !reduceMotion); }, [active, reduceMotion]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={[s.tabsWrap, { backgroundColor: sc.surface.masthead }]}>
      <ScrollView ref={row} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs}>
        {tabs.map((t) => {
          const on = t.key === active;
          return (
            <Pressable
              key={t.key} accessibilityRole="tab" accessibilityLabel={t.label} accessibilityState={{ selected: on }}
              style={s.tab} testID={`file-tab-${t.key}`}
              onLayout={(e) => { xs.current[t.key] = e.nativeEvent.layout.x; if (on) show(e.nativeEvent.layout.x, false); }}
              onPress={() => { if (!on) { HapticService.selection(); onTab(t.key); } }}
            >
              <Text maxFontSizeMultiplier={CAP} style={[typography.bodyMd, { color: on ? sc.textOnAccent : sc.textOnMastheadMuted }]}>{t.label}</Text>
              <View style={[s.underline, { backgroundColor: on ? sc.data.leaf : 'transparent' }]} />
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** K1-S-118 and Try again (K1-S-119): a warm notice, read as an alert; one error haptic per failure. */
export function FileNotice({ first, onRetry }: { first: string; onRetry: () => void }) {
  const sc = useTheme().semanticColors;
  useEffect(() => { HapticService.error(); }, []);
  return (
    <View testID="file-error">
      <View accessibilityRole="alert" style={[s.notice, { backgroundColor: colors.warningBg, borderColor: sc.border }]}>
        <Ionicons name="alert-circle-outline" size={22} color={sc.textPrimary} />
        <Text maxFontSizeMultiplier={CAP} style={[typography.body, s.flex, { color: sc.textPrimary }]}>
          {`${first}'s file did not load. Check the connection and try again.`}
        </Text>
      </View>
      <Pressable onPress={onRetry} accessibilityRole="button" style={[s.retry, { borderColor: sc.accentText }]} testID="file-retry">
        <Text maxFontSizeMultiplier={CAP} style={[typography.bodyMd, { color: sc.accentText }]}>Try again</Text>
      </Pressable>
    </View>
  );
}

/** Static card placeholders (no shimmer); a screen reader hears K1-S-115. */
export function FilePlaceholders({ first }: { first: string }) {
  const sc = useTheme().semanticColors;
  const bg = { backgroundColor: sc.bgSurface, borderColor: sc.border };
  return (
    <View accessible accessibilityLabel={`Loading ${first}'s file`} testID="file-loading">
      {[0, 1, 2].map((i) => <View key={i} style={[s.card, s.placeholder, bg]} />)}
    </View>
  );
}

/** The one forest primary, pinned: "Message {first}" (K1-S-29, approved wording). The coach tab bar below owns the inset. */
export function MessageButton({ label, onPress }: { label: string; onPress: () => void }) {
  const sc = useTheme().semanticColors;
  return (
    <View style={[s.footer, { backgroundColor: sc.bgPrimary }]} testID="file-footer">
      <Pressable
        onPress={() => { HapticService.mediumImpact(); onPress(); }}
        accessibilityRole="button" style={[s.primary, { backgroundColor: sc.surface.forestBand }]} testID="file-message"
      >
        <Ionicons name="chatbox-outline" size={20} color={sc.textOnAccent} />
        <Text maxFontSizeMultiplier={CAP} numberOfLines={1} style={[typography.bodyMd, { color: sc.textOnAccent }]}>{label}</Text>
      </Pressable>
    </View>
  );
}

export interface WeekCard { key: string; title: string; line?: string | null; onPress: () => void }

/** One This week card: a button to its tab. */
export function FileCard({ card }: { card: WeekCard }) {
  const sc = useTheme().semanticColors;
  return (
    <Pressable
      onPress={() => { HapticService.selection(); card.onPress(); }}
      accessibilityRole="button" style={[s.card, s.row, { backgroundColor: sc.bgSurface, borderColor: sc.border }]} testID={`file-card-${card.key}`}
    >
      <View style={s.flex}>
        <Text maxFontSizeMultiplier={CAP} style={[typography.h4, { color: sc.textPrimary }]}>{card.title}</Text>
        {card.line ? <Text maxFontSizeMultiplier={CAP} style={[typography.bodySmall, { color: sc.textMuted }]}>{card.line}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={20} color={sc.textMuted} />
    </Pressable>
  );
}

/** The This week tab: the page before the call where the server has it (CALL-PAGE), then Workouts, Food, Check-ins and Weigh-ins, each opening its tab. Food's target is Summary's (the coach's, else the client's own). */
export function ThisWeekBody({ first, read, profile, onOpen, onCall, onRetry }: {
  first: string; read: ThisWeekRead; profile: Parameters<typeof resolveCoachTargets>[1]; onOpen: (tab: TabKey) => void; onCall: () => void; onRetry: () => void;
}) {
  if (read.kind === 'loading') return <FilePlaceholders first={first} />;
  if (read.kind === 'error') return <FileNotice first={first} onRetry={onRetry} />;
  const cards: WeekCard[] = [
    ...(read.callPage ? [{ key: 'call', title: 'Before the call', line: 'Your notes, macros and movements', onPress: onCall }] : []),
    { key: 'workouts', title: 'Workouts', line: workoutsLine(read.week), onPress: () => onOpen('workouts') },
    { key: 'food', title: 'Food', line: foodLine(read.food, resolveCoachTargets(read.target, profile)?.calories ?? null), onPress: () => onOpen('logs') },
    { key: 'checkins', title: 'Check-ins', line: checkInLine(read.checkIns), onPress: () => onOpen('timeline') },
    { key: 'weighins', title: 'Weigh-ins', onPress: () => onOpen('progress') },
  ];
  return <View testID="file-this-week">{cards.map((c) => <FileCard key={c.key} card={c} />)}</View>;
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  head: { paddingHorizontal: layout.gutter, paddingTop: 4, paddingBottom: 8 },
  bar: { flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: -10, marginBottom: 4 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  face: { width: 44, height: 44, borderRadius: radius.chip }, // the client's picture, when there is one
  name: { flexShrink: 1 },
  icon: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  weekRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 16 },
  weekWords: { flex: 1, gap: 2 },
  strip: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 },
  day: { alignItems: 'center', gap: 6, minWidth: 40 },
  stripOfDoors: { marginHorizontal: -5 }, // seven equal parts whose marks stand where they stood
  door: { flex: 1, minHeight: layout.touchMin },
  pressed: { opacity: 0.6 },
  rounded: { borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet, paddingBottom: 24 },
  tabsWrap: { borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet, overflow: 'hidden' },
  tabs: { paddingHorizontal: layout.gutter, gap: 24 },
  tab: { minHeight: 48, minWidth: 44, justifyContent: 'center', paddingTop: 8 },
  underline: { height: 3, marginTop: 8, borderRadius: 2 },
  notice: { flexDirection: 'row', gap: 12, padding: 16, borderRadius: radius.card, borderWidth: 1, marginTop: 16 },
  retry: { alignSelf: 'flex-start', minHeight: 48, justifyContent: 'center', paddingHorizontal: 20, borderRadius: radius.button, borderWidth: 1.5, marginTop: 12 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, padding: 20, marginTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64 },
  placeholder: { height: 88 },
  footer: { paddingHorizontal: layout.gutter, paddingTop: layout.footerTopGap, paddingBottom: layout.gutter },
  primary: {
    minHeight: layout.buttonHeight, borderRadius: radius.button, flexDirection: 'row', gap: 10,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16,
  },
});
