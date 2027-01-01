/**
 * LINE-FRAME-M: the frame all "Line by line" pages stand in (SPEC.md): a top row 48 high with the workout's progress, a middle
 * of groups that share the room out, and one button 60 high at the foot. The page says what its lines are; sizes, gaps and
 * what gives way when space is short come from lineRules. The middle scrolls only when nothing else helps.
 *
 * The phone's text size is worked out in lineRules (some lines grow with it, some stop, some never do), so the Texts here
 * take their size as it is.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Animated, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions,
  type RefreshControlProps, type TextStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path } from 'react-native-svg';
import { useReducedMotion } from '../../../../hooks/useReducedMotion';
import { radius } from '../../../../theme/tokens';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import { KeyboardAvoidingView } from '../../../../ui/layout/KeyboardAvoidingView';
import { useScreenInsets } from '../../../../ui/layout/Screen';
import { useScreenAreaKeyboardOffset } from '../../../../ui/layout/ScreenArea';
import { MastheadBand, useCoachItalic } from '../../workouts/workoutStyleC';
import {
  BUTTON, FADE, GUTTER, READ_ALL, TOP_ROW, figureOf, fitButton, foot, interLine, leftEdge, lineColors, lookOf, serifLine, sizes, steps,
  type LineColors, type LinePageName, type LinePiece, type LineRow,
} from './lineRules';
import { lineWords } from './lineWords';

const SERIF = 'CormorantGaramond_500Medium';
const LIT = 'CormorantGaramond_600SemiBold';
/** Android cuts a text off at its box: this much of the air that `trim` takes away stays in it, as padding. */
const BOX = 1.211;
/** Between the button and the second one. */
const SECOND = 12;
/** Two taps on the button closer than this are one, also when the page changed under the finger: Send stands where the last Done stood. */
const ONE_TAP_MS = 500;
let tappedAt = 0;

/** One line, box or clip of a page. */
export interface LineDraw extends LinePiece {
  /** Quiet: the day's facts, the coach's name. */
  soft?: boolean;
  onPress?: () => void;
  /** What a screen reader says in place of the text. */
  spoken?: string;
  /** A large number that counts: what it says now, in the place and the size of `text`. */
  shown?: string;
  /** A large number that nobody knows yet: its place stays empty, only the unit is drawn. */
  blank?: boolean;
  /** Draws the piece itself (a clip, chips, numbers to tap), or puts something round what the frame drew (`drawn`). */
  draw?: (row: LineRow<LineDraw>, colors: LineColors, drawn: React.ReactElement | null) => React.ReactNode;
}
export interface LineButton {
  label: string;
  /** `outline` while something runs that may be stopped early; `fill`: the outline fills, its time is up. */
  look?: 'full' | 'outline' | 'fill';
  onPress: () => void;
  busy?: boolean;
  off?: boolean;
  spoken?: string;
}
export interface LinePageProps {
  /** Which page: it decides the gaps. */
  page: LinePageName;
  /** Start and Rest. */
  dark?: boolean;
  /** The icon at the right: the dots or a cross. `back`: an arrow at the left in place of the progress bar, and the dots. */
  top: 'back' | 'dots' | 'cross';
  onTop: () => void;
  onBack?: () => void;
  /** barParts of the workout. */
  bar?: readonly number[];
  button?: LineButton;
  /** A second way on, in outline under the button (FREE-WORKOUT). */
  second?: LineButton;
  /** "Finish" beside the dots: a workout that nothing plans ends when the client says so. */
  onFinish?: () => void;
  /** Takes the place of the middle that scrolls: a long list that scrolls by itself. */
  body?: React.ReactNode;
  /** From top to bottom: lines that belong together are one group. */
  groups?: ReadonlyArray<ReadonlyArray<LineDraw>>;
  /** The keyboard is up for a field of this page: the button stands 12 over it. */
  typing?: boolean;
  /** Drawn over the middle, and scrolls with it: a line beside a pair, the place a tour points at. */
  over?: (rows: ReadonlyArray<LineRow<LineDraw>>, colors: LineColors) => React.ReactNode;
  /** Pull down to read again. */
  refreshControl?: React.ReactElement<RefreshControlProps>;
  /** A page that is a list has this in place of groups; it scrolls. */
  children?: React.ReactNode;
  testID?: string;
}

