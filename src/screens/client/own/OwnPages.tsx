/**
 * OWN-WORKOUT-M: the pages of an own workout, as the coach's "Line by line" pages look, one thing on each. They draw what is open
 * (ownSteps) and say what was tapped; who keeps it and saves it is OwnWorkoutScreen. A button that would write nothing is not there.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { PhysicianStart } from '../../../components/workout/PhysicianStart';
import type { PhysicianOk } from '../../../hooks/usePhysicianOk';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../../components/HapticPressable';
import { radius } from '../../../theme/tokens';
import { addDays } from '../../../utils/date';
import { clockFace, farText, fromMeters, longText, placesOf, runKind, toMeters, unitFor, unitWord as farWord, type UnitSystem } from '../../../utils/run/runLog';
import { offered, ranFor, type Asked, type OpenOwn } from '../../../utils/own/ownSteps';
import { KNOWN, byExercise, longDay, mostDone, nearDay, sameExercise, saidOf, takesWeight, unitOf, unitWord, type Past } from '../../../utils/own/ownWorkout';
import { PICKER_ROWS, exerciseByName, pickExercises } from '../../../utils/workout/exerciseSearch';
import { instantDay } from '../../../utils/workout/workoutDay';
import type { LineButton } from '../active-workout/line/LinePage';
import { inter, serif } from '../active-workout/line/LineRows';
import { lineColors } from '../active-workout/line/lineRules';
import { BigNumber, Chip, Question, Quiet, RunFrame, styles as frame, useRoom, useRunSizes } from '../run/RunFrame';
import { Link, Name, Outline, Plain, Said } from './OwnParts';
import { ownWords as w } from './ownWords';

const c = lineColors.light;
const dark = lineColors.dark;
const big = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export interface OwnPageProps {
  o: OpenOwn;
  system: UnitSystem;
  past: readonly Past[];
  onBack: () => void;
  onLeave: () => void;
  onPick: (x: string) => void;
  onAgain: () => void;
  onOther: () => void;
  /** With the number that is typed already. */ onFinish: (typed?: number) => void;
  onOnlyTime: () => void;
  onDays: () => void;
  onDay: (day: string) => void;
  /** The answer to what is asked; null: not counted, not known, no weight. */ onNumber: (value: number | null) => void;
  onRemove: () => void;
  onWeight: () => void;
  onHold: (what: 'open' | 'start' | 'stop') => void;
  onFix: (what: Asked, i?: number) => void;
}
const end = ({ w: { live } }: OpenOwn) => (live ? w.finish : w.all);

