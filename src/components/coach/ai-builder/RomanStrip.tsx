/**
 * ASK-ROMAN-BESIDE-M (style C): Roman stands over the plan, on forest right under the green head, and the plan fills under Roman.
 * The strip is the way in, the field, what Roman says, and the coach's yes or no; the rows are RomanDraftRows. On an open folding
 * phone it is a column at the left of the plan. Everything it says is also announced once; the rows as they come in are not.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  AI_BUILDER_INJURY_AREAS, AI_BUILDER_INSTRUCTION_MAX, AI_BUILDER_QUICK_ACTIONS, type AiBuilderInjuryArea, type AiBuilderQuickAction,
} from '../../../api/aiBuilderApi';
import { mast, useCoachItalic } from '../../../screens/client/workouts/workoutStyleC';
import { useTheme } from '../../../theme/ThemeProvider';
import { forestPop, layout, lightTokens, neutral, radius, spacing, typography } from '../../../theme/tokens';
import AiRefusalNotice from '../../ai/AiRefusalNotice';
import HapticPressable from '../../HapticPressable';
import RomanAvatar from '../../roman/RomanAvatar';
import RomanDisclosure from '../../roman/RomanDisclosure';
import { romanArtAsset } from '../../roman/romanAvatarAssets';
import { ROMAN_DISCLOSURE } from '../../roman/romanVoice';
import { applyLabel, comingWords, DRAFT_WORDS, fullWords, INJURY_AREA_LABELS, noCreditsCopy, outWords, PAUSED_COPY, QUICK_ACTIONS, SCREENING_COPY } from './aiBuilderCopy';
import type { AiBuilderController } from './useAiBuilder';

// Metro bundles an image only through a static require (as MessagesInboxScreen does).
// eslint-disable-next-line @typescript-eslint/no-var-requires
export const GRAY_FACE = require('../../../../assets/roman/neutral-grey.png') as ImageSourcePropType;
/** Under this width Roman says it in fewer words, beside a smaller face; from the other one on the page has two columns. */
export const NARROW = 380;
export const WIDE = 600;

