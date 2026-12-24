/**
 * COACH-DAY-M: the tab Day of the coach's Calendar (sheet 42b): the hours of one day down the left, the ground they lie
 * on (open, a break, time off), the sessions laid over it as blocks and the line of now. It draws what calendarDay.ts
 * works out. What a press does and the card it opens are the week's own, handed in by WeekPage.tsx (`acts`).
 */
import React, { useRef, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { CoachingSession } from '../../../api/schedulingApi';
import { gold, layout, radius, spacing, typography, voiceFaces } from '../../../theme/tokens';
import { useTheme } from '../../../theme/ThemeProvider';
import { mealStyles } from '../meals/mealUi';
import { CalendarTop } from './CalendarTop';
import { PressRow, drawn, type PressRowProps } from './CalendarTimeline';
import { WhiteCard, cardStyles } from './RequestCard';
import { GAP, LEFT, blockWords, dayTitle, fitWords, inLines, layDay, rangeOf, timeOff, wide, type DayFacts, type Field, type Laid } from './calendarDay';
import { clock, dayName, spoken, type Placed } from './calendarWeek';

/** The day in the serif and one line of facts; without `facts` the line keeps its room, so that nothing moves when they come. */
export function DayTop({ day, facts }: { day: Date; facts: string[] | null }) {
  const { width, fontScale } = useWindowDimensions();
  return (
    <View style={styles.top}>
      <CalendarTop title={dayTitle(day)} letter={20} line={facts ? inLines(facts, 14 * fontScale, width - 2 * layout.gutter) : ' '}><View /></CalendarTop>
    </View>
  );
}

/** What a press on a session does, its second button, what stands under it, and when a refusal that is still to be read there was heard. */
export type Acts = PressRowProps & { action?: React.ReactNode; answer?: string; refused?: number };

export interface DayPageProps {
  d: DayFacts;
  now: Date;
  /** The next session of today, and the one block in forest: the one under way, else the next. */
  next?: string;
  forest?: string;
  /** The session that was cancelled here, or that a new answer no longer has while its card stands open. */
  out: string | null;
  nameOf: (s: CoachingSession) => string;
  acts: (p: Placed) => Acts;
  /** Brings a place into sight; 'middle': no lower than the middle of the page, as it opens. */
  show: (place: View, how?: boolean | 'middle') => void;
}

export function DayPage(props: DayPageProps) {
  const { semanticColors: sc } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const { d } = props;
  const name = dayName(d.day);
  const off = d.off && timeOff(d.off.note);
  const room = width - 2 * layout.gutter - 2 * LEFT;
  if (!d.hours) {
    if (d.over) return <Text style={[typography.body, cardStyles.grey]}>{`No sessions on ${name}.`}</Text>;
    return (
      <WhiteCard style={styles.calm}>
        <Ionicons name="sunny-outline" size={24} color={sc.accentText} />
        <View style={mealStyles.fill}>
          <Text style={[mealStyles.cardTitle, styles.calmTitle, { color: sc.textPrimary }]}>{off ? inLines(off, 24 * fontScale, room - 40) : `No hours on ${name}`}</Text>
          <Text style={[typography.bodySmall, cardStyles.grey]}>{off ? `All day. ${CLOSED}` : CLOSED}</Text>
        </View>
      </WhiteCard>
    );
  }
  return (
    <>
      {off ? <View style={[styles.allDay, { backgroundColor: sc.data.trackLight }]}><Text style={[styles.words, cardStyles.grey]}>{inLines([...off, 'all day'], 14 * fontScale, room)}</Text></View> : null}
      {d.full ? <View style={styles.full}><View style={[styles.gold, { backgroundColor: gold[400] }]} /><Text style={[styles.words, mealStyles.fill, cardStyles.grey]}>{CLOSED}</Text></View> : null}
      <DayGrid key={+d.day} {...props} />
    </>
  );
}
const CLOSED = 'Clients cannot book this day.';

/** Everything in it stands by its hour, on a place of its own; only the opened card takes room, so that the grid holds it whole. */
function DayGrid({ d, now, next, forest, out, nameOf, acts, show }: DayPageProps) {
  const { semanticColors: sc } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const room = width - 2 * layout.gutter;
  const { k, c, col, y, hours, fields, blocks, height } = layDay(d, room, fontScale);
  const left = col + 3;
  // The page opens on its place once for each day, never by itself after that.
  const [opens] = useState(d.opens);
  const opened = useRef(false);
  const start = useRef<View>(null);
  const card = useRef<View>(null);
  // One card at a time: that of the open block or of an answer, else the refusal heard last. A refusal stands until
  // something is tapped, so that it does not lie over the next hours for good; its own block's card still says it.
  type Card = { p: Placed; top: number; act: Acts; rank: number };
  let under: Card | null = null;
  const [read, setRead] = useState<string[]>([]);
  const refusal = (p: Placed, act: Acts) => `${p.s.id} ${act.refused}`;

  const ground = ({ p, top, height: tall, words, under: below, lines, pad }: Field) => {
    if (p.kind === 'break' || p.kind === 'outside') return <Text key={`${p.kind} ${p.from}`} maxFontSizeMultiplier={2} numberOfLines={1} style={[styles.at, styles.hour, { left: left + LEFT, top: top + pad, color: sc.textMuted, backgroundColor: sc.bgPrimary }]}>{words[0]}</Text>;
    const open = p.kind === 'open';
    return (
      <View key={`${p.kind} ${p.from}`} accessible accessibilityLabel={spoken(...(open ? ['Open'] : timeOff(p.note)), rangeOf(p))} testID={`calendar-field-${p.kind}`}
        style={[styles.at, styles.box, below ? null : styles.row, { left, top: top + 1.5, height: Math.max(0, tall - 2), paddingTop: pad }, open ? { borderWidth: 1, borderColor: sc.surface.sageLine, paddingLeft: LEFT - 1 } : { backgroundColor: sc.data.trackLight, paddingLeft: LEFT }]}>
        {words[0] ? <Text maxFontSizeMultiplier={2} numberOfLines={lines} style={[styles.words, open ? [styles.bold, { color: sc.accentText }] : cardStyles.grey]}>{words[0]}</Text> : null}
        {words[1] ? <Text maxFontSizeMultiplier={2} numberOfLines={1} style={[styles.small, cardStyles.grey, below ? null : styles.words, styles.range]}>{words[1]}</Text> : null}
      </View>
    );
  };

  const block = (b: Laid) => {
    const { p } = b;
    const { id } = p.s;
    const act = acts(p);
    const { answer, action, below, refused, onGrow: _grow, onPress, ...press } = act;
    const gone = id === out;
    const words = blockWords(p, nameOf(p.s), id === next, now, gone);
    const wideAs = (room - left - (b.cols - 1) * GAP) / b.cols;
    const tall = b.tall * k;
    const shown = fitWords(words, wideAs, tall, k, b.cols > 1, action ? wide('Mark done', 14 * fontScale) * 1.01 : 0);
    const dark = id === forest && !gone;
    const asks = p.is === 'request';
    const coming = !gone && (p.is === 'coming' || p.is === 'now');
    const ink = dark ? sc.textOnAccent : gone || p.is === 'done' || p.is === 'missed' ? cardStyles.grey.color : sc.textPrimary;
    const second = { color: dark ? sc.textOnMastheadMuted : asks ? sc.data.peakInk : cardStyles.grey.color };
    const pad = Math.max(0, Math.min(tall >= 60 * k ? 6 : Infinity, (tall - 2 - (20 + (shown.line ? 18 * shown.lines : 0)) * k) / 2));
    const middle = 1.5 + pad + 10 * k; // of the first line; "Mark done" stands about it and takes the finger as far down as the block's own press area
    const reach = Math.max(22, 2 * (layout.touchMin - middle) - 22);
    const rank = answer || press.expanded ? Infinity : below && refused && !read.includes(refusal(p, act)) ? refused : 0;
    if (rank > (under?.rank ?? 0)) under = { p, top: y(b.from) + tall + 8.5, act, rank };
    const tap = onPress && (() => { if (under?.act.refused) setRead([...read, refusal(under.p, under.act)]); onPress(); });
    return (
      <View key={id} style={[styles.at, styles.over, { left: left + b.col * (wideAs + GAP), top: y(b.from), width: wideAs }]}>
        <View {...drawn} testID={`calendar-card-${id}`} style={[styles.at, styles.box, { left: 0, top: 1.5, height: tall - 2, borderWidth: asks ? 1.5 : 1,
          backgroundColor: dark ? sc.accent : asks || coming ? sc.bgSurface : sc.bgPrimary, borderColor: dark ? sc.accent : asks ? sc.data.peakInk : sc.border }]}>
          {coming && !dark ? <View style={[styles.edge, { backgroundColor: sc.accent }]} /> : null}
        </View>
        <PressRow {...press} onPress={tap} label={answer ? spoken(words.label, answer) : words.label} style={[styles.press, { height: b.press * k }]}>
          <View {...drawn} style={{ paddingTop: 1.5 + pad, paddingLeft: LEFT, paddingRight: 11 }}>
            <View style={styles.pair}>
              <Text maxFontSizeMultiplier={2} numberOfLines={1} style={[styles.title, { color: ink }]}>{shown.title}</Text>
              {shown.right && !action ? <Text maxFontSizeMultiplier={2} numberOfLines={1} style={[styles.small, styles.right, asks && styles.bold, second]}>{words.right}</Text> : null}
            </View>
            {shown.line ? <Text maxFontSizeMultiplier={2} numberOfLines={shown.lines} style={[styles.small, asks && styles.bold, second]}>{shown.line}</Text> : null}
          </View>
          {action && shown.right ? <View style={[styles.done, { top: middle - reach / 2, height: reach }]}>{action}</View> : null}
        </PressRow>
      </View>
    );
  };

  const inOrder = [
    ...(d.now === null ? [] : [{ at: d.now, part: (
      <View key="now" accessible accessibilityLabel={spoken('Now', clock(now))} pointerEvents="none" testID="calendar-now" style={[styles.at, styles.now, { top: y(d.now) - 8 * c, height: 16 * c }]}>
        <Text maxFontSizeMultiplier={1.3} style={[styles.hour, styles.bold, { width: col - 12, color: sc.accentText }]}>{clock(now).slice(0, -3)}</Text>
        <View style={[styles.at, styles.line, { left: col - 4, top: 8 * c - 1, height: 2, backgroundColor: sc.accent }]} />
        <View style={[styles.at, styles.dot, { left: col - 8, top: 8 * c - 5, backgroundColor: sc.accent }]} />
      </View>
    ) }]),
    ...fields.map((f) => ({ at: f.p.from, part: ground(f) })),
    ...blocks.map((b) => ({ at: b.from, part: block(b) })),
  ].sort((a, b) => a.at - b.at);
  // `block` has filled it; TypeScript does not follow a callback.
  const open = under as Card | null;
  return (
    <View style={{ minHeight: height }} testID="calendar-grid">
      {hours.map((h) => (
        <View key={h.y} {...drawn} style={[styles.at, styles.now, { top: h.y - 8 * c, height: 16 * c }]}>
          {h.word ? <Text maxFontSizeMultiplier={1.3} style={[styles.hour, cardStyles.grey, { width: col - 8 }]}>{h.word}</Text> : null}
          {h.line ? <View style={[styles.at, styles.line, { left: col, top: 8 * c, height: 1, backgroundColor: h.line === 'soft' ? sc.data.trackLight : sc.border }]} /> : null}
        </View>
      ))}
      {opens === null ? null : (
        <View ref={start} collapsable={false} pointerEvents="none" testID="calendar-opens" style={[styles.at, styles.opens, { top: y(opens) }]}
          onLayout={() => { if (!opened.current && start.current) { opened.current = true; show(start.current, 'middle'); } }} />
      )}
      {inOrder.map((one) => one.part)}
      {open ? (
        <View key={open.p.s.id} ref={card} testID="calendar-day-answer" onLayout={() => { if (card.current) open.act.onGrow?.(card.current); }}
          style={[styles.card, { marginTop: open.top, backgroundColor: sc.bgPrimary }]}>
          {open.act.answer ? <WhiteCard><Text {...drawn} style={[typography.bodySmall, cardStyles.grey]}>{open.act.answer}</Text></WhiteCard> : null}
          {!open.act.below ? null : !open.act.expanded ? <WhiteCard style={styles.refusal}>{open.act.below}</WhiteCard>
            : <View style={styles.opened}><View style={styles.trim}>{open.act.below}</View></View>}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { marginBottom: -radius.sheet }, // the pinned days lie over its round foot; its empty part gives the last line its room
  calm: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xs },
  calmTitle: { fontSize: 24, lineHeight: 30, fontVariant: ['lining-nums'] },
  allDay: { borderRadius: radius.button, paddingVertical: spacing.sm, paddingHorizontal: LEFT },
  full: { flexDirection: 'row', gap: 10 },
  gold: { width: spacing.xs, borderRadius: radius.chip },
  words: { ...typography.bodySmall, lineHeight: 20 },
  small: { ...typography.bodySmall, fontSize: 13, lineHeight: 18 },
  title: { ...typography.bodyMd, fontSize: 15, lineHeight: 20, letterSpacing: -0.1, flexShrink: 1 },
  hour: { ...typography.bodySmall, fontSize: 12, lineHeight: 16, textAlign: 'right' },
  bold: { fontFamily: voiceFaces.semibold, fontWeight: '600' },
  at: { position: 'absolute' },
  now: { left: 0, right: 0, zIndex: 1 },
  over: { zIndex: 2 },
  card: { zIndex: 3, gap: spacing.sm, borderRadius: radius.card }, // its ground ends with the cards, so no word stands between two of them
  // What stands under a row of the week ends in room for the next row; over the hours it does not.
  refusal: { paddingBottom: 0 },
  opened: { overflow: 'hidden', borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
  trim: { marginBottom: -spacing.lg },
  opens: { left: 0, width: 1, height: 1 },
  line: { right: 0 },
  dot: { width: 10, height: 10, borderRadius: radius.chip },
  box: { right: 0, borderRadius: radius.button, overflow: 'hidden' },
  edge: { position: 'absolute', left: 0, top: 0, bottom: 0, width: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  range: { fontSize: 13 },
  press: { overflow: 'hidden' }, // so that "Mark done" takes no press outside the block's own
  pair: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  right: { lineHeight: 20 },
  done: { position: 'absolute', right: 11, flexDirection: 'row' },
});