/** The same exercise once more, those of the last time, then what this client does most and what most people know. */
export function PickPage({ o, past, system, onBack, onPick, onFinish, onOnlyTime, onDays }: OwnPageProps): React.ReactElement {
  const { grow, small, label } = useRunSizes();
  const [typed, setTyped] = useState('');
  const today = instantDay(Date.now());
  const { rounds, live, day } = o.w;
  const own = byExercise(rounds);
  const rows = useMemo(() => [
    ...PICKER_ROWS, ...byExercise(past.flatMap((one) => one.rounds)).filter(({ x }) => !exerciseByName(PICKER_ROWS, x)).map(({ x }) => ({ id: `own:${x}`, name: x, equipment: '', muscle: 'full body' })),
  ], [past]);
  const isIn = (names: readonly string[], x: string) => names.some((one) => sameExercise(one, x));
  const before = (x: string) => past.map((one) => [one, one.rounds.flatMap((r, i) => (sameExercise(r.x, x) ? [i] : []))] as const).find(([, at]) => at.length);
  const then = (x: string) => { const [one, at] = before(x) ?? []; return one && at ? saidOf(one.rounds, at, system) : ''; };
  const soFar = (x: string) => saidOf(rounds, own.find((one) => sameExercise(one.x, x))?.at ?? [0], system);
  const item = (x: string, under = '') => (
    <HapticPressable
      key={x} intent="light" onPress={() => onPick(x)} accessibilityRole="button" accessibilityLabel={[x, under].filter(Boolean).join('. ')} testID={`own-pick-${x}`}
      style={({ pressed }: { pressed: boolean }) => [local.item, pressed && frame.pressed]}
    >
      <Text allowFontScaling={false} style={serif(Math.round(30 * grow), c.ink, 1.18)}>{x}</Text>
      {under ? <Text allowFontScaling={false} style={inter(small, c.soft)}>{big(under)}</Text> : null}
    </HapticPressable>
  );
  const part = (title: string, names: readonly string[], under: (x: string) => string) => (names.length ? (
    <View key={title}>
      {title ? <Text allowFontScaling={false} style={[inter(small - 1, c.soft), local.part]}>{title}</Text> : null}
      {names.map((x) => item(x, under(x)))}
    </View>
  ) : null);
  const search = typed.trim().replace(/\s+/g, ' ');
  let list: React.ReactNode;
  if (search) {
    const found = pickExercises(rows, search, 'All').slice(0, 40).map(({ name }) => name);
    const name = search.slice(0, 60).replace(/(^|\s)\S/g, (one) => one.toUpperCase());
    list = found.length ? found.map((x) => item(x, own.some((one) => sameExercise(one.x, x)) ? w.soFar(soFar(x)) : then(x) ? w.last(then(x)) : '')) : item(name, w.notListed);
  } else {
    const now = own.map(({ x }) => x);
    const last = byExercise(o.left.length ? o.left : past.find((one) => one.rounds.length)?.rounds ?? []).map(({ x }) => x).filter((x) => !isIn(now, x));
    const most = mostDone(past).filter((x) => !isIn([...now, ...last], x));
    const more = [...most, ...KNOWN.filter((x) => !isIn([...now, ...last, ...most], x))];
    list = [part(w.onceMore, now, (x) => w.soFar(soFar(x))), part(w.lastTime, last, then), part(now.length || last.length ? w.other : '', more, then)];
  }
  const title = live ? (own.length ? w.next : w.first) : own.length ? w.else : w.did;
  return (
    <RunFrame
      testID="own-pick" onBack={onBack}
      head={(
        <>
          {live || o.adding ? null : <Link words={longDay(day)} spoken={`${longDay(day)}. Change`} onPress={onDays} testID="own-day" />}
          <Question text={title} style={local.question} />
          <View style={local.search}>
            <Ionicons name="search" size={20} color={c.soft} />
            <TextInput
              value={typed} onChangeText={setTyped} placeholder={w.search} placeholderTextColor={c.soft} accessibilityLabel={w.search} testID="own-search" autoCorrect={false} returnKeyType="search"
              allowFontScaling={false} selectionColor={c.mark} cursorColor={c.fill} style={[frame.fill, inter(label), local.field]}
            />
          </View>
        </>
      )}
      after={own.length ? <Plain words={end(o)} onPress={() => onFinish()} testID="own-finish" /> : o.left.length ? null : <Plain words={w.onlyTime} onPress={onOnlyTime} testID="own-only-time" />}
    >
      <View key={today}>{list}</View>
    </RunFrame>
  );
}

export function DayPage({ onBack, onDay }: OwnPageProps): React.ReactElement {
  const { grow } = useRunSizes();
  const today = instantDay(Date.now());
  return (
    <RunFrame testID="own-days" onBack={onBack} head={<Question text={w.whichDay} style={local.question} />}>
      {[0, 1, 2, 3, 4, 5, 6].map((n) => addDays(today, -n)).map((day) => (
        <HapticPressable key={day} intent="light" onPress={() => onDay(day)} accessibilityRole="button" testID={`own-day-${day}`} style={({ pressed }: { pressed: boolean }) => [local.item, pressed && frame.pressed]}>
          <Text allowFontScaling={false} style={serif(Math.round(30 * grow), c.ink, 1.18)}>{nearDay(day, today)}</Text>
        </HapticPressable>
      ))}
    </RunFrame>
  );
}