/** The word at the right of the strip: Stop, Undo, Try again. */
export const stripSay = (testID: string, label: string, onPress: () => void, isOff = false, spoken = label) => (
  <HapticPressable intent="light" testID={testID} accessibilityRole="button" accessibilityLabel={spoken} accessibilityState={{ disabled: isOff }} disabled={isOff} onPress={onPress} style={s.say}>
    <Text style={[s.sayWord, isOff && s.dim]}>{label}</Text>
  </HapticPressable>
);
/** One of the strip's buttons. `filled`: the cream one; `sends`: it is off only until the answer is there; `room`: what it takes of its row. */
export const stripButton = (testID: string, label: string, onPress: () => void, { off = false, filled = false, sends = false, spoken = label, room }: { off?: boolean; filled?: boolean; sends?: boolean; spoken?: string; room?: StyleProp<ViewStyle> } = {}) => (
  <HapticPressable key={testID} testID={testID} accessibilityRole="button" accessibilityLabel={spoken} accessibilityState={{ disabled: off, busy: sends && filled }} disabled={off} onPress={onPress}
    containerStyle={room} style={[s.button, filled ? s.yes : s.no, filled && off && !sends && s.yesOff]}>
    <Text style={[s.buttonWord, filled && s.yesWord, filled && off && !sends && s.offWord]}>{label}</Text>
  </HapticPressable>
);
/** One small bar for each part of Roman's answer. Drawn only: the words say it. */
export const stripBars = (parts: { key: string; isIn: boolean }[]) => (
  <View testID="roman-bars" style={[s.bars, parts.length > 10 && s.many]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {parts.map((p) => <View key={p.key} style={[s.bar, p.isIn && s.barIn]} />)}
  </View>
);

/** What the coach asks for. The words stay through a no, an error and a closed field; they go once the changes are in the plan. */
export function useWish(ai: AiBuilderController) {
  const [text, write] = useState('');
  const [open, setOpen] = useState(false);
  const last = useRef<[AiBuilderQuickAction?, AiBuilderInjuryArea?]>([]); // asked again once the coach has turned Roman on (CAC-5)
  const send = (quickAction?: AiBuilderQuickAction, injuryArea?: AiBuilderInjuryArea) => {
    const instruction = text.trim() || (quickAction ? QUICK_ACTIONS[quickAction].instruction : '');
    if (!instruction) return;
    last.current = [quickAction, injuryArea];
    setOpen(false);
    void ai.propose({ instruction, quickAction, injuryArea });
  };
  return { text, write, open, setOpen, send, again: () => send(...last.current) };
}
export type Wish = ReturnType<typeof useWish>;

export interface RomanStripProps {
  ai: AiBuilderController;
  wish: Wish;
  blank: boolean; // no exercise in the workout: Roman counts the exercises of the draft, else its changes
  prompt: string; // in the field, while nothing is typed
  hint?: string;
  busy: boolean; // the first save of a new workout runs for Roman
  off: boolean; // or another save
  onOpen: () => void;
  done: { words: string; undo: boolean } | null;
  undoOff: boolean;
  onUndo: () => void;
  wide: boolean;
}
export default function RomanStrip({ ai, wish, blank, prompt, hint, busy, off, onOpen, done, undoOff, onUndo, wide }: RomanStripProps) {
  const italic = useCoachItalic();
  const narrow = useWindowDimensions().width < NARROW;
  const { proposal: p, phase } = ai;
  const st = ai.status?.state;
  // paused and not_configured (a server switch, never the coach's account) both read as paused.
  const blocked = st === 'paused' || st === 'not_configured' ? PAUSED_COPY : st === 'no_credits' ? noCreditsCopy(ai.status?.credits.resets_at ?? null) : ai.statusError;
  const state = phase === 'thinking' ? 'thinking' : p ? 'draft' : done ? 'done' : blocked ? 'blocked' : wish.open ? 'asking' : ai.error && !ai.romanOff ? 'said' : 'rest';

  const added = p?.changes.filter((c) => c.kind === 'added') ?? [];
  const byExercise = blank && added.length > 0;
  const counted = byExercise ? added : p?.changes ?? [];
  const here = p ? counted.filter((c) => p.changes.indexOf(c) < ai.shown).length : 0;
  const left = counted.filter((c) => ai.acceptedIds.includes(c.change_id)).length;
  const comes = state === 'draft' && !ai.full;
  const draftWords = () => {
    if (!p?.changes.length) return p?.summary ?? '';
    if (ai.error && !ai.romanOff) return ai.error;
    const counts = { blank: byExercise, narrow: narrow && !wide };
    if (comes) return comingWords(here, counted.length, counts);
    const out = p.changes.find((c) => c.change_id === ai.lastOut);
    if (out) return outWords(out.kind === 'added' ? out.exercise?.name ?? null : null, left);
    if (byExercise && !left) return fullWords(ai.acceptedIds.length, null, { ...counts, blank: false }); // every exercise is out, a name or the minutes are in
    const minutes = p.changes.find((c) => c.op.duration_estimate_minutes)?.op.duration_estimate_minutes ?? null;
    return fullWords(left, left === counted.length ? minutes : null, counts); // one taken out: nobody knows the minutes
  };
  const words = state === 'thinking' ? ai.stages[ai.stage] : state === 'draft' ? draftWords() : state === 'done' ? done?.words : state === 'blocked' ? blocked : state === 'said' ? ai.error : null;
  const told = comes || state === 'blocked' ? null : words;
  useEffect(() => { if (told) AccessibilityInfo.announceForAccessibility(told); }, [told]);

  const gray = state === 'blocked';
  const failed = !!ai.error && (state === 'said' || state === 'draft');
  const talk = words ? (
    <View testID={state === 'thinking' ? 'ai-builder-thinking' : undefined} style={!wide && s.grow}>
      <Text testID={failed ? 'ai-builder-error' : gray ? 'ai-builder-blocked' : 'roman-words'} accessibilityRole={failed ? 'alert' : undefined} style={[s.words, wide && s.wideWords, italic]}>{words}</Text>
      {state === 'thinking' ? <Text style={s.small}>{DRAFT_WORDS.minute}</Text> : null}
      {comes && (wide || !narrow) ? stripBars(counted.map((c, i) => ({ key: c.change_id, isIn: i < here }))) : null}
    </View>
  ) : null;
  const at = state === 'thinking' ? stripSay('ai-builder-stop', 'Stop', () => void ai.discard())
    : state === 'done' && done?.undo ? stripSay('ai-toast-undo', 'Undo', onUndo, undoOff, "Undo Roman's change")
      : state === 'blocked' && ai.statusError ? stripSay('ai-builder-retry', ai.checking ? 'Checking' : 'Try again', ai.retryStatus, ai.checking) : null;

  const works = phase !== 'idle';
  const field = state === 'asking' ? <OpenField wish={wish} prompt={prompt} narrow={narrow} /> : (
    <HapticPressable testID="ai-prompt-bar" accessibilityRole="button" accessibilityLabel={`${prompt}. ${ROMAN_DISCLOSURE}${busy || !wish.text ? '' : ` ${wish.text}`}`} accessibilityHint={hint}
      accessibilityState={{ disabled: off || works, busy }} disabled={off || works} onPress={onOpen} containerStyle={!wide && s.grow} style={[s.field, wide && s.wideField]}>
      <Text style={s.fieldWords}>{(!busy && wish.text) || prompt}</Text>
    </HapticPressable>
  );
  const chips = state === 'asking' && !blank ? <Chips send={wish.send} /> : null;
  const n = ai.acceptedIds.length;
  const sends = phase === 'applying';
  const yes = { filled: true, sends, room: !wide && s.grow } as const;
  const buttons = state !== 'draft' || comes ? null : p?.changes.length ? (
    <View style={[s.buttons, wide && s.wideButtons]}>
      {stripButton('ai-builder-discard', 'Discard', () => void ai.discard(), { off: sends, spoken: 'Discard all suggestions' })}
      {stripButton('ai-builder-apply', sends ? 'Applying' : applyLabel(n), () => void ai.apply(), { ...yes, off: sends || !n, spoken: applyLabel(n) })}
    </View>
  ) : <View style={[s.buttons, wide && s.wideButtons]}>{stripButton('ai-builder-discard', 'Done', () => void ai.discard(), { ...yes, off: sends })}</View>;

  const who = (
    <View accessible accessibilityRole="image" accessibilityLabel="Roman, AI assistant">
      <RomanAvatar size={wide ? 112 : gray ? 48 : narrow ? 40 : 56} source={gray ? GRAY_FACE : wide ? romanArtAsset('portrait') : undefined} />
      {wide ? <><Text style={s.name}>Roman</Text><Text style={s.small}>AI assistant</Text></> : null}
    </View>
  );
  const fieldIn = gray || (wide ? works && !wish.text : talk !== null && state !== 'said') ? null : field;
  // While Roman can be asked, and while the answer stands here. The field says it in its label, before the tap; without a field it is heard by itself.
  const what = gray ? null : <RomanDisclosure inLabel={!!fieldIn} color={mast.muted} style={!wide && s.what} />;
  if (wide) {
    return (
      <ScrollView testID="roman-strip" style={s.column} contentContainerStyle={s.columnIn} keyboardShouldPersistTaps="handled">
        {who}
        {talk}
        <View style={s.columnFoot}>{at}{buttons}{chips}{fieldIn}{what}</View>
      </ScrollView>
    );
  }
  return (
    <View testID="roman-strip" style={s.strip}>
      <View style={[s.row, state === 'asking' && s.low, talk !== null && s.talks]}>{who}{talk ?? fieldIn}{at}</View>
      {state === 'said' ? <View style={s.under}>{fieldIn}</View> : null}
      {what}
      {chips}
      {buttons}
    </View>
  );
}

/** Straight under the strip, over the rows: the card that turns Roman on (CAC-5), and what a client's health screening asks of the coach. */
export function UnderRoman({ ai, wish }: { ai: { romanOff: boolean; proposal: { screening_flag: boolean } | null }; wish: Pick<Wish, 'again'> }) {
  const { semanticColors: sc } = useTheme();
  return (
    <>
      {ai.romanOff ? <AiRefusalNotice refusal={{ kind: 'coach_consent_required' }} audience="coach" surface="draft" onRetry={wish.again} compact testID="ai-builder-roman-off" /> : null}
      {ai.proposal?.screening_flag ? <Text testID="ai-builder-screening" accessibilityRole="alert" accessibilityLiveRegion="polite" style={[s.screening, { color: sc.textPrimary }]}>{SCREENING_COPY}</Text> : null}
    </>
  );
}

function OpenField({ wish, prompt, narrow }: { wish: Wish; prompt: string; narrow: boolean }) {
  const { setOpen } = wish;
  const shut = useCallback(() => setOpen(false), [setOpen]);
  const canSend = !!wish.text.trim();
  return (
    <View style={[s.asks, s.grow]}>
      <TextInput testID="ai-builder-input" accessibilityLabel={`${prompt}. ${ROMAN_DISCLOSURE}`} placeholder={prompt} placeholderTextColor={forestPop.n700} value={wish.text} onChangeText={wish.write} maxLength={AI_BUILDER_INSTRUCTION_MAX}
        multiline autoFocus submitBehavior="submit" returnKeyType="send" onSubmitEditing={() => wish.send()} onBlur={shut} cursorColor={forestPop.forest} selectionColor={forestPop.forest} style={[s.input, narrow && s.inputNarrow]} />
      <HapticPressable testID="ai-builder-send" accessibilityRole="button" accessibilityLabel="Send to Roman" accessibilityState={{ disabled: !canSend }} disabled={!canSend} onPress={() => wish.send()} style={[s.send, !canSend && s.dim]}>
        <Ionicons name="arrow-up" size={24} color={forestPop.ink} />
      </HapticPressable>
    </View>
  );
}

/** The six quick wishes in one row that moves sideways; "Swap for injury" puts the seven areas in it, and takes them away again. */
function Chips({ send }: { send: Wish['send'] }) {
  const [areas, setAreas] = useState(false);
  const chip = (key: string, label: string, spoken: string, onPress: () => void, on = false) => (
    <HapticPressable key={key} intent="light" testID={key} accessibilityRole="button" accessibilityLabel={spoken} accessibilityState={{ selected: on }} onPress={onPress} style={[s.chip, on && s.chipOn]}>
      <Text style={[s.chipWord, on && s.chipWordOn]}>{label}</Text>
    </HapticPressable>
  );
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={s.chips} contentContainerStyle={s.chipsIn}>
      {AI_BUILDER_QUICK_ACTIONS.filter((a) => !areas || a === 'swap_for_injury').map((a) => chip(`ai-chip-${a}`, QUICK_ACTIONS[a].label, QUICK_ACTIONS[a].label, () => (a === 'swap_for_injury' ? setAreas(!areas) : send(a)), areas))}
      {areas ? AI_BUILDER_INJURY_AREAS.map((area) => chip(`ai-injury-${area}`, INJURY_AREA_LABELS[area], `Swap for ${INJURY_AREA_LABELS[area]}`, () => send('swap_for_injury', area))) : null}
    </ScrollView>
  );
}

