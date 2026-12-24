/**
 * CLIENT-FOLLOWS-C-M (K1 Style C, C_sessions; #HIST-4b "plus recaps shown"): one client's past sessions on a line of time,
 * each with the coach's words to the client, whole. An earlier coach's session is there without that coach's name. The page
 * asks for nothing else: no title, note or link of a session. Nothing it reads is kept once the app has closed.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { ClientsStackParamList } from '../../navigation/CoachNavigator';
import { RecapSheet } from '../../components/coach/RecapSheet';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useRefreshOnOpen } from '../../hooks/useRefreshOnOpen';
import { coachApi } from '../../services/api';
import { useTheme } from '../../theme/ThemeProvider';
import { colors, layout, radius, spacing, typography, voiceFaces } from '../../theme/tokens';
import { errorStatus } from '../../types/common';
import { HapticService } from '../../ui/haptics/haptics.service';
import { QuietTextButton } from '../../ui/buttons/PrimaryButton';
import { usePullToRefresh } from '../../ui/layout/StyleCPage';
import { useCoachItalic } from '../client/workouts/workoutStyleC';
import { LoadCard } from './client-detail/FollowsBlock';
import { longDay, NO_SESSIONS, shortDay, stateWord, totalsLine, withWhom, type PastSession, type PastSessions } from './client-detail/follows';
import { firstOf } from './client-detail/StyleCFile';
import { Masthead, mealStyles } from './meals/mealUi';

type Props = NativeStackScreenProps<ClientsStackParamList, 'ClientPastSessions'>;

const PAGE = 20;
const MOST = 50; // the server's own limit
const NOT_LOADED = 'Past sessions could not load. Check your connection and try again.';

/** Keyed by client, as the file is: a late answer, or words not saved yet, of one client never reach another one's page. */
export default function ClientPastSessionsScreen(props: Props) {
  return <PastSessionsOf key={props.route.params.clientId} {...props} />;
}

type Read = { kind: 'loading' } | { kind: 'error' } | ({ kind: 'ok' } & PastSessions);

/** The sessions of one client: the first read, reads again, and twenty earlier ones at a time. */
function usePastSessions(clientId: string) {
  const [read, setRead] = useState<Read>({ kind: 'loading' });
  const [more, setMore] = useState<'reading' | 'failed' | null>(null);
  const seq = useRef(0); // an old answer never lands on a new one
  const asking = useRef(false);
  const shown = useRef<PastSession[]>([]);
  shown.current = read.kind === 'ok' ? read.sessions : [];

  const load = useCallback(async () => {
    const mine = ++seq.current;
    const has = shown.current.length;
    // The page stays mounted under the tabs, so "none yet" is not said while it reads again; sessions stay in sight.
    if (has === 0) setRead({ kind: 'loading' });
    try {
      const next = (await coachApi.getClientPastSessions(clientId, { limit: Math.min(Math.max(has, PAGE), MOST) })).data as PastSessions;
      if (mine !== seq.current) return;
      setRead((now) => {
        const later = now.kind === 'ok' && next.more ? now.sessions.filter(isAfter(next.sessions)) : [];
        return { kind: 'ok', totals: next.totals, sessions: [...next.sessions, ...later], more: now.kind === 'ok' && later.length > 0 ? now.more : next.more };
      });
      setMore((now) => (now === 'failed' ? null : now));
    } catch (err) {
      if (mine !== seq.current) return;
      const gone = [403, 404].includes(errorStatus(err) ?? 0); // no longer this coach's client: nothing of the client stays
      setRead((now) => (now.kind === 'ok' && !gone ? now : { kind: 'error' }));
    }
  }, [clientId]);

  const earlier = async () => {
    const last = shown.current[shown.current.length - 1];
    if (!last || asking.current) return;
    asking.current = true;
    setMore('reading');
    try {
      const next = (await coachApi.getClientPastSessions(clientId, { before: last.start_at, before_id: last.id, limit: PAGE })).data as PastSessions;
      setRead((now) => (now.kind === 'ok' ? { ...now, sessions: [...now.sessions, ...next.sessions.filter(isAfter(now.sessions))], more: next.more } : now));
      setMore(null);
    } catch {
      setMore('failed');
    }
    asking.current = false;
  };

  const saved = (id: string, recap: string | null) => {
    seq.current += 1; // a read that began before the save would bring the old words back
    setRead((now) => (now.kind === 'ok' ? { ...now, sessions: now.sessions.map((s) => (s.id === id ? { ...s, recap } : s)) } : now));
  };

  useEffect(() => { void load(); }, [load]);
  return { read, more, load, earlier, saved };
}
/** Whether a session comes under these, newest first as the server sorts them: so none stands twice. */
const isAfter = (these: PastSession[]) => {
  const end = these[these.length - 1];
  return (s: PastSession) => !!end && (s.start_at < end.start_at || (s.start_at === end.start_at && s.id < end.id));
};