/** The style of a line as lineRules measured it: its letters meet the margin and its box ends where they end. */
export function lineTextStyle(row: LineRow<LinePiece>, color: string, italic: TextStyle | null = null): TextStyle {
  const { size = 0, line = 0, top = 0, bottom = 0, left = 0, piece } = row;
  const kind = piece?.kind ?? 'label';
  if (kind === 'clip' || kind === 'box') return {};
  const [letters, spacing] = lookOf(kind);
  const inter = letters === 'inter';
  const air = inter ? 0 : Math.max(0, (BOX * size - line) / 2);
  const room = Math.ceil(air);
  // An iPhone does not put letters in the middle of a line that is lower than they are: they stand this much higher.
  const raised = Platform.OS === 'ios' ? air : 0;
  return {
    fontFamily: inter ? 'Inter_500Medium' : kind === 'lead' || kind === 'result' ? LIT : SERIF,
    fontSize: size,
    lineHeight: line,
    letterSpacing: spacing * size,
    color,
    ...(inter ? null : { fontVariant: letters === 'figures' ? ['lining-nums', 'tabular-nums'] : ['lining-nums'] }),
    ...(kind === 'coach' ? italic : null),
    paddingVertical: room,
    marginTop: top - room + raised,
    marginBottom: bottom - room - raised,
    marginLeft: left,
    // One line always: a hair too wide must not cost its end.
    ...(['time', 'lead', 'result', 'end'].includes(kind) ? { marginRight: -GUTTER / 2 } : null),
  };
}

function Icon({ name, color }: { name: 'back' | 'dots' | 'cross'; color: string }) {
  const line = { stroke: color, strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' } as const;
  return (
    <Svg width={22} height={22} viewBox="0 0 22 22">
      {name === 'dots' ? [3, 11, 19.5].map((x) => <Circle key={x} cx={x} cy={11} r={2} fill={color} />)
        : <Path d={name === 'cross' ? 'M5 4l13.5 13.5M18.5 4L5 17.5' : 'M10 3.5L2.5 11l7.5 7.5'} {...line} />}
    </Svg>
  );
}

const pressed = ({ pressed: down }: { pressed: boolean }) => (down ? styles.pressed : null);

function TopIcon({ name, onPress, color, right = false }: { name: 'back' | 'dots' | 'cross'; onPress?: () => void; color: string; right?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={{ back: lineWords.back, dots: lineWords.more, cross: lineWords.close }[name]}
      testID={`line-${name}`}
      style={(state) => [styles.icon, right && styles.iconRight, pressed(state)]}
    >
      <Icon name={name} color={color} />
    </Pressable>
  );
}

/** How far the workout is: no words, one part for each exercise. */
function Bar({ parts, colors, room }: { parts: readonly number[]; colors: LineColors; room: number }) {
  const done = parts.length ? parts.reduce((sum, part) => sum + part, 0) / parts.length : 0;
  return (
    <View
      style={[styles.bar, { gap: Math.min(5, room / parts.length / 2) }]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={lineWords.progress}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(done * 100) }}
      testID="line-bar"
    >
      {parts.map((part, i) => (
        <View key={i} style={[styles.part, { backgroundColor: colors.track }]}>
          <View style={[styles.partDone, { backgroundColor: colors.fill, width: `${part * 100}%` }]} />
        </View>
      ))}
    </View>
  );
}

