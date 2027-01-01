/**
 * LINE-DONE-M: the last page. What went up (lineResult), how it felt in one tap, the client's own words, and the button that
 * sends it to the coach. Nothing is kept here: the answer and the words are the engine's, which fixes them at the first Send
 * and sends the same again on "Try again". Without a coach to send it to there are no chips, and the words are the workout's
 * own note.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, BackHandler, Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import ShareSheet, { type ShareCardContent } from '../../../../components/share/ShareSheet';
import { bestCard } from '../../../../components/share/shareCards';
import { featureFlags } from '../../../../config/featureFlags';
import { radius } from '../../../../theme/tokens';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import { getTodayString } from '../../../../utils/date';
import { NOTE_MAX } from '../summaryC5';
import { LinePage, type LineDraw } from './LinePage';
import { barParts, type LineEngine } from './lineModel';
import { lineResult } from './lineResult';
import { ems, interLine, sizes, type LineColors } from './lineRules';
import { FELT, lineWords } from './lineWords';

export interface LineDoneProps {
  engine: LineEngine;
  /** The coach's first name, or "your coach". */
  coach: string;
}

const CHIP = 48;
const BESIDE = 8;
/** The words grow to this many lines, then they scroll inside. */
const OWN_LINES = 4;
/** Over the words, and under them with the line they stand on. */
const OWN_AIR = 32;
/** The note of a workout of the client's own, as today's page takes it. */
export const OWN_NOTE_MAX = 2000;