/** One number in the phone's own keys: how many, how long, how heavy, how many minutes. */
export function NumberPage({ o, past, system, onBack, onNumber, onFinish, onRemove, onWeight, onHold }: OwnPageProps): React.ReactElement | null {
  const { grow, label } = useRunSizes();
  const { room, page, part } = useRoom();
  const [text, setText] = useState('');
  const { ask, cur, w: own } = o;
  if (!ask) return null;
  const { what, i = 0, only, again } = ask;
  const fix = what === 'fixN' || what === 'fixLb' || what === 'fixLong' || what === 'fixFar';
  const x = fix ? own.rounds[i]?.x ?? '' : cur?.x ?? '';
  const time = what === 'min' || what === 'fixMin';
  const long = what === 'long' || what === 'fixLong';
  const kind = runKind(x);
  // A run is kept in meters and seconds, and asked in what a person says.
  const far = (what === 'far' || what === 'fixFar') && kind ? unitFor(kind, system) : null;
  const unit = time || long ? 'min' : far ? 'far' : what === 'lb' || what === 'fixLb' ? 'lb' : unitOf(x) === 'sec' ? 'sec' : 'n';
  const places = far ? placesOf(far) : unit === 'lb' ? 1 : 0;
  const unitText = (n: number | null) => (far ? farWord(far, n ?? undefined) : unit === 'min' ? 'min' : unit === 'far' ? '' : unitWord(unit, n));
  const said = (kept: number) => (long ? longText(kept) : far ? farText(kept, far) : `${kept} ${unitText(kept)}`);
  const type = (raw: string) => {
    const [whole, ...rest] = raw.replace(',', '.').replace(/[^\d.]/g, '').split('.');
    setText(places && rest.length ? `${(whole || '0').slice(0, 4)}.${rest.join('').slice(0, places)}` : whole.slice(0, unit === 'n' ? 3 : far ? 5 : 4));
  };
  const n = Number(text);
  const most = unit === 'min' ? 1440 : far ? fromMeters(1_000_000, far) : Infinity;
  const value = n > 0 && n <= most ? (long ? n * 60 : far ? toMeters(n, far) : n) : null;
  const mine = byExercise(own.rounds).find((one) => sameExercise(one.x, x))?.at ?? [];
  const nth = what === 'fixN' ? (mine.length > 1 ? mine.indexOf(i) : 0) : mine.length;
  const question = time ? w.long : long ? w.minutes : far ? w.far : unit === 'lb' ? (own.live && !fix ? w.heavy : w.wasHeavy) : unit === 'sec' ? (nth || (fix && mine.length > 1) ? w.heldNth(nth) : w.held) : nth || (fix && mine.length > 1) ? w.howManyNth(nth) : w.howMany;
  const was = what === 'fixN' ? own.rounds[i]?.n : what === 'fixLb' ? own.rounds[i]?.lb : what === 'fixLong' ? own.rounds[i]?.run?.seconds : what === 'fixFar' ? own.rounds[i]?.run?.meters : what === 'fixMin' ? own.min : null;
  const offer = what === 'n' || what === 'long' || what === 'far' || (what === 'lb' && !again) ? offered(o, past, what) : null;
  const ran = what === 'min' ? ranFor(o, Date.now()) : null;

  // The dark button says what it writes. Without a number, typed or offered, there is none.
  const give = (words: string, number: number): LineButton => ({ label: words, onPress: () => onNumber(number) });
  let button: LineButton | undefined;
  if (fix || what === 'fixMin') button = { label: w.done, off: value === null, onPress: () => onNumber(value) };
  else if (value !== null) button = give(time ? w.save : what === 'lb' || (long && kind?.way) ? w.forward : w.done, value);
  else if (offer) button = give((offer.last ? w.asLast : w.again)(said(offer.value)), offer.value);
  else if (again && cur?.lb) button = give(w.keep(said(cur.lb)), cur.lb);
  else if (ran) button = give(said(ran), ran);
  const quiet = value !== null || fix || what === 'fixMin' || only ? null : what === 'n' ? (unit === 'sec' ? w.notTimed : w.notCounted) : what === 'lb' ? (again ? w.none : w.noWeight) : w.unknown;
  return (
    <RunFrame
      testID={`own-${what}`} onBack={onBack} onRoom={page} button={button}
      word={(what === 'n' || what === 'long') && own.rounds.length ? { label: end(o), onPress: () => onFinish(value ?? undefined) } : undefined}
      after={quiet ? <Plain words={quiet} onPress={() => onNumber(null)} testID="own-not-known" /> : null}
    >
      <View {...part('head')}>
        {time && !own.live ? <Text allowFontScaling={false} style={inter(label, c.soft)}>{longDay(own.day)}</Text> : null}
        {time ? <Question text={question} /> : (
          <>
            <Name text={x} />
            {what === 'n' && cur?.lb ? <View style={local.with}><Text allowFontScaling={false} style={serif(Math.round(25 * grow))}>{`${w.with}\u00a0`}</Text><Link words={`${cur.lb}\u00a0lb`} spoken={`${cur.lb} pounds. Change`} large={Math.round(25 * grow)} onPress={onWeight} testID="own-weight" /></View>
              : what === 'n' && (unitOf(x) === 'lb' || !exerciseByName(PICKER_ROWS, x)) ? <Link words={w.addWeight} onPress={onWeight} testID="own-weight" /> : null}
            <Text allowFontScaling={false} testID="own-question" style={[serif(Math.round(29 * grow), c.ink, 1.2), local.ask]}>{question}</Text>
          </>
        )}
      </View>
      <BigNumber value={text} onChange={type} onSubmit={() => { if (value !== null) onNumber(value); }} whole={!places} room={room} label={question} unit={unitText(n || null)} />
      <View {...part('foot')} style={local.chips}>
        {was ? <Chip words={w.keep(what === 'fixN' ? String(was) : said(was))} onPress={() => onNumber(was)} testID="own-keep" /> : null}
        {what === 'fixN' || what === 'fixLong' || what === 'fixFar' ? <Chip words={mine.length > 1 ? w.remove : w.removeAll} onPress={onRemove} testID="own-remove" /> : null}
        {what === 'fixN' && own.rounds[i]?.lb === null && takesWeight(x) ? <Chip words={w.addWeight} onPress={onWeight} testID="own-weight" /> : null}
        {what === 'fixLb' ? <Chip words={w.none} onPress={() => onNumber(null)} testID="own-none" /> : null}
        {what === 'n' && unit === 'sec' && own.live && value === null ? <Chip words={w.clock} onPress={() => onHold('open')} testID="own-clock" /> : null}
        {((what === 'n' && unit === 'n') || what === 'long') && own.live && !offer && value === null ? <Text allowFontScaling={false} style={inter(label - 1, c.soft)}>{w.whenDone}</Text> : null}
      </View>
    </RunFrame>
  );
}

