/**
 * CoachBriefLightScreen: today's brief as Concept A, "Roman in the light" (BRIEFA, behind coachBriefGate): Roman's face,
 * the day and hour it was written, his words, the actions from selectBriefActions, then "Thank you, Roman". Every state has a way out;
 * the brief is marked read once, when its words show. Reduce Motion and screen readers get everything at once.
 * ROMAN-EXTRAS-M (Style A, folded rows): on a brief that carries the check-in and new-client rows, a list row shows its
 * count and folds open in place (one at a time, 200 ms) to the newest three names and "See all {n}"; while one is
 * open the rows scroll in their own area so Roman's greeting stays on screen. An older brief keeps today's rows.
 * REFINE-2-4: words and rows that do not fit together (a small phone, large letters) are one page that scrolls, words
 * first, "Thank you, Roman" at its end. needsOneScroll decides it with every group folded; an open one never changes it.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  Easing,
  LayoutAnimation,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  findNodeHandle,
  useWindowDimensions,
} from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import MonogramBadge from '../../../components/community/coach/MonogramBadge';
import { coachBriefApi, CoachBriefApiError, type CoachBrief, type CoachBriefActionItem } from '../../../api/coachBriefApi';
import RomanAvatar from '../../../components/roman/RomanAvatar';
import { useStatusBarBandWhile } from '../../../components/StatusBarBand';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { dateText, timeText } from '../../../utils/date';
import { firstNameFor, firstNameOrNull } from '../../../utils/userName';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { coachLandingTab } from '../../../navigation/coachLanding';
import { openTarget } from '../../../navigation/coachInbox';
import { brand, colors, motion, radius } from '../../../theme/tokens';
import { useScreenInsets } from '../../../ui';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { logger } from '../../../utils/logger';
import { getGreeting } from '../../../utils/date';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import BriefField, { FIELD_TOP } from './BriefField';
import {
  actionTarget,
  briefFirstName,
  briefHasExtras,
  selectBriefActions,
  type BriefAction,
  type BriefKind,
  type BriefTarget,
} from './briefActions';
import { markBriefOpened } from './briefOpened';

export const BRIEF_LIGHT_POLL_MS = 5_000;
export const BRIEF_LIGHT_POLL_TRIES = 12;

const BONE = '#FBF7F0';
const END = 1300;
/** The native driver ignores interpolate's `easing`, so the decel curve is sampled into the ranges (within 2%). */
const CURVE = [0, 0.04, 0.1, 0.18, 0.3, 0.5, 1].map((x) => [x, Easing.bezier(...motion.easing.decel)(x)] as const);
const OPENS = 'Opens the screen for this item';
const OPENS_LIST = 'Opens the full list';
const CLOSES = 'Closes today\u2019s brief.';
const SHOWS = 'Shows the newest three';
const DIM = 'rgba(251,247,240,0.7)';
const LEAF = '#C9DC9F';
const FOLD = LayoutAnimation.create(200, LayoutAnimation.Types.easeInEaseOut, LayoutAnimation.Properties.opacity);
const FADE = { duration: 200, create: FOLD.create, delete: FOLD.delete };

/** Between the words and the rows. */
const ROWS_GAP = 18;
/** How much of the light at the foot stays when words scroll over it: BONE on it is 4.5:1 or more. */
const LIGHT_UNDER_WORDS = 0.2;
/** True when words and rows, each at its full height, are higher than the room they share (a hair is rounding). */
export const needsOneScroll = (room: number, words: number, rows: number): boolean =>
  room > 0 && words > 0 && rows > 0 && words + ROWS_GAP + rows > room + 1;

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; brief: CoachBrief }
  | { kind: 'preparing'; polling: boolean }
  | { kind: 'failed' }
  | { kind: 'error' }
  | { kind: 'throttled' };

type Nav = {
  navigate: (name: string, params?: object) => void;
  goBack: () => void;
  canGoBack: () => boolean;
  getParent: () => Parameters<typeof openTarget>[0] | undefined;
};

