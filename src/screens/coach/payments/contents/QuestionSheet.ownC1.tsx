/**
 * CHECKIN-ASKS-M: the page "Your question" (sheet 39, panel 7): the words of one own question of a check-in and how the
 * client answers it, with a still picture made of the parts of the client's own page. What the server refuses in a question
 * (check-in-asks.ts there) is refused here first, in its words. Nothing leaves the page but through its main button.
 */
import React, { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { AccessibilityInfo, Keyboard, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import type { OwnQuestion, QuestionKind } from '../../../../api/packageContentsApi';
import { useTheme } from '../../../../theme/ThemeProvider';
import { colors, layout } from '../../../../theme/tokens';
import { TextLink } from '../../../../ui/buttons/PrimaryButton';
import { KeyboardAvoidingView } from '../../../../ui/layout/KeyboardAvoidingView';
import { useWindowInsets } from '../../../../ui/layout/ScreenArea';
import { SECOND_TAP_MS } from '../../../../ui/pickers/PhonePicker';
import { warningTap } from '../../../../utils/haptics';
import { Question } from '../../../client/habits/CoachQuestions';
import { makeStyles } from '../../../client/habits/styles';
import { wordInBrackets } from './messageWords';
import PickPill from './PickPill';
import SheetTop, { useSheetStyles } from './SheetTop';

const QUESTION_MAX = 200;
/** What the server does not take for one line; a break or a tab becomes a space as it is typed. */
const NOT_ONE_LINE = /[\p{Cc}\p{Cs}\u2028\u2029]/u;
const BREAKS = /[\p{Cc}\u2028\u2029]+/gu;

const KINDS: { kind: QuestionKind; label: string }[] = [
  { kind: 'words', label: 'In words' },
  { kind: 'scale', label: '1 to 5' },
  { kind: 'yes_no', label: 'Yes or no' },
  { kind: 'number', label: 'A number' },
];
export const howAnswered = (kind: QuestionKind) => KINDS.find((one) => one.kind === kind)?.label ?? '';

const READY: { text: string; kind: QuestionKind }[] = [
  { text: 'What went well this week?', kind: 'words' },
  { text: 'What was the hardest part?', kind: 'words' },
  { text: 'How closely did you follow the plan?', kind: 'scale' },
  { text: 'Did anything hurt in training?', kind: 'yes_no' },
];

/** Why this cannot be asked, for the coach; null when it can. */
function whyNot(text: string, others: string[]): string | null {
  if (!text || text.length > QUESTION_MAX || NOT_ONE_LINE.test(text)) return `A question is one line of 1 to ${QUESTION_MAX} letters.`;
  const word = wordInBrackets(text);
  if (word) return `${word} cannot be filled in inside a question. Take the brackets out.`;
  return others.some((other) => other.toLowerCase() === text.toLowerCase()) ? 'Each thing can be asked once.' : null;
}

/** The second of two quick taps lands on what has just come up under the finger: right after `changed` nothing `settled` is taken. A clock set back does not hold a tap up. */
export function quickTaps(at = 0) {
  return {
    changed: () => { at = Date.now(); },
    settled: (go: () => void) => () => { if (Math.abs(Date.now() - at) >= SECOND_TAP_MS) go(); },
  };
}

/** A page over the form: the green top, what scrolls, and the main button, which stands still with the reason over it while it cannot be taken. */
export function SheetPage({ id, title, onClose, button, onButton, error, scroll, onRoom, children }: {
  id: string; title: string; onClose: () => void; button: string; onButton: () => void; error: string | null;
  scroll?: RefObject<ScrollView | null>; onRoom?: (height: number) => void; children: React.ReactNode;
}) {
  const sheet = useSheetStyles();
  const { bottom } = useWindowInsets();
  const { height, fontScale } = useWindowDimensions();
  const [keys, setKeys] = useState(false); // the keyboard covers the foot of the phone: no second gap over it
  useEffect(() => {
    const when = Platform.OS === 'ios' ? 'Will' : 'Did';
    const told = [Keyboard.addListener(`keyboard${when}Show`, () => setKeys(true)), Keyboard.addListener(`keyboard${when}Hide`, () => setKeys(false))];
    return () => told.forEach((one) => one.remove());
  }, []);
  // Between the keyboard and the top, a small phone with large text has no room for a foot: there it scrolls with the page.
  const tight = height / fontScale < 500;
  const scrolls = keys && tight;
  useEffect(() => {
    if (error && tight) Keyboard.dismiss(); // the reason stands in sight again
    if (error && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(error); // Android reads the live line
  }, [error, tight]);
  const foot = (
    <View style={[s.foot, scrolls && s.footInPage, { paddingBottom: keys ? 12 : Math.max(12, bottom) }]}>
      {error ? <Text style={[sheet.small, { color: colors.error }]} accessibilityRole="alert" accessibilityLiveRegion="polite">{error}</Text> : null}
      <TouchableOpacity style={sheet.button} onPress={onButton} accessibilityRole="button" accessibilityLabel={button} testID={`${id}-done`}>
        <Text style={sheet.buttonText}>{button}</Text>
      </TouchableOpacity>
    </View>
  );
  return (
    <View style={sheet.page}>
      <SheetTop title={title} onClose={onClose} closeLabel="Cancel" />
      <ScrollView
        ref={scroll}
        contentContainerStyle={[sheet.content, s.content]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onLayout={(e) => onRoom?.(e.nativeEvent.layout.height)}
        testID={`${id}-scroll`}
      >
        {children}
        {scrolls ? foot : null}
      </ScrollView>
      {scrolls ? null : foot}
    </View>
  );
}

interface Props {
  /** The one that is changed; undefined for a new one. */
  question?: OwnQuestion;
  /** The words of the other own questions. */
  others: string[];
  onSave: (question: OwnQuestion) => void;
  onRemove: () => void;
  onClose: () => void;
}

export default function QuestionSheet({ visible, ...page }: Props & { visible: boolean }) {
  const sheet = useSheetStyles();
  const { height } = useWindowDimensions();
  const [top, setTop] = useState(0); // how far down the phone the sheet starts: the keyboard view counts from there (ContentAttachForm)
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={page.onClose}>
      <KeyboardAvoidingView style={sheet.page} keyboardVerticalOffset={top}>
        <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={(e) => setTop(Math.max(0, height - e.nativeEvent.layout.height))} />
        <QuestionPage {...page} />
      </KeyboardAvoidingView>
    </Modal>
  );
}

function QuestionPage({ question, others, onSave, onRemove, onClose }: Props) {
  const { semanticColors: sc } = useTheme();
  const sheet = useSheetStyles();
  const { height, fontScale } = useWindowDimensions();
  const [was] = useState(question); // the page stays as it is while it slides away
  const [text, setText] = useState(was?.text ?? '');
  const [kind, setKind] = useState<QuestionKind>(was?.kind ?? 'words');
  const [error, setError] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [{ changed, settled }] = useState(() => quickTaps(Date.now()));
  const scroll = useRef<ScrollView>(null);
  const [room, box] = [useRef(0), useRef({ y: 0, height: 0 })];
  // The phone does not bring a box of several lines above the keyboard by itself; its last line is the one that is written.
  const boxInSight = () => scroll.current?.scrollTo({ y: Math.max(0, Math.min(box.current.y, box.current.y + box.current.height + 28 - room.current)), animated: true });
  const write = (words: string) => {
    setText(words.replace(BREAKS, ' '));
    setError(null);
  };
  const save = () => {
    const words = text.trim();
    const wrong = whyNot(words, others);
    setError(wrong);
    if (wrong) warningTap();
    // Answers of another kind are not the same question's: it goes out without its id, and the server gives a new one.
    else onSave({ ...(was?.id && was.kind === kind && was.text === words && { id: was.id }), kind, text: words });
  };
  return (
    <SheetPage id="check-in-question" title="Your question" onClose={onClose} button={was ? 'Save question' : 'Add question'} onButton={settled(save)} error={error} scroll={scroll} onRoom={(tall) => { room.current = tall; if (typing) boxInSight(); }}>
      <View style={sheet.group}>
        <Text style={sheet.label}>What do you want to know?</Text>
        <TextInput
          value={text}
          onChangeText={write}
          autoFocus
          onLayout={(e) => { box.current = e.nativeEvent.layout; if (typing) boxInSight(); }}
          onFocus={() => { setTyping(true); boxInSight(); }}
          onBlur={() => setTyping(false)}
          style={[sheet.field, sheet.fieldText, s.box, { maxHeight: height / (4.5 + fontScale) }, typing && { borderColor: sc.accent }]}
          multiline
          submitBehavior="blurAndSubmit"
          returnKeyType="done"
          maxLength={QUESTION_MAX}
          accessibilityLabel="What do you want to know?"
          testID="check-in-question-text"
        />
      </View>
      {was || text ? null : (
        <View style={sheet.group}>
          <Text style={sheet.small}>Start from one of these</Text>
          <View style={s.pills}>
            {READY.map((ready) => (
              <PickPill key={ready.text} label={ready.text} selected={false} onPress={settled(() => { changed(); write(ready.text); setKind(ready.kind); })} />
            ))}
          </View>
        </View>
      )}
      <View style={sheet.group}>
        <Text style={sheet.label}>How they answer</Text>
        <View style={s.pills}>
          {KINDS.map((one) => <PickPill key={one.kind} label={one.label} selected={one.kind === kind} onPress={settled(() => setKind(one.kind))} />)}
        </View>
      </View>
      <ClientSees kind={kind} text={text} />
      {was ? <TextLink label="Remove this question" underline={false} align="start" onPress={settled(onRemove)} testID="check-in-question-remove" /> : null}
    </SheetPage>
  );
}

/** Five fields of 44 with 8 between them, and the card's two edges: on the narrowest phone they stand in one row too, as on the client's page. */
const FIVE = 5 * layout.touchMin + 4 * 8 + 2;

/** A still picture of the question on the client's page: it is not filled in here, and a screen reader hears it in one. */
function ClientSees({ kind, text }: { kind: QuestionKind; text: string }) {
  const { semanticColors: sc } = useTheme();
  const sheet = useSheetStyles();
  const styles = useMemo(() => ({ ...makeStyles(sc), section: { marginBottom: 0, gap: 10 } }), [sc]);
  const side = Math.min(16, (useWindowDimensions().width - 2 * layout.gutter - FIVE) / 2);
  return (
    <View style={sheet.group}>
      <Text style={sheet.label} accessibilityElementsHidden importantForAccessibility="no">Your client sees</Text>
      <View
        style={[sheet.card, { backgroundColor: sc.bgPrimary, paddingVertical: 16, paddingHorizontal: side }]}
        pointerEvents="none"
        accessible
        accessibilityLabel={`Your client sees, ${text ? `${text}, ` : ''}${howAnswered(kind)}`}
        testID="check-in-question-seen"
      >
        <Question question={{ id: '', kind, text, value: null }} value={null} onChange={() => undefined} insisted={0} sc={sc} styles={styles} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  content: { paddingBottom: 20 }, // the button is not in it
  foot: { paddingHorizontal: layout.gutter, paddingTop: 12, gap: 8 },
  footInPage: { marginHorizontal: -layout.gutter },
  box: { minHeight: 78, textAlignVertical: 'top' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