function BigButton({ label, look = 'full', onPress, busy = false, off = false, spoken, colors, col, scale, testID = 'line-button' }: LineButton & { colors: LineColors; col: number; scale: number; testID?: string }) {
  const size = fitButton(label, sizes(col + 2 * GUTTER, 0, scale).button, col);
  const outline = look === 'outline';
  const still = useReducedMotion();
  const full = useRef(new Animated.Value(outline ? 0 : 1)).current;
  useEffect(() => {
    if (look === 'fill' && !still) Animated.timing(full, { toValue: 1, duration: 250, useNativeDriver: true }).start();
    else full.setValue(outline ? 0 : 1);
  }, [look, outline, still, full]);
  const inert = off || busy;
  return (
    <Pressable
      onPress={() => {
        const now = Date.now();
        if (Math.abs(now - tappedAt) < ONE_TAP_MS) return; // a phone clock set back does not hold the button
        tappedAt = now;
        void HapticService.softImpact();
        onPress();
      }}
      disabled={inert}
      accessibilityRole="button"
      accessibilityLabel={spoken ?? label}
      accessibilityState={{ disabled: inert, busy }}
      testID={testID}
      style={(state) => [styles.button, pressed(state)]}
    >
      {look === 'full' ? null : <View testID="line-edge" style={[styles.filled, styles.edge, { borderColor: colors.edge }]} />}
      <Animated.View testID="line-fill" style={[styles.filled, { backgroundColor: off ? colors.track : colors.button, opacity: full }]} />
      {busy ? <ActivityIndicator color={outline ? colors.ink : colors.onButton} /> : (
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          style={{ fontFamily: 'Inter_600SemiBold', fontSize: size, lineHeight: interLine(size), color: off ? colors.soft : outline ? colors.ink : colors.onButton }}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

/** A large number with its unit beside it, both on one foot (no clip: the numbers take its place). */
function Figure({ row, unitSize, color }: { row: LineRow<LineDraw>; unitSize: number; color: string }) {
  const { size = 0, height } = row;
  // One that counts stands where a 0 does, from the first second to the last: none of its figures passes the margin.
  const left = row.piece?.shown ? leftEdge('0', size) : row.left;
  const [figure, unit] = figureOf(row.piece?.shown ?? row.text ?? '');
  // The foot of the letters stands .6435 of the figure's size under the top of its box.
  const base = (s: number) => (serifLine(s) - BOX * s) / 2 + 0.924 * s;
  const at = (s: number): TextStyle => ({ fontSize: s, lineHeight: serifLine(s), marginTop: 0.6435 * size - base(s), color });
  return (
    <View style={[styles.figure, { height }]}>
      <Text allowFontScaling={false} numberOfLines={1} style={[styles.figureText, at(size), { marginLeft: left, letterSpacing: -0.02 * size, fontVariant: ['lining-nums', 'tabular-nums'] }, row.piece?.blank && styles.unseen]}>{figure}</Text>
      {unit ? <Text allowFontScaling={false} numberOfLines={1} style={[styles.figureText, at(unitSize), { marginLeft: 12 - 0.02 * size, letterSpacing: -0.012 * unitSize }]}>{unit}</Text> : null}
    </View>
  );
}

export function LinePage({ page, dark = false, top, onTop, onBack, bar, button, second, onFinish, body, groups, typing = false, over, refreshControl, children, testID }: LinePageProps): React.ReactElement {
  const { width: W, height: H, fontScale } = useWindowDimensions();
  const scale = fontScale || 1;
  const insets = useScreenInsets();
  const keyboardOffset = useScreenAreaKeyboardOffset();
  const colors = lineColors[dark ? 'dark' : 'light'];
  const s = sizes(W, H, scale);
  const under = foot(insets.bottom, typing);
  // How high the middle is: worked out for the first picture, then as the phone laid it out (the band without a signal, the keyboard).
  const [laid, setLaid] = useState<number | null>(null);
  const room = laid ?? H - insets.top - TOP_ROW - (button ? BUTTON + under : 0) - (second ? BUTTON + SECOND : 0);
  // A coach's note that was cut: a tap opens it, a second one closes it. Another note begins closed.
  const [opened, setOpened] = useState<string | null>(null);
  const italic = StyleSheet.flatten(useCoachItalic('CormorantGaramond_500Medium_Italic')) ?? null;
  const note = groups?.flat().find((piece) => piece.kind === 'coach')?.text;
  const { rows } = steps<LineDraw>({ page, groups: groups ?? [], typing, W, H, room, scale, italic: !!italic, whole: note !== undefined && opened === note });
  // A pair has no room for it (lineRules): the name of the exercise says it, and a tap there opens and closes it.
  const away = note !== undefined && !typing && !rows.some(({ piece }) => piece?.kind === 'coach');
  const byName = page === 'pair' && !typing && note !== undefined && (away || opened === note);
  // What a phone drew is taller than the room: the foot of the page fades, so it is plain there is more.
  const [content, setContent] = useState(0);
  const tall = groups ? rows.reduce((sum, row) => sum + row.height, 0) : content;
  const more = Math.max(tall, content) > room + 1;
  const scroll = useRef<ScrollView>(null);
  useEffect(() => { if (typing) scroll.current?.scrollToEnd({ animated: false }); }, [typing, room, tall]);

  const draw = (row: LineRow<LineDraw>) => {
    const { piece } = row;
    // From its least height it grows to the counted one, and shares what a phone's own letters leave or take. (Not by flexBasis:
    // a phone passes over it in what scrolls.)
    const grows = { height: row.min, flexGrow: 1000 * (row.height - row.min) + row.grow, maxHeight: Number.isFinite(row.max) ? row.max : undefined };
    if (!piece) return <View key={row.key} style={grows} />;
    const { kind, draw: own } = piece;
    if (kind === 'clip') {
      return (
        <View key={row.key} testID="line-clip" style={[styles.clip, grows, { backgroundColor: colors.panel }]}>
          <View style={[styles.film, { width: row.film ?? s.col }]}>{own?.(row, colors, null)}</View>
        </View>
      );
    }
    if (kind === 'box') return <View key={row.key}>{own?.(row, colors, null)}</View>;
    if (kind === 'figure') {
      const figure = <Figure row={row} unitSize={s.name} color={colors.ink} />;
      return <React.Fragment key={row.key}>{own ? own(row, colors, figure) : figure}</React.Fragment>;
    }
    const wasCut = kind === 'coach' && row.text !== piece.text;
    const readAll = wasCut && !!row.text?.endsWith(READ_ALL);
    const opens = wasCut || (kind === 'coach' && opened === piece.text) ? piece.text : kind === 'name' && byName ? note : undefined;
    const onPress = piece.onPress ?? (opens === undefined ? undefined : () => setOpened(opened === opens ? null : opens));
    const spoken = piece.spoken ?? (kind === 'name' && away ? `${piece.text}. ${note}` : piece.text);
    // On more than one line a phone turns a name at its hyphen ("Push-", "up"). This one looks the same and holds the word.
    // (Not in a note: running words may turn there.)
    const held = kind !== 'coach' && (row.lines ?? 1) > 1 ? row.text?.replace(/(\p{L})-(?=\p{L})/gu, '$1\u2011') : row.text;
    const color = kind === 'then' ? colors.pale : kind === 'last' || piece.soft ? colors.soft : colors.ink;
    const text = (
      <Text
        allowFontScaling={false}
        numberOfLines={['time', 'lead', 'result', 'end'].includes(kind) ? 1 : undefined}
        style={lineTextStyle(row, color, italic)}
        accessibilityLabel={onPress ? undefined : piece.spoken ?? (held === row.text ? undefined : row.text)}
        accessibilityRole={kind === 'title' || kind === 'end' || kind === 'name' ? 'header' : undefined}
        // Lines of nearly one length, as drawn.
        textBreakStrategy="balanced"
        lineBreakStrategyIOS="push-out"
      >
        {readAll ? <>{row.text?.slice(0, -READ_ALL.length)}<Text style={styles.link}>{READ_ALL}</Text></> : held}
      </Text>
    );
    // A line is a tap area of 48 at least; the words do not move for it. "Last time" changes numbers: only its words take a tap,
    // not the empty room beside them.
    const slop = Math.max(0, Math.ceil((48 - row.height) / 2));
    const drawn = onPress ? (
      <Pressable onPress={onPress} hitSlop={{ top: slop, bottom: slop }} accessibilityRole="button" accessibilityLabel={spoken} testID={`line-${kind}`} style={(state) => [kind === 'last' && styles.words, pressed(state)]}>{text}</Pressable>
    ) : text;
    return <React.Fragment key={row.key}>{own ? own(row, colors, drawn) : drawn}</React.Fragment>;
  };

  return (
    <View style={[styles.page, { backgroundColor: colors.page }]} testID={testID}>
      {dark ? <MastheadBand color={colors.page} /> : null}
      <KeyboardAvoidingView style={[styles.fill, { paddingTop: insets.top }]} keyboardVerticalOffset={keyboardOffset}>
        <View style={styles.top} testID="line-top">
          {top === 'back' ? <TopIcon name="back" onPress={onBack} color={colors.soft} /> : bar ? <Bar parts={bar} colors={colors} room={s.col - TOP_ROW - 8} /> : null}
          {onFinish ? (
            <Pressable onPress={onFinish} accessibilityRole="button" accessibilityLabel={lineWords.finish} testID="line-finish-top" style={(state) => [styles.finish, pressed(state)]}>
              <Text allowFontScaling={false} style={{ fontFamily: 'Inter_600SemiBold', fontSize: s.label, lineHeight: interLine(s.label), color: colors.ink }}>{lineWords.finishTop}</Text>
            </Pressable>
          ) : null}
          <TopIcon name={top === 'cross' ? 'cross' : 'dots'} onPress={onTop} color={colors.soft} right />
        </View>
        {body ? <View style={styles.middle}>{body}</View> : <View style={styles.middle}>
          <ScrollView
            ref={scroll}
            style={styles.fill}
            contentContainerStyle={styles.content}
            onLayout={(e) => setLaid(e.nativeEvent.layout.height)}
            onContentSizeChange={(_width, height) => setContent(height)}
            alwaysBounceVertical={!!refreshControl}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            refreshControl={refreshControl}
            testID="line-middle"
          >
            {groups ? rows.map(draw) : children}
            {over ? <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>{over(rows, colors)}</View> : null}
          </ScrollView>
          {more ? <LinearGradient testID="line-fade" pointerEvents="none" colors={[`${colors.page}00`, colors.page]} style={styles.fade} /> : null}
        </View>}
        {button ? (
          <View style={[styles.foot, { paddingBottom: under }]}>
            <BigButton {...button} colors={colors} col={s.col} scale={scale} />
            {second ? <View style={styles.second}><BigButton {...second} look="outline" testID="line-second" colors={colors} col={s.col} scale={scale} /></View> : null}
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  fill: { flex: 1 },
  pressed: { opacity: 0.6 },
  words: { alignSelf: 'flex-start' },
  link: { textDecorationLine: 'underline' },
  top: { height: TOP_ROW, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: GUTTER },
  finish: { height: TOP_ROW, justifyContent: 'center', paddingLeft: 8 },
  icon: { width: TOP_ROW, height: TOP_ROW, justifyContent: 'center' },
  iconRight: { alignItems: 'flex-end', marginLeft: 'auto' },
  bar: { flex: 1, flexDirection: 'row' },
  part: { flex: 1, height: 4, borderRadius: 2, overflow: 'hidden' },
  partDone: { height: 4, borderRadius: 2 },
  middle: { flex: 1, minHeight: 0 },
  content: { paddingHorizontal: GUTTER, flexGrow: 1 },
  clip: { borderRadius: radius.card, overflow: 'hidden', alignItems: 'center' },
  film: { flex: 1 },
  figure: { flexDirection: 'row', alignItems: 'flex-start' },
  figureText: { fontFamily: SERIF },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: FADE },
  foot: { paddingHorizontal: GUTTER },
  second: { marginTop: SECOND },
  unseen: { opacity: 0 },
  button: { height: BUTTON, paddingHorizontal: 20, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  filled: { ...StyleSheet.absoluteFill },
  edge: { borderWidth: 1, borderRadius: radius.chip },
});