export function LineDone({ engine, coach }: LineDoneProps): React.ReactElement {
  const { exercises, assignmentId, finished, send, again, leave } = engine;
  const { status, effort, setEffort, records } = finished;
  const notSent = status === 'notSent';
  const shut = status !== 'open';
  const { width, height, fontScale } = useWindowDimensions();
  const { col, label: size } = sizes(width, height, fontScale || 1);
  const [card, setCard] = useState<ShareCardContent | null>(null);
  const [ownHeight, setOwnHeight] = useState<number | null>(null);
  const [writes, setWrites] = useState(false);
  const typing = useKeyboardUp() && writes;

  // A number of today's page, "1 to 10", that waited with the workout and that no chip shows, is no answer here.
  const unseen = !shut && effort !== null && lineWords.feltAs(effort) === null;
  useEffect(() => { if (unseen) setEffort(null); }, [unseen, setEffort]);

  const [title, safe] = lineWords.notSent(assignmentId ? coach : null);
  // Said once each time a send did not go out; the coach's name that arrives later does not say it again.
  useEffect(() => {
    if (notSent) AccessibilityInfo.announceForAccessibility(`${title}. ${safe}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notSent]);
  // Not sent: Android's Back goes where the cross goes, not to a page that still offers to start this workout.
  useEffect(() => {
    if (!notSent) return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!engine.inFront()) return false;
      engine.leave();
      return true;
    });
    return () => back.remove();
  }, [notSent, engine]);

  const result = lineResult({ ...engine, records });
  const lines = (): LineDraw[] => {
    if (notSent) return [{ kind: 'name', text: title }, { kind: 'label', text: safe }];
    if (!('name' in result)) return [{ kind: 'result', text: lineWords.setsDone(result.done, result.of) }];
    const { name, weight, best } = result;
    const share = best && featureFlags.shareSheetV2 ? {
      spoken: lineWords.share(name, weight),
      onPress: () => { void HapticService.softImpact(); setCard(bestCard(name, weight, getTodayString())); },
    } : null;
    return [{ kind: 'name', text: lineWords.upTo(name) }, { kind: 'result', text: lineWords.pounds(weight), ...share }];
  };

  const [words, setWords, most] = assignmentId ? [finished.note, finished.setNote, NOTE_MAX] : [engine.notes, engine.setNotes, OWN_NOTE_MAX];
  const chips: LineDraw = {
    kind: 'box', height: CHIP,
    draw: (_row, colors) => <Chips chosen={effort} onChoose={setEffort} shut={shut} pale={notSent} size={size} col={col} colors={colors} />,
  };
  const own: LineDraw = {
    kind: 'box', height: ownHeight ?? OWN_AIR + interLine(size, 1.5),
    draw: (_row, colors) => <OwnWords value={words} onChange={setWords} most={most} shut={shut} size={size} colors={colors} onHeight={setOwnHeight} typing={typing} onWrites={setWrites} />,
  };

  return (
    <>
      <LinePage
        page="done" top="cross" onTop={() => { Keyboard.dismiss(); leave(); }} bar={barParts(exercises, true)} typing={typing} testID="line-done"
        // Nothing was written and nothing can be any more: no field that asks for words.
        groups={[[{ kind: 'end', text: lineWords.allDone }, ...lines()], [...(assignmentId ? [chips] : []), ...(notSent && !words ? [] : [own])]]}
        button={{
          label: notSent ? lineWords.again : assignmentId ? lineWords.sendTo(coach) : lineWords.finish,
          onPress: () => { Keyboard.dismiss(); (notSent ? again : send)(); },
          busy: status === 'sending',
        }}
      />
      {featureFlags.shareSheetV2 ? <ShareSheet card={card} onClose={() => setCard(null)} /> : null}
    </>
  );
}

/** The keyboard covers a part of the page. Android can close it and leave the field in use, so a focus alone does not say it. */
export function useKeyboardUp(): boolean {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const shown = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setUp(true));
    const hidden = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setUp(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);
  return up;
}

/** How it felt: one of three, none until a tap; a second tap takes it back. */
function Chips({ chosen, onChoose, shut, pale, size, col, colors }: {
  chosen: number | null; onChoose: (rpe: number | null) => void; shut: boolean; pale: boolean; size: number; col: number; colors: LineColors;
}) {
  const room = col - (FELT.length - 1) * BESIDE;
  const wide = FELT.map(([, word]) => Math.ceil(ems(word, 'inter') * size));
  // 10 beside each word, and the outline; less where a narrow page with large text has less.
  const air = Math.min(22, (room - wide.reduce((sum, one) => sum + one, 0)) / FELT.length);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={lineWords.howHard} style={styles.chips}>
      {FELT.map(([rpe, word], i) => {
        const checked = chosen === rpe;
        const least = wide[i] + air;
        return (
          <Pressable
            key={rpe}
            onPress={() => { HapticService.selection(); onChoose(checked ? null : rpe); }}
            disabled={shut}
            accessibilityRole="radio"
            accessibilityLabel={word}
            accessibilityState={{ checked, disabled: shut }}
            // Each grows from its word to a third; a word that needs more at a large text size takes it from the others. (Not by
            // flexBasis: a phone passes over it in what scrolls.)
            style={({ pressed }) => [
              styles.chip, { width: least, flexGrow: Math.max(0, room / FELT.length - least), borderColor: checked ? colors.fill : pale ? colors.track : colors.edge },
              checked && { backgroundColor: colors.panel }, pressed && styles.pressed,
            ]}
          >
            <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: 'Inter_500Medium', fontSize: size, lineHeight: interLine(size), color: pale && !checked ? colors.pale : colors.ink }}>{word}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The client's own words on a line that grows upward; a tap anywhere on it writes. */
export function OwnWords({ value, onChange, most, shut, size, colors, onHeight, typing, onWrites }: {
  value: string; onChange: (words: string) => void; most: number; shut: boolean; size: number; colors: LineColors; onHeight: (height: number) => void;
  typing: boolean; onWrites: (writes: boolean) => void;
}) {
  const field = useRef<TextInput>(null);
  const line = interLine(size, 1.5);
  return (
    <Pressable
      onPress={() => field.current?.focus()} disabled={shut} accessible={false} testID="line-own"
      onLayout={(e) => onHeight(e.nativeEvent.layout.height)}
      style={[styles.own, { borderColor: typing ? colors.fill : colors.edge }]}
    >
      <TextInput
        ref={field} value={value} onChangeText={onChange} onFocus={() => onWrites(true)} onBlur={() => onWrites(false)} maxLength={most} editable={!shut} multiline allowFontScaling={false}
        placeholder={lineWords.ownWords} placeholderTextColor={colors.soft} accessibilityLabel={lineWords.ownWords} textAlignVertical="top"
        style={{ padding: 0, fontFamily: 'Inter_400Regular', fontSize: size, lineHeight: line, maxHeight: OWN_LINES * line, color: colors.ink }}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', gap: BESIDE },
  chip: { height: CHIP, borderWidth: 1, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  own: { paddingTop: OWN_AIR / 2, paddingBottom: OWN_AIR / 2 - 1, borderBottomWidth: 1 },
});