type Row = {
  key: string;
  label: string;
  hint?: string;
  onPress: () => void;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  /** A folding row: its clients (count = length) and whether it is the open one. */
  fold?: { kind: BriefKind; items: CoachBriefActionItem[]; open: boolean };
};

function splitGreeting(narrative: string): [string | null, string] {
  const m = /^\s*(Good morning\b[^.?]*[.?])\s*([\s\S]*)$/.exec(narrative);
  return m ? [m[1], m[2].trim()] : [null, narrative.trim()];
}

function useScreenReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((v) => live && setOn(v));
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', (v: boolean) => live && setOn(v));
    return () => {
      live = false;
      sub?.remove?.();
    };
  }, []);
  return on;
}

/** `brief`: the one BriefOpensItself has just read, so the page opens with its words. In memory alone, never stored. */
export type CoachBriefParams = { brief?: CoachBrief };

export default function CoachBriefLightScreen({ route }: { route?: { params?: CoachBriefParams } }) {
  const navigation = useNavigation<Nav>();
  const focused = useIsFocused();
  useStatusBarBandWhile(FIELD_TOP, focused);
  const user = useCurrentUser();
  const coachId = user?.id;
  const reduced = useReducedMotion();
  const reader = useScreenReader();
  const still = reduced || reader;
  const insets = useScreenInsets();
  const { width } = useWindowDimensions();
  const given = route?.params?.brief;
  const [state, setState] = useState<LoadState>(given ? { kind: 'ready', brief: given } : { kind: 'loading' });
  const [revealed, setRevealed] = useState(false);
  const [fit, setFit] = useState({ room: 0, view: 0, content: 0, rows: 0 });
  const one = needsOneScroll(fit.room, fit.content, fit.rows);
  const [openKind, setOpenKind] = useState<BriefKind | null>(null);
  // While a fold is open the words keep Roman's greeting and the faded top of the next line; the rows scroll below.
  const [keep, setKeep] = useState(0);
  const rowsRef = useRef<ScrollView>(null);
  const rowsView = useRef(0);
  const pageRef = useRef<ScrollView>(null);
  /** The page as one scroll: how far it is, and where its rows begin. */
  const page = useRef({ at: 0, rows: 0 });
  const mounted = useRef(true);
  const markedRead = useRef<string | null>(null);
  const waited = useRef(false);
  const greetingRef = useRef<Text>(null);
  const t = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const light = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const settle = useCallback((brief: CoachBrief): boolean => {
    if (brief.status === 'generated' && brief.summary) {
      setState({ kind: 'ready', brief });
      if (markedRead.current !== brief.id) {
        markedRead.current = brief.id;
        coachBriefApi.markRead(brief.id).catch((err) => logger.warn('CoachBriefLightScreen', 'failed to mark brief read', err));
      }
      return true;
    }
    if (brief.status === 'failed') {
      setState({ kind: 'failed' });
      return true;
    }
    return false;
  }, []);

  const load = useCallback(async (): Promise<boolean> => {
    try {
      for (let i = 0; i < BRIEF_LIGHT_POLL_TRIES; i += 1) {
        const brief = await coachBriefApi.today();
        if (!mounted.current) return true;
        if (settle(brief)) return brief.status !== 'failed';
        setState({ kind: 'preparing', polling: true });
        await new Promise((r) => setTimeout(r, BRIEF_LIGHT_POLL_MS));
        if (!mounted.current) return true;
      }
      setState({ kind: 'preparing', polling: false });
      return true;
    } catch (err) {
      logger.warn('CoachBriefLightScreen', 'failed to load brief', err);
      if (mounted.current) setState({ kind: 'error' });
      return false;
    }
  }, [settle]);

  useEffect(() => {
    if (!given || !settle(given)) void load();
  }, [given, load, settle]);

  // However it was opened, its words were on the screen: it does not come up by itself again today (BriefOpensItself).
  const read = state.kind === 'ready';
  useEffect(() => {
    if (read && coachId) void markBriefOpened(coachId);
  }, [read, coachId]);

  const regenerate = useCallback(async (): Promise<boolean> => {
    try {
      const brief = await coachBriefApi.regenerate();
      if (!mounted.current) return true;
      return settle(brief) ? brief.status !== 'failed' : await load();
    } catch (err) {
      logger.warn('CoachBriefLightScreen', 'failed to prepare brief again', err);
      const throttled = err instanceof CoachBriefApiError && err.kind === 'throttled';
      if (mounted.current) setState({ kind: throttled ? 'throttled' : 'error' });
      return false;
    }
  }, [load, settle]);

  const retry = (run: () => Promise<boolean>) => async () => {
    void HapticService.softImpact();
    setState({ kind: 'loading' });
    if (!(await run()) && mounted.current) void HapticService.error();
  };

  // Reveal: 0-300 ms glow and Roman, 300-1000 ms the words, 1000-1300 ms the rows.
  const finish = useCallback(() => {
    t.stopAnimation();
    t.setValue(END);
    setRevealed(true);
  }, [t]);
  useEffect(() => {
    if (still) {
      finish();
      fade.setValue(0);
      Animated.timing(fade, { toValue: 1, duration: 150, useNativeDriver: true }).start();
      return;
    }
    Animated.timing(t, { toValue: END, duration: END, easing: Easing.linear, useNativeDriver: true }).start(
      ({ finished }) => finished && setRevealed(true),
    );
  }, [still, finish, fade, t]);

  // A brief that arrives after the reveal cross-fades in place; after a wait it is announced once.
  const contentKey = state.kind === 'ready' ? state.brief.id : state.kind;
  const shownKey = useRef(contentKey);
  useEffect(() => {
    if (state.kind === 'preparing') waited.current = true;
    if (shownKey.current === contentKey) return;
    shownKey.current = contentKey;
    if (revealed) {
      fade.setValue(0);
      Animated.timing(fade, { toValue: 1, duration: still ? 150 : 300, useNativeDriver: true }).start();
    }
    if (state.kind === 'ready' && waited.current) {
      waited.current = false;
      AccessibilityInfo.announceForAccessibility('Today\u2019s brief is ready.');
      const node = findNodeHandle(greetingRef.current);
      if (node) AccessibilityInfo.setAccessibilityFocus(node);
    }
  }, [contentKey, state.kind, revealed, still, fade]);

  // Other words, or a page that fits again, begin at the top: a page that does not scroll could not come back by hand.
  useEffect(() => {
    if (page.current.at > 0) pageRef.current?.scrollTo({ y: 0, animated: false });
  }, [contentKey, one]);

  useEffect(() => {
    Animated.timing(light, { toValue: one ? LIGHT_UNDER_WORDS : 1, duration: still ? 150 : 300, useNativeDriver: true }).start();
  }, [one, still, light]);

  const close = useCallback(
    (target?: BriefTarget) => {
      if (navigation.canGoBack()) navigation.goBack();
      const tabs = navigation.getParent(); // Home is the tab the app opens on; a chat opens the inbox way (COACH-CHAT-BACK).
      if (tabs) openTarget(tabs, target ?? { tab: coachLandingTab() });
    },
    [navigation],
  );
  const leave = () => {
    void HapticService.softImpact();
    if (still) return close();
    Animated.timing(fade, { toValue: 0, duration: 250, useNativeDriver: true }).start(() => close());
  };
  // The phone's own Back leaves as "Thank you, Roman" does, to Home and not to the Settings page underneath.
  const back = useRef(leave);
  back.current = leave;
  useEffect(() => {
    if (!focused) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      back.current();
      return true;
    });
    return () => sub.remove();
  }, [focused]);
  const list = (kind: BriefKind, items: CoachBriefActionItem[]) => navigation.navigate('CoachBriefList', { kind, items });
  const open = (action: BriefAction) => {
    void HapticService.softImpact();
    if (action.opens === 'list') list(action.kind, action.items);
    else close(action.target);
  };
  const toggle = (kind: BriefKind) => {
    void HapticService.selection();
    LayoutAnimation.configureNext(still ? FADE : FOLD);
    setOpenKind((k) => (k === kind ? null : kind));
  };
  const tap = (run: () => void) => () => {
    void HapticService.softImpact();
    run();
  };

  const first = firstNameFor(user);
  const hello = getGreeting(); // by the hour on this phone; the server says "Good morning" at any hour
  let greeting = first ? `${hello}, ${first}.` : `${hello}.`;
  let words: string;
  let rows: Row[];
  const way = (label: string): Row => ({ key: 'out', label, hint: CLOSES, onPress: leave });
  const tryAgain: Row = { key: 'retry', label: 'Try again', onPress: retry(load) };
  let actions: BriefAction[] = [];
  switch (state.kind) {
    case 'ready': {
      // NAME-FALLBACK-M: the server greets with the saved name's first word; an address there gives way to ours.
      const told = state.brief.summary?.narrative ?? '';
      const named = /^\s*Good morning,?\s*(\S+?)[.?](?:\s|$)/.exec(told);
      const [said, rest] = splitGreeting(named && !firstNameOrNull(named[1], user?.email) ? told.slice(named[0].length) : told);
      greeting = said?.replace('Good morning', hello) ?? greeting;
      words = rest;
      actions = selectBriefActions(state.brief.summary?.action_items, { extras: briefHasExtras(state.brief.summary) });
      rows = [
        ...actions.map((a): Row => {
          const base = { key: a.kind, label: a.label };
          if (a.opens !== 'list' || !a.fold) {
            return { ...base, hint: a.opens === 'list' ? OPENS_LIST : OPENS, onPress: () => open(a), icon: 'chevron-forward' };
          }
          const shut = openKind !== a.kind;
          const fold = { kind: a.kind, items: a.items, open: !shut };
          return { ...base, hint: shut ? SHOWS : undefined, onPress: () => toggle(a.kind), icon: shut ? 'chevron-down' : 'chevron-up', fold };
        }),
        way('Thank you, Roman'),
      ];
      break;
    }
    case 'failed':
      words = 'Today\u2019s brief could not be prepared. Tap Prepare again to build it from the latest activity.';
      rows = [{ key: 'prepare', label: 'Prepare again', onPress: retry(regenerate) }, way('Continue')];
      break;
    case 'error':
      words = 'Today\u2019s brief could not load. Check the connection, then try again.';
      rows = [tryAgain, way('Continue')];
      break;
    case 'throttled':
      words = 'Today\u2019s brief was prepared several times this hour. It can be prepared again within the hour.';
      rows = [tryAgain, way('Continue')];
      break;
    case 'preparing':
      words = 'Today\u2019s brief is still being prepared. It appears here in a moment.';
      rows = state.polling ? [way('Continue')] : [tryAgain, way('Continue')];
      break;
    default:
      words = '';
      rows = [way('Continue')];
  }
  const folded = rows.some((r) => r.fold?.open);
  const split = folded && !one;
  const paras = [greeting, words, actions.length > 0 ? 'Where would you like to start?' : ''].filter(Boolean);
  const dots = state.kind === 'loading' || (state.kind === 'preparing' && state.polling);
  const rise = (start: number, dy: number, dur = 250) => {
    const range = { inputRange: CURVE.map(([x]) => start + x * dur), extrapolate: 'clamp' as const };
    return {
      opacity: t.interpolate({ ...range, outputRange: CURVE.map(([, y]) => y) }),
      transform: [{ translateY: t.interpolate({ ...range, outputRange: CURVE.map(([, y]) => dy * (1 - y)) }) }],
    };
  };
  const step = 700 / Math.max(paras.length, 1);
  // Its counts are those of the hour it was written, so the page says that hour (and that day, if it stays open overnight).
  const written = state.kind === 'ready' && state.brief.generated_at ? new Date(state.brief.generated_at) : null;
  const when = written ? [dateText(written, 'longDay'), timeText(written)] : [dateText(new Date(), 'longDay')];
  const wide = width >= 390;
  const gutter = wide ? 30 : 26;

  return (
    <View
      style={styles.root}
      onTouchStart={revealed ? undefined : finish}
      onAccessibilityEscape={leave}
      testID="brief-light"
    >
      {focused ? <StatusBar barStyle="light-content" /> : null}
      <BriefField lit={Animated.multiply(t.interpolate({ inputRange: [0, 300], outputRange: [0, 1], extrapolate: 'clamp' }), light)} still={still} />
      <Animated.ScrollView
        ref={pageRef}
        style={[styles.fill, { opacity: fade }]}
        scrollEnabled={one}
        contentContainerStyle={one ? null : styles.fill}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={(e) => (page.current.at = e.nativeEvent.contentOffset.y)}
        onLayout={({ nativeEvent: { layout } }) => setFit((f) => ({ ...f, room: layout.height }))}
        testID="brief-page"
      >
        <ScrollView
          scrollEnabled={!one}
          testID="brief-words"
          style={[styles.words, one && styles.whole, split && keep ? { height: Math.min(keep, fit.content || keep), flexShrink: 0 } : null]}
          contentContainerStyle={{ paddingTop: insets.top + (wide ? 60 : 40), paddingBottom: 8, paddingHorizontal: gutter }}
          showsVerticalScrollIndicator={false}
          // Read the size here, not inside setFit: a phone clears the event when this returns, and setFit may run later.
          onLayout={({ nativeEvent: { layout } }) => setFit((f) => ({ ...f, view: layout.height }))}
          onContentSizeChange={(_w, h) => setFit((f) => ({ ...f, content: h }))}
        >
          <Animated.View
            style={[styles.who, rise(0, 0, 300)]}
            accessible
            accessibilityLabel={['Roman', ...when].join(', ')}
            testID="brief-roman"
          >
            <View style={styles.halo}>
              <Svg width={112} height={112} style={styles.glow}>
                <Defs>
                  <RadialGradient id="halo" cx="50%" cy="50%" r="50%">
                    <Stop offset={0.5} stopColor={colors.romanAccent} stopOpacity={0.16} />
                    <Stop offset={0.86} stopColor={colors.romanAccent} stopOpacity={0} />
                  </RadialGradient>
                </Defs>
                <Circle cx={56} cy={56} r={56} fill="url(#halo)" />
              </Svg>
              <View style={styles.ring}>
                <RomanAvatar crop="neutral" size={50} />
              </View>
            </View>
            <View style={styles.whoText} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <Text style={styles.name}>Roman</Text>
              <Text style={styles.date}>{when.join(' \u00b7 ')}</Text>
            </View>
          </Animated.View>
          {paras.map((p, i) => (
            <Animated.View
              key={`${i}-${p.slice(0, 12)}`}
              style={[{ marginTop: i === 0 ? 24 : 14 }, rise(300 + i * step, 4)]}
              onLayout={i === 0 ? (e) => setKeep(e.nativeEvent.layout.y + e.nativeEvent.layout.height + 40) : undefined}
            >
              <Text
                ref={i === 0 ? greetingRef : undefined}
                style={styles.words24}
                accessibilityRole={i === 0 ? 'header' : undefined}
                testID={`brief-para-${i}`}
              >
                {p}
              </Text>
            </Animated.View>
          ))}
          {dots ? (
            <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="brief-dots">
              {[0, 1, 2].map((d) => <View key={d} style={styles.dot} />)}
            </View>
          ) : null}
        </ScrollView>
        {fit.content > fit.view + 1 ? (
          <Svg height={32} width="100%" style={styles.more} pointerEvents="none" testID="brief-more">
            <Defs>
              <LinearGradient id="more" x1="0" y1="0" x2="0" y2="1">
                <Stop offset={0} stopColor={colors.forest} stopOpacity={0} />
                <Stop offset={1} stopColor={colors.forest} stopOpacity={1} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height={32} fill="url(#more)" />
          </Svg>
        ) : null}
        <Animated.View
          style={[styles.rows, split ? styles.rowsOpen : null, rise(1000, 8, 300)]}
          onLayout={(e) => (page.current.rows = e.nativeEvent.layout.y)}
          pointerEvents={revealed ? 'auto' : 'none'}
        >
          <ScrollView
            ref={rowsRef}
            scrollEnabled={!one}
            style={[styles.rowsScroll, one && styles.whole]}
            onLayout={(e) => (rowsView.current = e.nativeEvent.layout.height)}
            onContentSizeChange={(_w, h) => {
              if (!folded) setFit((f) => ({ ...f, rows: h }));
            }}
            testID="brief-rows"
            contentContainerStyle={{ gap: 8, paddingBottom: Math.max(insets.bottom, 16) + 16, paddingHorizontal: gutter }}
            showsVerticalScrollIndicator={false}
          >
            {rows.map((row, i) => {
              const out = row.key === 'out';
              const n = row.fold?.items.length;
              const header = (
                <Pressable
                  key={row.key}
                  onPress={row.onPress}
                  accessibilityRole="button"
                  accessibilityLabel={n === undefined ? row.label : `${row.label}, ${n}`}
                  accessibilityHint={row.hint}
                  accessibilityState={row.fold ? { expanded: row.fold.open } : undefined}
                  style={({ pressed }) => [styles.row, out && styles.out, row.fold?.open && styles.inFold, pressed && styles.pressed]}
                  testID={`brief-row-${row.key}`}
                >
                  {out ? null : (
                    <Text style={styles.badge} maxFontSizeMultiplier={1} accessibilityElementsHidden importantForAccessibility="no">
                      {i + 1}
                    </Text>
                  )}
                  <Text style={[styles.label, out && styles.center]}>{row.label}</Text>
                  {n === undefined ? null : (
                    <Text style={styles.pill} maxFontSizeMultiplier={1.3} accessibilityElementsHidden importantForAccessibility="no">
                      {n}
                    </Text>
                  )}
                  {row.icon ? <Ionicons name={row.icon} size={18} color={DIM} /> : null}
                </Pressable>
              );
              if (!row.fold?.open) return header;
              const { kind, items } = row.fold;
              return (
                <View
                  key={row.key}
                  style={styles.fold}
                  onLayout={({ nativeEvent: { layout: l } }) => {
                    // Bring the whole fold into view, its top first when it is taller than the rows area.
                    if (one) {
                      const top = page.current.rows + l.y;
                      const from = page.current.at;
                      const to = Math.max(0, Math.min(Math.max(from, top + l.height + 8 - fit.room), top - insets.top - 8));
                      if (to !== from) pageRef.current?.scrollTo({ y: to, animated: !still });
                      return;
                    }
                    const y = Math.max(0, Math.min(l.y, l.y + l.height + 8 - rowsView.current));
                    rowsRef.current?.scrollTo({ y, animated: !still });
                  }}
                  testID={`brief-fold-${kind}`}
                >
                  {header}
                  {items.slice(0, 3).flatMap((item) => {
                    const target = actionTarget(item);
                    const name = briefFirstName(item.client_name) ? (item.client_name ?? '').trim() : null;
                    if (!target) return [];
                    const id = `${item.type}-${item.client_id}`;
                    const detail = name ? item.detail : undefined;
                    const go = tap(() => close(target));
                    return [<Sub key={id} personId={name ? item.client_id : undefined} label={name ?? item.detail} detail={detail} hint={OPENS} onPress={go} testID={`brief-fold-${id}`} />];
                  })}
                  <Sub
                    label={`See all ${items.length}`}
                    hint={OPENS_LIST}
                    onPress={tap(() => list(kind, items))}
                    all
                    testID={`brief-all-${kind}`}
                  />
                </View>
              );
            })}
          </ScrollView>
        </Animated.View>
      </Animated.ScrollView>
    </View>
  );
}