function PastSessionsOf({ navigation, route }: Props) {
  const sc = useTheme().semanticColors;
  const italic = useCoachItalic();
  const { clientId, clientName } = route.params;
  const name = clientName?.trim() || 'This client';
  const { read, more, load, earlier, saved } = usePastSessions(clientId);
  const [writing, setWriting] = useState<PastSession | null>(null);
  const [answer, setAnswer] = useState<{ id: string; text: string } | null>(null);
  const unsaved = useRef<Record<string, string | undefined>>({}); // words of a sheet that was closed, while this page is open
  useRefreshOnOpen(() => { void load(); });
  const { pulling, onRefresh } = usePullToRefresh(load);
  const page = useRef<ScrollView>(null);
  const reduced = useReducedMotion();
  const totals = read.kind === 'ok' ? totalsLine(read.totals) : null;
  return (<>
    <ScrollView
      ref={page} style={{ backgroundColor: sc.bgPrimary }} contentContainerStyle={s.column} showsVerticalScrollIndicator={false} testID="past-sessions"
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={onRefresh} tintColor={sc.textOnAccent} colors={[sc.accentText]} />}
    >
      {/* A pull shows the green above the top, never the sand. */}
      <View style={[s.pull, { backgroundColor: sc.surface.masthead }]} testID="past-pull" />
      <Masthead
        onBack={() => navigation.goBack()}
        title={(
          <View style={s.title}>
            <Text ph-no-capture accessibilityLabel={name} style={[typography.eyebrow, { color: sc.textOnMastheadMuted }]}>{name}</Text>
            <Text accessibilityRole="header" style={[mealStyles.title, { color: sc.textOnAccent }]}>Past sessions</Text>
          </View>
        )}
      >
        {totals ? <Text style={[typography.h2, s.close, italic, { color: sc.textOnAccent }]} testID="past-totals">{totals}</Text> : null}
      </Masthead>
      <View style={s.body}>
        {read.kind === 'loading' ? <StillRows /> : null}
        {read.kind === 'error' ? <LoadCard text={NOT_LOADED} onRetry={() => void load()} testID="past-failed" /> : null}
        {read.kind === 'ok' && read.sessions.length === 0 ? (
          <View style={[s.card, { backgroundColor: sc.bgSurface }]}><Text style={[typography.body, s.grey]}>{NO_SESSIONS}</Text></View>
        ) : null}
        {read.kind === 'ok' ? read.sessions.map((session, i) => (
          <SessionRow
            key={session.id} session={session} italic={italic} last={i === read.sessions.length - 1}
            answer={answer?.id === session.id ? answer.text : null}
            onRecap={session.status === 'completed' && session.with === 'you' ? () => { setAnswer(null); setWriting(session); } : undefined}
          />
        )) : null}
        {read.kind === 'ok' && read.more ? <Earlier state={more} onPress={() => void earlier()} onAnswer={() => page.current?.scrollToEnd({ animated: !reduced })} /> : null}
      </View>
    </ScrollView>
    {writing ? (
      <RecapSheet
        key={writing.id} sessionId={writing.id} first={clientName?.trim() ? firstOf(clientName) : 'this client'} recap={writing.recap} unsaved={unsaved.current[writing.id]}
        onClose={(words) => { unsaved.current[writing.id] = words; setWriting(null); }}
        onSaved={(recap) => {
          const text = recap ? 'Recap saved.' : 'Recap removed.';
          unsaved.current[writing.id] = undefined;
          saved(writing.id, recap);
          setAnswer({ id: writing.id, text });
          setWriting(null);
          if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text); // Android says the live region by itself
        }}
      />
    ) : null}
  </>);
}

