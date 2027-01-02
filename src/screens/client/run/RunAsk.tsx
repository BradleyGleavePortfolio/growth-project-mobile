/**
 * RUN-LOG-M: the questions of a run, one on a page ("Question by question"). It is told the answers and the question and says
 * what was answered; who keeps them is RunLogScreen, or the workout the run was added to.
 */
import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import HapticPressable from '../../../components/HapticPressable';
import { addDays } from '../../../utils/date';
import { instantDay } from '../../../utils/workout/workoutDay';
import {
  FELT, MORE_KINDS, RUN_KINDS, capital, clockFace, dayText, farText, fromMeters, halfHoursOf, hourText, lastHalfHours, longText, numbersText, paceText, placesOf,
  runKind, toMeters, unitFor, unitWord, type RunKind, type SavedRun, type UnitSystem,
} from '../../../utils/run/runLog';
import { canFinish, clockSeconds, goesOn, paused, stepsOf, whenAnswer, type RunAnswers, type Step } from '../../../utils/run/runAnswers';
import { inter, serif } from '../active-workout/line/LineRows';
import { lineColors } from '../active-workout/line/lineRules';
import { Answer, BigNumber, Chip, MoreRow, Question, Quiet, RunFrame, Sentence, styles as frame, useRoom, useRunSizes } from './RunFrame';
import { runWords as w, saidSoFar } from './runWords';

const c = lineColors.light;
/** The server keeps no longer one; the whole day is long enough for a hike. */
const MOST_MINUTES = 1440;
const MOST_METERS = 1_000_000;

export interface RunAskProps {
  answers: RunAnswers;
  step: Step;
  system: UnitSystem;
  /** What was logged last, newest first, one of each kind. */
  last?: readonly SavedRun[];
  /** In a workout: the run belongs to it, so it is now or just over. */
  inside?: boolean;
  /** One answer of a run that is saved: back leads to its page, and nothing else is asked. */
  change?: boolean;
  onAnswer: (patch: Partial<RunAnswers>) => void;
  onStep: (step: Step) => void;
  onBack?: () => void;
  /** The cross. In a workout none of both: its own dots stand there, and Back is the workout's. */
  onLeave?: () => void;
  onFinish?: () => void;
  onMore?: () => void;
}

export function RunAsk(props: RunAskProps): React.ReactElement {
  const { answers, step, system, last = [], inside = false, change = false, onAnswer, onStep, onBack, onLeave, onFinish, onMore } = props;
  // "Something else", "Another day" and its days lie behind a question: back leads to it.
  const [behind, setBehind] = useState<{ step: Step; at: string } | null>(null);
  const at = behind?.step === step ? behind.at : null;
  const open = (next: string | null) => setBehind(next ? { step, at: next } : null);
  // The clock has no question before it: Back is the cross, which asks.
  const back = at ? () => open(at === 'more' || at === 'days' || at === instantDay(Date.now()) ? null : 'days') : step === 'clock' && onLeave ? undefined : onBack;

  const goBack = useRef(onLeave);
  useEffect(() => { goBack.current = back ?? onLeave; });
  useEffect(() => {
    const heard = BackHandler.addEventListener('hardwareBackPress', () => { goBack.current?.(); return !!goBack.current; });
    return () => heard.remove();
  }, []);

  const kind = runKind(answers.kind);
  const steps = stepsOf(answers).slice(1);
  const bar = change || step === 'kind' ? undefined : steps.map((one) => (steps.indexOf(one) < Math.max(0, steps.indexOf(step)) ? 1 : 0));
  const top = {
    onBack: back, bar,
    ...(change ? {} : onMore ? { onMore } : onFinish && canFinish(answers) && step !== 'kind' ? { word: { label: w.finish, onPress: onFinish } } : { onCross: onLeave }),
  };
  if (step === 'clock' && answers.clock) return <ClockPage {...props} />;
  if (step === 'kind' || !kind) return <KindPage last={last} system={system} more={at === 'more'} onMore={() => open('more')} onKind={(one) => onAnswer({ kind: one.exercise })} top={{ ...top, bar: undefined }} />;

  const said = saidSoFar(answers, system).filter((part) => part.step !== step);
  const head = change || !said.length ? null : <Sentence said={said} onPress={onStep} fixed={inside ? 'kind' : undefined} />;
  if (step === 'long' || step === 'far') return <NumberPage {...props} kind={kind} head={head} top={top} />;
  if (step === 'hour') return <HourPage answers={answers} at={at} onAt={open} onHour={(hour) => onAnswer({ ...whenAnswer('earlier'), hour })} head={head} top={top} />;
  const pills = step === 'when'
    ? [['now', w.now], ['done', w.done], ...(inside ? [] : [['earlier', w.earlier]])].map(([id, words]) => ({ id, words, on: false, onPress: () => onAnswer(whenAnswer(id as 'now' | 'done' | 'earlier')) }))
    : FELT.map(([felt, words]) => ({ id: String(felt), words, on: answers.felt === felt, onPress: () => onAnswer({ felt }) }));
  return (
    <RunFrame testID={`run-${step}`} {...top}>
      {head}
      <Question text={step === 'when' ? w.when : w.felt} />
      <View style={local.air} />
      {pills.map(({ id, ...pill }) => <Answer key={id} testID={`run-answer-${id}`} {...pill} />)}
      {step === 'felt' ? <Quiet words={w.skip} onPress={() => onAnswer({ felt: null })} testID="run-skip" /> : null}
    </RunFrame>
  );
}