type SubProps = { personId?: string | null; label: string; detail?: string; hint: string; onPress: () => void; all?: boolean; testID: string };

/** One line inside an open fold: a client (name, detail) or "See all {n}". */
function Sub({ personId, label, detail, hint, onPress, all, testID }: SubProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      accessibilityHint={hint}
      style={({ pressed }) => [styles.sub, pressed && styles.pressed]}
      testID={testID}
    >
      <MonogramBadge personId={personId} name={label} tile={styles.subFace}>{null}</MonogramBadge>
      <View style={styles.subText}>
        <Text style={[styles.subName, all && styles.all]}>{label}</Text>
        {detail ? <Text style={styles.subDetail} numberOfLines={1}>{detail}</Text> : null}
      </View>
      <Ionicons name={all ? 'arrow-forward' : 'chevron-forward'} size={18} color={all ? LEAF : DIM} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#111612' },
  fill: { flex: 1 },
  words: { flexGrow: 0, flexShrink: 1 },
  /** Inside the one scroll nothing shrinks. */
  whole: { flexShrink: 0 },
  more: { marginTop: -32 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  whoText: { flexShrink: 1 },
  halo: { marginLeft: -4, borderRadius: radius.chip, borderWidth: 4, borderColor: 'rgba(201,169,97,0.14)' },
  glow: { position: 'absolute', left: -30, top: -30 },
  ring: { borderRadius: radius.chip, borderWidth: 1, borderColor: colors.romanAccent, overflow: 'hidden' },
  name: { fontFamily: 'Inter_500Medium', fontSize: 15, lineHeight: 20, color: BONE },
  date: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: 'rgba(251,247,240,0.82)' },
  words24: {
    fontFamily: 'CormorantGaramond_400Regular',
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: 0.3,
    color: BONE,
    fontVariant: ['lining-nums'],
  },
  dots: { flexDirection: 'row', gap: 6, marginTop: 18 },
  dot: { width: 7, height: 7, borderRadius: radius.chip, backgroundColor: 'rgba(251,247,240,0.7)' },
  rows: { marginTop: ROWS_GAP },
  rowsOpen: { flexShrink: 1 },
  rowsScroll: { flexGrow: 0, flexShrink: 1 },
  row: {
    minHeight: 54,
    borderRadius: radius.button,
    backgroundColor: 'rgba(16,30,21,0.86)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(251,247,240,0.09)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 15,
    paddingHorizontal: 14,
  },
  pressed: { backgroundColor: 'rgba(8,14,10,0.98)' },
  out: { backgroundColor: 'rgba(16,30,21,0.6)', borderColor: 'rgba(251,247,240,0.16)' },
  center: { textAlign: 'center' },
  inFold: { backgroundColor: 'transparent', borderWidth: 0, borderRadius: 0 },
  fold: {
    borderRadius: radius.card,
    backgroundColor: 'rgba(16,30,21,0.86)',
    borderWidth: 1,
    borderColor: 'rgba(201,169,97,0.38)',
    overflow: 'hidden',
  },
  sub: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    paddingLeft: 48,
    paddingRight: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(251,247,240,0.08)',
  },
  subFace: { position: 'absolute', left: 12, width: 28, height: 28, borderRadius: radius.chip }, // in the room left of the words
  subText: { flex: 1, minWidth: 0 },
  subName: { fontFamily: 'Inter_500Medium', fontSize: 15, lineHeight: 20, color: BONE },
  subDetail: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, color: brand[100] },
  all: { fontFamily: 'Inter_600SemiBold', color: LEAF },
  pill: {
    minWidth: 32,
    paddingHorizontal: 9,
    borderRadius: radius.button,
    overflow: 'hidden',
    backgroundColor: 'rgba(163,196,106,0.16)',
    color: LEAF,
    textAlign: 'center',
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    lineHeight: 24,
    fontVariant: ['tabular-nums'],
  },
  badge: {
    width: 22,
    height: 22,
    borderRadius: radius.control,
    overflow: 'hidden',
    backgroundColor: '#2A3D30',
    color: brand[100],
    textAlign: 'center',
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    lineHeight: 22,
  },
  label: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 22, letterSpacing: -0.1, color: BONE },
});
