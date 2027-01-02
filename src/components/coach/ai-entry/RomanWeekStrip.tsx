/**
 * ROMAN-WEEK (ASK-ROMAN-BESIDE-M part 2, style C, C9): Roman under the program's head, with the pieces of the builder's strip. First
 * the two things Roman can do with a week, then how many days are in, then the coach's yes or no. The days fill in their own rows
 * on the page; `WeekDayDraft` is one of them, opened: its changes with their crosses.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useCoachItalic, mast } from '../../../screens/client/workouts/workoutStyleC';
import { layout, spacing } from '../../../theme/tokens';
import RomanAvatar from '../../roman/RomanAvatar';
import RomanDisclosure from '../../roman/RomanDisclosure';
import { applyLabel, daysIn, fullWords, outWords, WEEK_WISHES, WEEK_WORDS, weekAsks } from '../ai-builder/aiBuilderCopy';
import RomanDraftRows from '../ai-builder/RomanDraftRows';
import { GRAY_FACE, NARROW, stripBars, stripButton, stripSay, stripStyles as s, UnderRoman } from '../ai-builder/RomanStrip';
import { placeChanges } from '../ai-builder/romanDraft';
import { createFoundNames } from '../workout-builder/foundNames';
import type { WeekAi, WeekAiAction, WeekDay } from './useWeekAi';

const ACTIONS: WeekAiAction[] = ['progress', 'deload'];

export default function RomanWeekStrip({ w, clients }: { w: WeekAi; /** How many are on the program: Roman changes none of their workouts. */ clients: number }) {
  const italic = useCoachItalic();
  const { width, fontScale } = useWindowDimensions();
  const narrow = width < NARROW;
  const { phase, results, n, romanOff } = w;
  const chooses = phase === 'choosing';
  const gray = chooses && !!w.blocked;
  const here = results.filter((r) => r.proposal).length;
  const error = romanOff ? null : w.error;
  const wish = WEEK_WISHES[w.action];
  const thinks = phase === 'thinking';
  const words = gray ? w.blocked : error && !thinks ? error
    : chooses ? weekAsks(w.week ?? 0)
      : thinks ? (here ? [narrow ? null : wish.says, daysIn(here, w.asked)].filter(Boolean).join(' ') : wish.says)
        : phase === 'done' ? w.done
          : w.lastOut ? outWords(w.lastOut.name, n) : fullWords(n, null, { blank: false, narrow });
  const small = chooses && !gray && !error ? WEEK_WORDS.safe : thinks && !here ? WEEK_WORDS.minute : phase === 'review' || phase === 'applying' || w.done ? WEEK_WORDS.noUndo : null;
  useEffect(() => { if (words) AccessibilityInfo.announceForAccessibility(words); }, [words]);

  const sends = phase === 'applying';
  const at = thinks ? stripSay('week-ai-stop', 'Stop', () => void w.discard())
    : chooses && !gray && !error ? stripSay('week-ai-cancel', 'Cancel', w.close)
      : chooses || phase === 'done' ? stripSay('week-ai-close', 'Close', w.close) : null;
  return (
    <>
      <View testID="roman-week-strip" style={s.strip}>
        <View style={[s.row, s.talks]}>
          <View accessible accessibilityRole="image" accessibilityLabel="Roman, AI assistant">
            <RomanAvatar size={gray ? 48 : narrow ? 40 : 56} source={gray ? GRAY_FACE : undefined} />
          </View>
          <View style={s.grow}>
            <Text testID={gray ? 'week-ai-blocked' : error && !thinks ? 'week-ai-error' : 'roman-words'} accessibilityRole={error && !gray && !thinks ? 'alert' : undefined} style={[s.words, italic]}>{words}</Text>
            {small ? <Text style={s.small}>{small}</Text> : null}
            {small === WEEK_WORDS.noUndo && clients > 0 ? <Text testID="week-ai-copies" style={s.small}>{WEEK_WORDS.ownCopies}</Text> : null}
            {thinks ? stripBars(Array.from({ length: w.asked }, (_, i) => ({ key: String(i), isIn: !!results[i]?.proposal }))) : null}
          </View>
          {at}
        </View>
        {chooses && !gray ? (
          <>
            <View style={[s.buttons, st.two]}>
              {ACTIONS.map((a) => stripButton(`week-ai-${a}`, WEEK_WISHES[a].button, () => void w.ask(a), { filled: true, room: [st.half, { flexBasis: HALF * fontScale }] }))}
            </View>
            <RomanDisclosure color={mast.muted} style={st.what} />
          </>
        ) : null}
        {phase === 'review' || sends ? (
          <View style={s.buttons}>
            {stripButton('week-ai-discard', 'Discard', () => void w.discard(), { off: sends, spoken: 'Discard all suggestions' })}
            {stripButton('week-ai-apply', sends ? 'Applying' : applyLabel(n), () => void w.apply(), { filled: true, sends, off: sends || !n, spoken: applyLabel(n), room: s.grow })}
          </View>
        ) : null}
      </View>
      {romanOff || w.screening ? <View style={st.under}><UnderRoman ai={{ romanOff, proposal: { screening_flag: w.screening } }} wish={{ again: w.again }} /></View> : null}
    </>
  );
}

/** What Roman changes in one day, row by row. The page does not hold the day's workout, so only the rows with a change stand here. */
export function WeekDayDraft({ w, day: r }: { w: WeekAi; day: WeekDay }) {
  const { proposal } = r;
  const [names] = useState(createFoundNames);
  const draft = useMemo(() => {
    const changes = proposal?.changes ?? [];
    changes.forEach(({ exercise: one }) => { if (one?.id && one.name) names.set(one.id, one.name); });
    const placed = placeChanges([], changes, null);
    const turn = (key: string) => changes.findIndex((c) => c.change_id === key);
    // No letters: they say a row's place in the workout, which is not known here.
    return { ...placed, lines: [], under: [...placed.lines, ...placed.under].sort((a, b) => turn(a.key) - turn(b.key)) };
  }, [proposal, names]);
  return (
    <View testID={`week-ai-day-${r.day.day_index}`} style={st.day}>
      <RomanDraftRows ai={w.draftOf(r)} draft={draft} names={names} plan={{ name: r.day.name, type: r.day.type, minutes: r.day.duration_estimate_minutes }} />
    </View>
  );
}

/** Less room than this for each choice at normal text, and one stands under the other. */
const HALF = 140;
const st = StyleSheet.create({
  two: { flexWrap: 'wrap' },
  half: { flexGrow: 1, flexShrink: 1 },
  what: { marginTop: spacing.md },
  under: { paddingHorizontal: layout.gutter },
  // The rows go from edge to edge of the card, as they do on the builder's page.
  day: { paddingHorizontal: layout.gutter },
});