type Top = Pick<React.ComponentProps<typeof RunFrame>, 'onBack' | 'onCross' | 'onMore' | 'word' | 'bar'>;

/** The last one stands first, with its numbers; the rest in their order. */
function KindPage({ last, more, system, onMore, onKind, top }: { last: readonly SavedRun[]; more: boolean; system: UnitSystem; onMore: () => void; onKind: (kind: RunKind) => void; top: Top }) {
  const { grow, small } = useRunSizes();
  const [first] = last;
  const rows = more ? MORE_KINDS : [...(first ? [first.kind] : []), ...RUN_KINDS.filter((one) => one !== first?.kind)];
  const size = Math.round((more ? 27 : 32) * grow);
  const facts = first ? [numbersText(first, unitFor(first.kind, system)), capital(dayText(first.day))].filter(Boolean).join(', ') : '';
  const row = (kind: RunKind | null, under = '') => (
    <HapticPressable
      key={kind?.exercise ?? 'other'} intent="light" onPress={() => (kind ? onKind(kind) : onMore())} accessibilityRole="button"
      accessibilityLabel={[kind?.word ?? w.other, under].filter(Boolean).join('. ')} testID={`run-kind-${kind?.exercise ?? 'other'}`}
      style={({ pressed }: { pressed: boolean }) => [local.kind, more && local.low, under && [local.last, frame.on], pressed && frame.pressed]}
    >
      <Text allowFontScaling={false} style={serif(size)}>{kind?.word ?? w.other}</Text>
      {under ? <Text allowFontScaling={false} style={inter(small, c.soft)}>{under}</Text> : null}
    </HapticPressable>
  );
  return (
    <RunFrame testID="run-kind" {...top}>
      <Question text={w.which} style={more ? undefined : local.which} />
      <View style={local.air} />
      {rows.map((kind, i) => row(kind, !more && i === 0 && first ? w.lastTime(facts) : ''))}
      {more ? null : row(null)}
    </RunFrame>
  );
}

