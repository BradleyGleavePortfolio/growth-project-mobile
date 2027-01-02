/**
 * LIVE-RUN-PAGES: a run from "Which one?" to its last question, while the phone measures how far ("The calm one"). The
 * counting part (utils/run/live) owns the run and tells its state; here every state has its page. What was not measured is
 * said in plain words and never filled in. No place is known here, so none can be shown, kept or sent.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, StyleSheet, Text, View } from 'react-native';
import { YOUR_COACH, atStart } from '../../../utils/userName';
import { clockFace, farText, hourText, longText, paceText, runKind, toMeters, unitFor, unitWord, type RunKind, type RunUnit, type SavedRun, type UnitSystem } from '../../../utils/run/runLog';
import { clockSeconds, nextStep, withAnswer, type RunAnswers } from '../../../utils/run/runAnswers';
import { isMeasured } from '../../../utils/run/live/measured';
import type { LiveRun as Run } from '../../../utils/run/live/types';
import { useLiveRun } from '../../../utils/run/live/useLiveRun';
import { inter, serif } from '../active-workout/line/LineRows';
import { ems, leftEdge, lineColors } from '../active-workout/line/lineRules';
import { KindPage, RunAsk } from './RunAsk';
import { Chip, PauseStop, RunFrame, useRunSizes } from './RunFrame';
import { liveWords as l, runWords as w } from './runWords';

const c = lineColors.light;
/** So long "You are back" stands after a Stop that was taken back. */
const BACK_MS = 20_000;
/** From then on the first good point is late, and the page says what helps. */
const LATE_MS = 60_000;

/** What has been run, never more than that: 1.358 miles are 1.35. Null: nothing yet that a page could show. */
export function shownFar(run: Pick<Run, 'kind' | 'meters'>, unit: RunUnit): string | null {
  if (run.meters === null || !isMeasured(run.kind)) return null;
  const far = Math.floor((run.meters / toMeters(1, unit)) * 100 + 1e-6) / 100;
  return far >= 0.01 ? far.toFixed(2) : null;
}
/** The run after Stop, as the questions know it. Without a distance "How far?" is asked. */
export function liveAnswers(run: Run, unit: RunUnit): RunAnswers {
  const far = shownFar(run, unit);
  return {
    kind: run.kind, when: 'now', seconds: run.seconds, clock: run.clock ? { ...run.clock, stoppedAt: run.clock.stoppedAt ?? run.since } : undefined,
    ...(far ? { meters: toMeters(Number(far), unit), ...(run.gap ? { missing: run.gap.seconds } : {}) } : {}),
  };
}

export function LiveRun({ userId, last = [], system, coach, onUnits, onSave, onClose }: {
  userId: string; last?: readonly SavedRun[]; system: UnitSystem; coach: string | null; onUnits: (system: UnitSystem) => void;
  /** True once the run is kept on the phone: only then the counting part may forget it. */
  onSave: (answers: RunAnswers) => Promise<boolean>;
  onClose: () => void;
}): React.ReactElement {
  const { run, start, askPhone, pause, resume, stop, changeKind, end } = useLiveRun(userId);
  const [choosing, setChoosing] = useState<'kinds' | 'more' | null>(null);
  const [said, setSaid] = useState<Partial<RunAnswers>>({});
  const [backAt, setBackAt] = useState(0);
  const kind = runKind(run?.kind);
  const asks = run?.state === 'asking';
  const stopped = run?.state === 'stopped';

  const leave = () => {
    if (!run?.clock) { void end(); onClose(); return; }
    const halted = !!run.clock.pausedAt;
    Alert.alert(halted ? w.pausedTitle : w.leaveTitle, halted ? w.pausedBody : w.leaveBody, [
      { text: halted ? w.leavePaused : w.leaveOn, onPress: onClose },
      { text: w.throwAway, style: 'destructive', onPress: () => { void end(); onClose(); } },
      { text: w.stay, style: 'cancel' },
    ]);
  };
  // The way back of each page: from "Something else" to the kinds, from the kinds to the run, and from the run only by asking.
  const back = choosing === 'more' ? () => setChoosing(run ? 'kinds' : null)
    : choosing ? () => setChoosing(null)
      : asks && run.clock ? () => setChoosing('kinds')
        : asks ? () => void end()
          : leave;
  const heard = useRef(back);
  useEffect(() => { heard.current = back; });
  // After Stop the questions hear it (RunAsk).
  useEffect(() => {
    if (stopped) return undefined;
    const on = BackHandler.addEventListener('hardwareBackPress', () => { heard.current(); return true; });
    return () => on.remove();
  }, [stopped]);

  if (!run || !kind || choosing) {
    return (
      <KindPage
        key={choosing ?? 'kinds'} last={run ? [] : last} now={run ? kind : undefined} system={system} more={choosing === 'more'} onUnits={onUnits}
        line={choosing === 'more' ? undefined : run?.clock ? w.goesOn : last.length ? w.tapToStart : w.tapOne}
        onMore={() => setChoosing('more')}
        onKind={(one) => { setChoosing(null); setBackAt(0); void (run ? one === kind ? undefined : changeKind(one.exercise) : start(one.exercise)); }}
        top={choosing ? { onBack: back } : { onCross: leave }}
      />
    );
  }
  const unit = unitFor(kind, system);
  if (asks) return <WhyPage kind={kind} unit={unit} coach={coach} running={!!run.clock} onNext={() => void askPhone()} />;
  if (stopped) {
    const answers = { ...liveAnswers(run, unit), ...said };
    return (
      <RunAsk
        answers={answers} step={nextStep(answers) ?? 'felt'} system={system} last={last} onUnits={onUnits} onStep={() => undefined} onLeave={onClose}
        live={{ paused: !!run.clock?.pausedAt, goOn: () => { setSaid({}); setBackAt(run.clock?.pausedAt ? 0 : Date.now()); resume(); } }}
        onAnswer={(patch) => {
          setSaid({ ...said, ...patch });
          const next = withAnswer(answers, patch);
          if (!nextStep(next)) void onSave(next).then((kept) => { if (kept) void end(); });
        }}
      />
    );
  }
  return (
    <RunningPage
      run={run} kind={kind} unit={unit} isBack={Date.now() - backAt < BACK_MS} onKind={() => setChoosing('kinds')} onLeave={leave} onTurnOn={() => void askPhone()}
      onPause={() => { setBackAt(0); (run.clock?.pausedAt ? resume : pause)(); }} onStop={stop}
    />
  );
}