/** What the phone's own clock says since a moment: a locked phone or a closed app costs nothing. */
function Clock({ since, color }: { since: number | null | undefined; color: string }): React.ReactElement {
  const { col } = useRunSizes();
  const [, tick] = useState(0);
  useEffect(() => {
    if (!since) return undefined;
    const every = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(every);
  }, [since]);
  const face = clockFace(since ? (Date.now() - since) / 1000 : 0);
  const size = Math.floor(Math.min(168, (col * 0.98) / (face.length * 0.47)));
  return (
    <Text
      allowFontScaling={false} numberOfLines={1} accessibilityRole="timer" testID="own-time"
      style={{ fontFamily: 'CormorantGaramond_500Medium', fontSize: size, lineHeight: Math.ceil(size * 1.211), letterSpacing: -0.02 * size, color, fontVariant: ['lining-nums', 'tabular-nums'], marginTop: 24 - 0.29 * size, marginBottom: 20 - 0.27 * size, marginLeft: -0.04 * size, marginRight: -24 }}
    >
      {face}
    </Text>
  );
}
export function HoldPage({ o, onBack, onHold }: OwnPageProps): React.ReactElement {
  return (
    <RunFrame testID="own-hold" onBack={onBack} button={o.holdFrom ? { label: w.stop, onPress: () => onHold('stop') } : { label: w.begin, onPress: () => onHold('start') }}>
      <Name text={o.cur?.x ?? ''} />
      <Clock since={o.holdFrom} color={c.ink} />
    </RunFrame>
  );
}

/**
 * After each number: what stands so far, and what comes next. While training it is the dark page of a rest with its clock; of a
 * workout that is written down later there is nothing to rest from. "Do this again" leads on through that day, to its end.
 */
export function RestPage({ o, system, onLeave, onAgain, onOther, onPick, onFinish, onFix }: OwnPageProps): React.ReactElement {
  const { label } = useRunSizes();
  const { live, rounds, day } = o.w;
  const colors = live ? dark : c;
  const x = o.cur && rounds.some((r) => sameExercise(r.x, o.cur?.x ?? '')) ? o.cur.x : rounds[rounds.length - 1]?.x ?? '';
  const at = byExercise(rounds).find((one) => sameExercise(one.x, x))?.at ?? [];
  const next = o.left[0]?.x;
  const again = w.again(x);
  const repeats = o.repeat && !o.adding;
  const main: LineButton = !repeats ? { label: again, onPress: onAgain } : !next ? { label: end(o), onPress: () => onFinish() } : sameExercise(next, x) ? { label: again, onPress: onAgain } : { label: next, onPress: () => onPick(next) };
  return (
    <RunFrame
      testID="own-rest" dark={live} onCross={onLeave} button={main}
      after={(
        <>
          <Outline words={w.another} onPress={onOther} testID="own-another" colors={colors} />
          {repeats && !next ? <Plain words={again} onPress={onAgain} testID="own-again" colors={colors} /> : <Plain words={end(o)} onPress={() => onFinish()} testID="own-finish" colors={colors} />}
        </>
      )}
    >
      {live ? <><Text allowFontScaling={false} style={inter(label, colors.soft)}>{w.rest}</Text><Clock since={o.restFrom} color={colors.ink} /></> : <Text allowFontScaling={false} style={inter(label)}>{longDay(day)}</Text>}
      <View style={live ? local.did : local.part}><Name text={x} colors={colors} small={live} /></View>
      {at.length ? <Said rounds={rounds} at={at} system={system} onNumber={onFix} colors={colors} /> : null}
    </RunFrame>
  );
}