function NumberPage({ step, answers, system, last = [], change, onAnswer, kind, head, top }: RunAskProps & { kind: RunKind; head: React.ReactNode; top: Top }) {
  const { small } = useRunSizes();
  const { room, page, part } = useRoom();
  const long = step === 'long';
  const unit = unitFor(kind, system);
  const places = long ? 0 : placesOf(unit);
  const before = long ? answers.seconds : answers.meters;
  const was = before ? String(long ? Math.round(before / 60) : fromMeters(before, unit)) : '';
  const [typed, setTyped] = useState<{ step: Step; text: string } | null>(null);
  const text = typed?.step === step ? typed.text : was;
  const type = (raw: string) => {
    const [whole, ...rest] = raw.replace(',', '.').replace(/[^\d.]/g, '').split('.');
    setTyped({ step, text: places && rest.length ? `${whole || '0'}.${rest.join('').slice(0, places)}` : whole });
  };
  const n = Number(text);
  const tooLong = long ? n > MOST_MINUTES : toMeters(n, unit) > MOST_METERS;
  // The seconds of the clock stay when the minutes do.
  const seconds = long ? (text === was && before ? before : n * 60) : answers.seconds;
  const meters = long ? answers.meters : text === was && before ? before : toMeters(n, unit);
  const given = n > 0 && !tooLong;
  const next = () => { if (given) onAnswer(long ? { seconds } : { meters }); };
  const back = !given ? '' : paceText(kind, seconds, meters, unit) || (long && n >= 60 ? longText(seconds as number) : '');
  const again = long ? undefined : last.find((one) => one.kind === kind && one.meters)?.meters;
  return (
    <RunFrame testID={`run-${step}`} {...top} button={given ? { label: change ? w.ok : w.next, onPress: next } : undefined} onRoom={page}>
      <View {...part('head')}>{head}<Question text={long ? w.long : w.far} /></View>
      <BigNumber
        value={text} onChange={type} onSubmit={next} whole={places === 0} room={room} label={long ? w.long : w.far}
        unit={long ? 'min' : unitWord(unit, n || undefined)}
      />
      <View {...part('foot')}>
        {tooLong ? <Text allowFontScaling={false} style={inter(small, c.soft)} accessibilityLiveRegion="polite" testID="run-too-long">{long ? w.tooLong : w.tooFar}</Text>
          : given ? <Text allowFontScaling={false} style={inter(small + 1, c.soft)} testID="run-pace">{back || ' '}</Text> : (
            <View style={local.chips}>
              {again ? <Chip words={w.asLastTime(farText(again, unit))} onPress={() => onAnswer({ meters: again })} testID="run-as-last-time" /> : null}
              <Chip words={w.unknown} onPress={() => onAnswer(long ? { seconds: null } : { meters: null })} testID="run-unknown" />
            </View>
          )}
      </View>
    </RunFrame>
  );
}

/** Only half hours that can be true: the run was over by now. */
function HourPage({ answers, at, onAt, onHour, head, top }: {
  answers: RunAnswers; at: string | null; onAt: (at: string | null) => void; onHour: (hour: NonNullable<RunAnswers['hour']>) => void; head: React.ReactNode; top: Top;
}) {
  const { small, col, grow } = useRunSizes();
  const now = Date.now();
  const today = instantDay(now);
  const columns = grow > 1.2 ? 2 : 3;
  const width = Math.floor((col - 10 * (columns - 1)) / columns);
  const grid = (hours: readonly number[]) => (
    <View style={local.hours}>
      {hours.map((began) => (
        <View key={began} style={{ width }}>
          <Chip wide words={hourText(began)} on={answers.hour?.began === began} onPress={() => onHour({ day: instantDay(began), began })} testID={`run-hour-${hourText(began)}`} />
        </View>
      ))}
    </View>
  );
  if (at === 'days') {
    return (
      <RunFrame testID="run-days" {...top}>
        {head}
        <Question text={w.whichDay} />
        <View style={local.air} />
        {[1, 2, 3, 4, 5, 6, 7].map((n) => addDays(today, -n)).map((day) => (
          <HapticPressable key={day} intent="light" onPress={() => onAt(day)} accessibilityRole="button" testID={`run-day-${day}`} style={({ pressed }: { pressed: boolean }) => [local.kind, local.low, pressed && frame.pressed]}>
            <Text allowFontScaling={false} style={serif(Math.round(27 * grow))}>{capital(dayText(day, now))}</Text>
          </HapticPressable>
        ))}
      </RunFrame>
    );
  }
  const unknown = (day: string) => <View style={local.unknown}><Chip words={w.unknown} onPress={() => onHour({ day, began: null })} testID="run-unknown" /></View>;
  if (at) {
    return (
      <RunFrame testID="run-day-hours" {...top}>
        {head}
        <Question text={w.hour} />
        <Text allowFontScaling={false} style={[inter(small, c.soft), local.day]}>{capital(dayText(at, now))}</Text>
        {halfHoursOf(at, now, answers.seconds).map(({ part, hours }) => (
          <View key={part}><Text allowFontScaling={false} style={[inter(small, c.soft), local.partOfDay]}>{part}</Text>{grid(hours)}</View>
        ))}
        {unknown(at)}
      </RunFrame>
    );
  }
  const newest = lastHalfHours(now, answers.seconds);
  const moreToday = halfHoursOf(today, now, answers.seconds).some(({ hours }) => hours.some((hour) => !newest.includes(hour)));
  return (
    <RunFrame testID="run-hour" {...top}>
      {head}
      <Question text={w.hour} />
      <View style={local.air} />
      {grid(newest)}
      <View style={local.moreRows}>
        {moreToday ? <MoreRow words={w.earlierToday} onPress={() => onAt(today)} testID="run-earlier-today" /> : null}
        <MoreRow words={w.anotherDay} onPress={() => onAt('days')} testID="run-another-day" />
      </View>
      {unknown(today)}
    </RunFrame>
  );
}