/** In plain words what for, before the phone asks. One button and no other way out, as Apple asks for; Samsung's own Back still leaves. */
function WhyPage({ kind, unit, coach, running, onNext }: { kind: RunKind; unit: RunUnit; coach: string | null; running: boolean; onNext: () => void }) {
  const { grow, label, low } = useRunSizes();
  const soft = [inter(label, c.soft), styles.text];
  const name = coach && coach !== atStart(YOUR_COACH) ? `${atStart(YOUR_COACH)} ${coach}` : coach;
  return (
    <RunFrame testID="run-why" button={{ label: w.next, onPress: onNext }} under={<Text allowFontScaling={false} style={[soft, styles.under]}>{running ? l.asksNow : l.asksNext}</Text>}>
      <Text allowFontScaling={false} accessibilityRole="header" testID="run-why-words" style={[serif(Math.round((low ? 27 : 39) * grow), c.ink, 1.18), { marginTop: low ? 2 : 54 }]}>{l.why(kind, unit)}</Text>
      <Text allowFontScaling={false} style={[soft, { marginTop: low ? 12 : 20 }]}>{l.inUse}</Text>
      <Text allowFontScaling={false} style={[soft, { marginTop: low ? 8 : 14 }]}>{l.notKept(name)}</Text>
    </RunFrame>
  );
}

type Say = { bold?: string; text?: string; boldLast?: string };
/** The one line under the clock. */
function sayOf(run: Run, kind: RunKind, unit: RunUnit, far: string | null, isBack: boolean): Say[] {
  const halted = run.state === 'paused';
  if (!isMeasured(run.kind) || (run.refusal && !far)) {
    const plain = halted ? { bold: l.paused }
      : isBack ? { text: l.youAreBack }
        : run.refusal || kind.way === null ? { text: w.began(hourText(run.clock?.startedAt ?? run.since)) }
          : { text: /treadmill/i.test(kind.exercise) ? l.treadmill : l.tellLater };
    return [plain, ...(run.refusal ? [{ text: `${l.refused[run.refusal]} ${l.tellLater}` }] : [])];
  }
  if (halted) return [{ bold: l.paused, text: run.rested ? l.rested : far ? l.nothing : undefined }];
  if (run.refusal) return [{ text: l.refused[run.refusal] }];
  if (run.state === 'finding') return [{ text: Date.now() - run.since >= LATE_MS ? l.looking : l.soon(unit) }];
  if (run.state === 'lost') return [{ bold: l.lost, text: l.standStill(unit) }];
  if (isBack) return [{ text: l.youAreBack }];
  const pace = run.pace === null ? '' : paceText(kind, run.seconds, run.meters, unit);
  const long = run.gap ? longText(run.gap.seconds) : '';
  return [
    ...(pace ? [{ text: l.soFar(pace) }] : []),
    ...(!run.gap ? [] : run.gap.why === 'finding' ? [{ bold: l.firstMissing(unit, long) }] : [{ text: l.gap[run.gap.why](long), boldLast: l.missing(unit) }]),
  ];
}