/** Just saved, or opened again later. What is underlined can be changed. */
export function SavedPage({ o, system, just, note, physician, onBack, onDone, onSame, onDelete, onDays, onFix, onOther }: OwnPageProps & {
  just: boolean; /** Who can see it, or where it waits. */ note: string; physician?: PhysicianOk; onDone: () => void; onSame: () => void; onDelete: () => void;
}): React.ReactElement {
  const { grow, label, small } = useRunSizes();
  const { rounds, min, day, words } = o.w;
  const title = Math.round(42 * Math.min(grow, 1.25));
  const again = !just && rounds.length > 0;
  return (
    <RunFrame
      testID="own-saved" onBack={just ? undefined : onBack} button={again ? { label: w.doAgain, onPress: onSame } : { label: w.done, onPress: onDone }}
      under={<Text allowFontScaling={false} style={[inter(small, c.soft), local.note]} accessibilityLiveRegion="polite" testID="own-note">{[w.tapTo, note].filter(Boolean).join('\n')}</Text>}
      wrapButton={(draw) => <PhysicianStart physician={physician} starts={again} on="own-again">{(quiet) => draw(quiet ? 'outline' : 'full')}</PhysicianStart>}
      after={just ? null : <Quiet words={w.delete} onPress={onDelete} testID="own-delete" />}
    >
      {just ? <View style={local.saved} accessible accessibilityRole="text" accessibilityLabel="Saved"><Ionicons name="checkmark" size={22} color={c.fill} /><Text allowFontScaling={false} style={inter(label)}>Saved</Text></View> : null}
      <Link words={longDay(day)} spoken={`${longDay(day)}. Change`} large={title} onPress={onDays} testID="own-day" />
      {min ? (
        <Pressable onPress={() => onFix('fixMin')} accessibilityRole="button" accessibilityLabel={`${min} minutes. Change`} testID="own-minutes" style={({ pressed }) => [local.minutes, pressed && frame.pressed]}>
          <View style={local.lit}><Text allowFontScaling={false} style={[serif(Math.round(title * 1.35), c.ink, 1.06), local.bold]}>{min}</Text></View>
          <Text allowFontScaling={false} style={[serif(Math.round(title * 1.35), c.ink, 1.06), local.bold]}>{'\u00a0min'}</Text>
        </Pressable>
      ) : <Link words={w.addLong} onPress={() => onFix('fixMin')} testID="own-minutes" />}
      {byExercise(rounds).map(({ x, at }) => (
        <View key={x} style={local.exercise} testID={`own-exercise-${x}`}>
          <Text allowFontScaling={false} accessibilityRole="header" style={serif(Math.round(30 * grow), c.ink, 1.16)}>{x}</Text>
          <Said rounds={rounds} at={at} system={system} onNumber={onFix} />
        </View>
      ))}
      {words ? <Text allowFontScaling={false} style={[inter(small, c.soft), local.part]}>{words}</Text> : null}
      <Link words={w.addOne} onPress={onOther} testID="own-add-exercise" />
    </RunFrame>
  );
}

const local = StyleSheet.create({
  question: { marginTop: 0, marginBottom: 12 },
  search: { minHeight: 50, borderWidth: 1, borderColor: c.edge, borderRadius: radius.chip, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, marginBottom: 4 },
  field: { minHeight: 48, paddingVertical: 0 },
  item: { minHeight: 60, justifyContent: 'center', paddingVertical: 8 },
  part: { marginTop: 18 },
  ask: { marginTop: 4 },
  with: { flexDirection: 'row', alignItems: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  did: { marginTop: 28 },
  note: { marginTop: 6, marginBottom: 14 },
  saved: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  minutes: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 10, minHeight: 48 },
  lit: { borderBottomWidth: 3, borderBottomColor: c.mark },
  bold: { fontFamily: 'CormorantGaramond_600SemiBold' },
  exercise: { marginTop: 14 },
});