/** The clock stands on the page; what it says is the time since the start, so a locked phone or a closed app costs nothing. */
function ClockPage({ answers, onAnswer, onLeave, onMore, onBack }: RunAskProps) {
  const { col, grow, label } = useRunSizes();
  const clock = answers.clock as NonNullable<RunAnswers['clock']>;
  const [, tick] = useState(0);
  const halted = !!clock.pausedAt;
  useEffect(() => {
    if (halted) return undefined;
    const every = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(every);
  }, [halted]);
  const face = clockFace(clockSeconds(clock));
  const size = Math.floor(Math.min(183, (col * 0.98) / (face.length * 0.47)));
  const stop = () => {
    const stoppedAt = Date.now();
    onAnswer({ clock: { ...clock, stoppedAt }, seconds: clockSeconds({ ...clock, stoppedAt }) });
  };
  return (
    <RunFrame testID="run-clock" onCross={onLeave} onMore={onMore} onBack={onLeave ? undefined : onBack}>
      <Text
        allowFontScaling={false} numberOfLines={1} accessibilityRole="timer" testID="run-clock-face"
        style={{ fontFamily: 'CormorantGaramond_500Medium', fontSize: size, lineHeight: Math.ceil(size * 1.211), letterSpacing: -0.02 * size, color: c.ink, fontVariant: ['lining-nums', 'tabular-nums'], marginTop: 60 - 0.29 * size, marginLeft: -0.04 * size, marginRight: -24 }}
      >
        {face}
      </Text>
      <Text allowFontScaling={false} style={serif(Math.round(31 * grow))}>{runKind(answers.kind)?.word}</Text>
      <Text allowFontScaling={false} style={[inter(label, c.soft), local.day]} testID="run-clock-began">{halted ? w.isPaused : w.began(hourText(clock.startedAt))}</Text>
      <View style={local.air} />
      <Answer words={halted ? w.on : w.pause} onPress={() => onAnswer({ clock: halted ? goesOn(clock) : paused(clock) })} testID="run-pause" />
      <HapticPressable intent="medium" onPress={stop} accessibilityRole="button" accessibilityLabel={w.stop} testID="run-stop" style={({ pressed }: { pressed: boolean }) => [local.stop, pressed && frame.pressed]}>
        <Text allowFontScaling={false} style={[inter(Math.round(22 * grow), c.onButton), frame.bold]}>{w.stop}</Text>
      </HapticPressable>
    </RunFrame>
  );
}

const local = StyleSheet.create({
  air: { flex: 1, minHeight: 20 },
  which: { marginTop: 60 },
  kind: { minHeight: 66, justifyContent: 'center' },
  low: { minHeight: 56 },
  last: { marginHorizontal: -14, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16 },
  chips: { gap: 10, marginTop: 6 },
  hours: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  moreRows: { marginTop: 12 },
  unknown: { marginTop: 12 },
  day: { marginTop: 4 },
  partOfDay: { marginTop: 18, marginBottom: 8 },
  stop: { minHeight: 92, borderRadius: 46, backgroundColor: c.button, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
});