/** How far, how long, and one line. Before the first good point there are words and never 0.00; without a distance the clock is the large one. */
function RunningPage({ run, kind, unit, isBack, onKind, onLeave, onTurnOn, onPause, onStop }: {
  run: Run; kind: RunKind; unit: RunUnit; isBack: boolean; onKind: () => void; onLeave: () => void; onTurnOn: () => void; onPause: () => void; onStop: () => void;
}) {
  const { col, grow, height, low } = useRunSizes();
  const far = shownFar(run, unit);
  const alone = !isMeasured(run.kind) || (!!run.refusal && !far);
  const halted = run.state === 'paused';
  const face = clockFace(run.clock ? clockSeconds(run.clock) : run.seconds);
  const figures = alone ? face : far ?? '0.00';
  const size = Math.floor(Math.min(alone ? 200 : 210, (col * 0.98) / ems(figures, 'figures', -0.02), height * (alone ? 0.25 : low ? 0.24 : 0.262)));
  const unitSize = Math.round(41 * grow);
  const still = halted || run.state === 'lost' || !!run.refusal;
  const small = Math.round(18 * grow);
  const clock = (low ? 60 : 76) * Math.min(grow, 1.3);
  const unitHigh = Math.ceil(unitSize * 1.1) + (low ? 8 : 22);
  return (
    <RunFrame testID="run-live" kind={{ word: kind.word, onPress: onKind }} onCross={onLeave}>
      <View style={{ marginTop: low ? 6 : 46 }}>
        {alone || far ? <Figures text={figures} size={size} color={still && !(alone && !halted) ? c.pale : c.ink} testID={alone ? 'run-clock-face' : 'run-far'} label={far && !alone ? `${far} ${unitWord(unit, Number(far))}` : undefined} /> : null}
        {alone ? null : far ? (
          <Text allowFontScaling={false} importantForAccessibility="no" accessibilityElementsHidden style={[serif(unitSize, c.ink, 1.1), { marginTop: low ? 8 : 22 }]} testID="run-unit">{unitWord(unit, Number(far))}</Text>
        ) : (
          <View style={[styles.words, { height: Math.ceil(size * FIGURE) + unitHigh }]}>
            <Text allowFontScaling={false} numberOfLines={1} testID="run-finding" style={serif(Math.floor(Math.min(62 * grow, col * 0.205)), c.ink, 1.3)}>{run.state === 'finding' || halted ? l.finding : l.found}</Text>
          </View>
        )}
        {alone ? null : <View style={{ marginTop: low ? 12 : 38 }}><Figures text={face} size={clock} color={c.ink} testID="run-clock-face" /></View>}
        <View style={{ marginTop: low ? 12 : 22 }} accessibilityLiveRegion="polite" testID="run-say">
          {sayOf(run, kind, unit, far, isBack).map(({ bold, text, boldLast }, i) => (
            <Text key={i} allowFontScaling={false} style={[inter(small, c.soft), styles.text, { lineHeight: Math.round(small * 1.4) }, i ? styles.next : undefined]}>
              {bold ? <Text style={styles.bold}>{bold}</Text> : null}{bold && text ? ' ' : ''}{text}{boldLast ? <Text style={styles.bold}>{` ${boldLast}`}</Text> : null}
            </Text>
          ))}
          {run.refusal && run.refusal !== 'missing' && isMeasured(run.kind) ? <View style={styles.chip}><Chip words={l.turnOn} onPress={onTurnOn} testID="run-turn-on" /></View> : null}
        </View>
      </View>
      <View style={styles.air} />
      <PauseStop halted={halted} words={w} onPause={onPause} onStop={onStop} />
    </RunFrame>
  );
}

/** Of a line of these figures the phone keeps 0.29 free over them and 0.287 under them: only the figures take room on the page. */
const [OVER, UNDER, LINE] = [0.29, 0.287, 1.211];
const FIGURE = LINE - OVER - UNDER;
function Figures({ text, size, color, testID, label }: { text: string; size: number; color: string; testID: string; label?: string }) {
  return (
    <Text
      allowFontScaling={false} numberOfLines={1} testID={testID} accessibilityLabel={label} accessibilityRole={label ? 'text' : 'timer'}
      style={[styles.figures, {
        fontSize: size, lineHeight: Math.ceil(size * LINE), letterSpacing: -0.02 * size, color, marginTop: -OVER * size, marginBottom: -UNDER * size, marginLeft: leftEdge(text[0], size),
      }]}
    >
      {text}
    </Text>
  );
}

/** Of a run that goes on, for its row on Train: "1.35 miles, 12:48". */
export function liveLine(run: Run, system: UnitSystem): string {
  const kind = runKind(run.kind);
  const unit = kind ? unitFor(kind, system) : 'mi';
  const far = shownFar(run, unit);
  const stopped = run.state === 'stopped';
  const face = run.clock && !stopped ? clockFace(clockSeconds(run.clock)) : clockFace(run.seconds);
  return [far ? (stopped ? farText(toMeters(Number(far), unit), unit) : `${far} ${unitWord(unit, Number(far))}`) : '', face, run.state === 'paused' ? l.rowPaused : stopped ? l.rowStopped : ''].filter(Boolean).join(', ');
}

const styles = StyleSheet.create({
  air: { flex: 1, minHeight: 16 },
  text: { fontFamily: 'Inter_400Regular' },
  under: { marginTop: 10, marginBottom: 14, lineHeight: 24 },
  bold: { fontFamily: 'Inter_500Medium', color: c.ink },
  next: { marginTop: 8 },
  chip: { marginTop: 10 },
  words: { justifyContent: 'flex-end' },
  figures: { fontFamily: 'CormorantGaramond_500Medium', fontVariant: ['lining-nums', 'tabular-nums'], marginRight: -24 },
});