/** One session on the line of time: the dot, the pale line down to the next one, and its words, one stop for a screen reader. */
function SessionRow({ session, italic, last, onRecap, answer }: {
  session: PastSession; italic: ReturnType<typeof useCoachItalic>; last: boolean;
  /** Only for a completed session of the coach's own. */ onRecap?: () => void; /** What came of the last save. */ answer: string | null;
}) {
  const sc = useTheme().semanticColors;
  const recap = session.recap?.trim();
  const words = [stateWord(session), withWhom(session.with)].filter(Boolean);
  return (
    <View ph-no-capture style={s.session} testID={`past-session-${session.id}`}>
      <View style={s.rail} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        <View style={[s.dot, { backgroundColor: sc.data.moss }]} />
        {last ? null : <View style={[s.down, { backgroundColor: sc.surface.sageLine }]} testID="past-line-down" />}
      </View>
      <View style={[s.words, !last && s.apart]}>
        <View accessible accessibilityLabel={`${[longDay(session.start_at), ...words].join(', ')}.${recap ? ` Recap: ${recap}` : ''}`} testID={`past-session-${session.id}-words`}>
          <Text style={[typography.body, s.grey]}>
            <Text style={[s.day, { color: sc.textPrimary }]}>{shortDay(session.start_at)}</Text>
            {words.map((w) => ` · ${w}`).join('')}
          </Text>
          {recap ? <Text style={[s.recap, italic, { color: sc.textPrimary }]}>{`Recap: ${recap}`}</Text> : null}
        </View>
        {answer ? <Text accessibilityLiveRegion="polite" style={[typography.bodySmall, s.grey, s.answer]}>{answer}</Text> : null}
        {onRecap ? <QuietTextButton label={recap ? 'Edit recap' : 'Write a recap'} accessibilityHint={longDay(session.start_at)} onPress={onRecap} style={s.door} testID={`recap-door-${session.id}`} /> : null}
      </View>
    </View>
  );
}

/** Twenty more; when they did not load, the answer stands right above the button, and both are brought into sight. */
function Earlier({ state, onPress, onAnswer }: { state: 'reading' | 'failed' | null; onPress: () => void; onAnswer: () => void }) {
  const sc = useTheme().semanticColors;
  const reading = state === 'reading';
  useEffect(() => { if (state === 'failed') void HapticService.error(); }, [state]);
  return (
    <View style={s.earlier}>
      {state === 'failed' ? <Text accessibilityRole="alert" onLayout={onAnswer} style={[typography.body, s.grey]} testID="past-more-failed">{NOT_LOADED}</Text> : null}
      <Pressable
        onPress={() => { void HapticService.selection(); onPress(); }} disabled={reading}
        accessibilityRole="button" accessibilityLabel="Show earlier sessions" accessibilityState={{ disabled: reading, busy: reading }}
        style={[s.outline, { borderColor: sc.accentText }]} testID="past-more"
      >
        {({ pressed }) => (reading ? <ActivityIndicator color={sc.accentText} />
          : <Text style={[typography.bodyMd, s.center, pressed && s.pressed, { color: sc.accentText }]}>Show earlier sessions</Text>)}
      </Pressable>
    </View>
  );
}

/** Three still rows on the line of time while the first answer is on its way. */
function StillRows() {
  const { border } = useTheme().semanticColors;
  const pale = { backgroundColor: border };
  return (
    <View accessible accessibilityLabel="Loading past sessions">
      {[0, 1, 2].map((i) => (
        <View key={i} style={s.session}>
          <View style={s.rail}><View style={[s.dot, pale]} /></View>
          <View style={[s.words, s.apart, s.still]}><View style={[s.bar, s.short, pale]} /><View style={[s.bar, pale]} /></View>
        </View>
      ))}
    </View>
  );
}

const LINE = typography.body.lineHeight;
const s = StyleSheet.create({
  column: { flexGrow: 1, paddingHorizontal: layout.gutter, paddingBottom: spacing['2xl'] },
  pull: { position: 'absolute', left: 0, right: 0, top: -1000, height: 1000 },
  title: { gap: 6 },
  close: { letterSpacing: 0 }, // as drawn: the line stands on one line
  body: { paddingTop: spacing.md },
  grey: { color: colors.graphite },
  card: { borderRadius: radius.card, padding: 20, marginTop: spacing.md },
  session: { flexDirection: 'row', gap: 10 },
  rail: { width: 12, alignItems: 'center', paddingTop: (LINE - 12) / 2 },
  dot: { width: 12, height: 12, borderRadius: radius.chip },
  // From three under this dot to three over the next one, as drawn.
  down: { flex: 1, width: 2, marginTop: 3, marginBottom: 3 - (LINE - 12) / 2 },
  words: { flex: 1 },
  apart: { paddingBottom: spacing.sm },
  day: { fontFamily: voiceFaces.semibold, fontWeight: '600' },
  recap: { ...typography.h2, fontSize: 20, lineHeight: 27, letterSpacing: 0 },
  answer: { marginTop: spacing.xs },
  door: { marginLeft: -4 }, // its words start where the recap's do
  earlier: { marginTop: spacing.lg, gap: spacing.md },
  outline: { minHeight: 48, borderWidth: 1.5, borderRadius: radius.button, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  pressed: { opacity: 0.6 },
  still: { paddingTop: 7, gap: 12, paddingBottom: spacing.lg },
  bar: { height: 12, borderRadius: radius.control },
  short: { width: '55%' },
});