const said = { ...typography.body, fontSize: 15.5, lineHeight: 21 } as const;
const s = StyleSheet.create({
  strip: { backgroundColor: mast.field, paddingHorizontal: layout.gutter, paddingTop: 14, paddingBottom: spacing.lg, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  low: { alignItems: 'flex-end' },
  talks: { gap: 14 },
  grow: { flex: 1, minWidth: 0 },
  words: { ...typography.body, fontFamily: typography.h1.fontFamily, fontSize: 20, lineHeight: 25, color: mast.ink, fontVariant: ['lining-nums'] },
  small: { ...typography.bodySmall, fontSize: 13, lineHeight: 18, color: mast.muted, marginTop: 3 },
  bars: { flexDirection: 'row', gap: 5, marginTop: spacing.sm },
  many: { gap: 3 },
  bar: { flexShrink: 1, width: 22, height: 4, borderRadius: 2, backgroundColor: forestPop.brand400 },
  barIn: { backgroundColor: forestPop.leaf },
  say: { minWidth: 48, minHeight: layout.touchMin, alignItems: 'flex-end', justifyContent: 'center' },
  sayWord: { ...typography.bodySmall, fontFamily: 'Inter_600SemiBold', fontWeight: '600', color: mast.ink },
  dim: { opacity: 0.45 },
  under: { flexDirection: 'row', marginTop: spacing.md },
  what: { marginTop: spacing.sm },
  field: { minHeight: 50, justifyContent: 'center', borderRadius: 25, paddingVertical: 11, paddingHorizontal: 18, backgroundColor: neutral[0] },
  fieldWords: { ...said, color: forestPop.n700 },
  asks: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  input: { ...said, flex: 1, minWidth: 0, minHeight: 50, maxHeight: 132, borderRadius: 22, paddingTop: 13, paddingBottom: 13, paddingHorizontal: spacing.lg, backgroundColor: neutral[0], color: forestPop.ink, textAlignVertical: 'top' },
  inputNarrow: { maxHeight: 90 },
  send: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: forestPop.leaf },
  screening: { ...typography.body, borderLeftWidth: 3, borderLeftColor: forestPop.forest, paddingLeft: spacing.sm, marginTop: spacing.lg },
  chips: { marginTop: spacing.md, marginHorizontal: -layout.gutter, flexGrow: 0 },
  chipsIn: { gap: spacing.sm, paddingHorizontal: layout.gutter },
  chip: { minHeight: layout.touchMin, justifyContent: 'center', paddingHorizontal: 14, borderWidth: 1, borderColor: mast.line, borderRadius: radius.chip },
  chipOn: { backgroundColor: mast.ink, borderColor: mast.ink },
  chipWord: { ...typography.bodySmall, color: mast.ink },
  chipWordOn: { color: forestPop.forest },
  buttons: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  button: { minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: radius.button, paddingVertical: spacing.sm, paddingHorizontal: 14 },
  no: { borderWidth: 1, borderColor: mast.muted },
  yes: { backgroundColor: mast.ink },
  yesOff: { backgroundColor: lightTokens.disabledBg },
  buttonWord: { ...typography.bodyMd, textAlign: 'center', color: mast.ink },
  yesWord: { color: forestPop.forest },
  offWord: { color: lightTokens.textOnDisabled },
  column: { width: 252, flexGrow: 0, flexShrink: 0, backgroundColor: mast.field, borderTopRightRadius: radius.sheet, borderBottomRightRadius: radius.sheet },
  columnIn: { flexGrow: 1, paddingVertical: spacing.xl, paddingHorizontal: 22 },
  name: { ...typography.bodyMd, fontFamily: 'Inter_600SemiBold', fontWeight: '600', lineHeight: 20, color: mast.ink, marginTop: 14 },
  wideWords: { fontSize: 23, lineHeight: 29, marginTop: 18 },
  columnFoot: { marginTop: 'auto', paddingTop: spacing.lg, gap: spacing.md },
  wideButtons: { flexDirection: 'column-reverse', marginTop: 0 },
  wideField: { borderRadius: 20 },
});
export { s as stripStyles };
