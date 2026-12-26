/**
 * A client's plan stayed unpaid and closed by itself on day 10; the coach decides what happens next (UNPAID-CHOICE-M,
 * sheet 93, panels 2 to 5; owner #203-E232, #203-E233). One client waits: the page opens on that client. Several: the list,
 * longest first, and one page for each. Remove asks once more; Keep goes out at once. What came of it stands in the place
 * of the choices, with one way on. Neither choice is marked as the better one, and nothing here is red.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Platform, Pressable, StyleSheet, Text, View, type ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, usePreventRemove } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { ClientsStackParamList, CoachTabParamList } from '../../../navigation/CoachNavigator';
import { useNextWindow } from '../../../hooks/useNextWindow';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout } from '../../../theme/tokens';
import { PrimaryButton, Screen } from '../../../ui';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { StyleCLoadingLines, StyleCNotice } from '../../../ui/layout/StyleCPage';
import { StyleCYouBar, StyleCYouBody, StyleCYouMasthead, styleCYouContent } from '../../../ui/layout/StyleCYouPage';
import { QuietError } from '../../../ui/states/QuietStates';
import { useCardStyles } from '../home-v11/HomeParts';
import { RemoveSheet } from './RemoveSheet';
import { sendChoice, useUnpaid, waitingOf, type Answer, type Choice, type UnpaidItem } from './unpaidData';
import { AGAIN, LIST, NOBODY, answerWords, countLine, pageWords, rowWords, runningWords } from './unpaidWords';
import { useFirstSecond } from './useFirstSecond';

type Props = NativeStackScreenProps<ClientsStackParamList, 'UnpaidChoices'>;
type Done = Extract<Answer, { item: UnpaidItem }>;
/** Where a client's choice stands: on its way, or to be made again. */
type Act = { going: Choice } | { again: 'unchanged' | 'unanswered' };
/** `item`: the client whose page is open. `list`: the list lies behind it. */
type Shown = { item: UnpaidItem | null; list: boolean };

/** One step back, by the arrow, "Done" or the swipe. A push or a tap on the tab that takes the page away goes on as it came. */
const isBack = ({ type }: { type: string }) => type === 'GO_BACK' || type === 'POP';
const say = (words: string) => AccessibilityInfo.announceForAccessibilityWithOptions(words, { queue: true });

/** A white card that is one button: words, then the chevron or, on its way, the spinner. */
function Tap({ title, lines, big, onPress, onPressIn, going, resting, testID }: {
  title: string; lines: string[]; big?: boolean; onPress: () => void; onPressIn?: () => void; going?: string; resting?: boolean; testID: string;
}) {
  const cs = useCardStyles();
  const sc = useTheme().semanticColors;
  return (
    <Pressable
      onPress={onPress} onPressIn={onPressIn} disabled={resting} testID={testID}
      accessibilityRole="button" accessibilityLabel={going ?? [title, ...lines].join(big ? ' ' : ', ')} accessibilityState={{ disabled: !!resting, busy: !!going }}
      style={({ pressed }) => [big ? [cs.card, s.choice] : s.row, pressed && cs.pressed, resting && !going && s.resting]}
    >
      <Words title={title} lines={lines} big={big} />
      {going ? <ActivityIndicator color={sc.accentText} /> : <Ionicons name="chevron-forward" size={20} color={cs.chevron.color} />}
    </Pressable>
  );
}

function Words({ title, lines, big, size = big ? s.what : s.small }: { title?: string; lines: string[]; big?: boolean; size?: { fontSize: number; lineHeight: number } }) {
  const cs = useCardStyles();
  const ink = { color: useTheme().semanticColors.textPrimary };
  return (
    <View style={s.grow}>
      {title ? <Text style={[cs.title, ink, big && s.question]}>{title}</Text> : null}
      {lines.map((line, i) => <Text key={line} style={[cs.muted, size, i === 0 && !!title && size !== s.small && s.under]}>{line}</Text>)}
    </View>
  );
}

export default function UnpaidChoicesScreen({ route, navigation }: Props): React.ReactElement {
  const cs = useCardStyles();
  const { semanticColors: sc } = useTheme();
  const focused = useIsFocused();
  const { items, failed, again } = useUnpaid(focused);
  const [view, setView] = useState<Shown>({ item: null, list: false });
  const [acts, setActs] = useState<Record<string, Act>>({});
  const [done, setDone] = useState<Done | null>(null);
  const sheet = useNextWindow<UnpaidItem>();
  const scroll = useRef<ScrollView>(null);

  const waiting = waitingOf(items);
  const act = (item: UnpaidItem | null) => (item ? acts[item.id] : undefined);
  const going = (item: UnpaidItem | null) => { const a = act(item); return a && 'going' in a ? a.going : undefined; };
  // The open page follows the newest list; while its choice is on its way it stays, whatever the list says.
  const open = view.item && (waiting.find((i) => i.id === view.item?.id) ?? (going(view.item) ? view.item : null));
  const item = open ?? (!view.list && waiting.length === 1 ? waiting[0] : null);
  const others = done ? done.left ?? waiting.filter((i) => i.id !== done.item.id).length : 0;
  const keepTap = useFirstSecond(done ? null : item?.id ?? null); // a list row may lie where Keep comes up

  // An answer is shown only on the page that asked for it.
  const inFront = useRef<string | null>(null);
  useEffect(() => { inFront.current = done || !focused ? null : item?.id ?? null; });
  useEffect(() => () => { inFront.current = null; }, []);

  // Left for another tab, the page starts anew on the return. A choice on its way goes on.
  const anew = useCallback(() => {
    setView({ item: null, list: false });
    setDone(null);
    setActs((was) => Object.fromEntries(Object.entries(was).filter(([, a]) => 'going' in a)));
  }, []);
  useEffect(() => { if (!focused) anew(); }, [focused, anew]);

  // Every way out goes through the stack, the iPhone's swipe too: it takes the page away by itself and says so here.
  const homeNext = useRef(false);
  const toList = () => { setDone(null); setView({ item: null, list: true }); };
  const held = done ? others > 0 : !!item && view.list;
  usePreventRemove(focused && held, ({ data: { action } }) => { if (isBack(action)) toList(); else navigation.dispatch(action); });
  const fromHome = route.params?.from === 'home';
  useEffect(() => navigation.addListener('beforeRemove', ({ data: { action } }) => {
    if (held || !(homeNext.current || fromHome) || !isBack(action)) return;
    navigation.getParent<BottomTabNavigationProp<CoachTabParamList>>()?.navigate('CommandCenter');
  }), [navigation, held, fromHome]);
  const onDone = () => {
    homeNext.current = others === 0; // somebody still waits: this step back is held, and leads to the list
    navigation.goBack();
  };

  const sending = useRef(new Set<string>()); // two taps in one moment are one
  const choose = async (of: UnpaidItem, choice: Choice) => {
    if (sending.current.has(of.id)) return;
    sending.current.add(of.id);
    void HapticService.mediumImpact();
    setView((was) => ({ ...was, item: of }));
    setActs((was) => ({ ...was, [of.id]: { going: choice } }));
    say(runningWords(of, choice));
    const answer = await sendChoice(of, choice);
    sending.current.delete(of.id);
    if (!answer) return; // signed out meanwhile
    const here = inFront.current === of.id;
    const settled = 'item' in answer;
    setActs(({ [of.id]: _was, ...rest }) => (settled ? rest : { ...rest, [of.id]: { again: answer.kind } }));
    if (!here) return;
    if (settled) setDone(answer);
    else { scroll.current?.scrollTo({ y: 0, animated: true }); if (Platform.OS === 'ios') say(AGAIN[answer.kind]); } // Android reads the notice itself
  };

  const doneWords = done ? answerWords(done, others > 0) : null;
  const doneSaid = doneWords ? [doneWords.title, doneWords.strong, doneWords.text].filter(Boolean).join('. ') : null;
  useEffect(() => { if (doneSaid) say(doneSaid); }, [doneSaid]);

  const page = (key: string, title: string, line: string | null, body: React.ReactNode, back = true) => (
    <Screen
      key={key} edges={['top']} contentStyle={styleCYouContent} scrollRef={scroll} testID={`unpaid-${key}`}
      header={<StyleCYouBar onBack={back ? () => navigation.goBack() : undefined} trailing={back ? undefined : <View style={s.noBack} />} />}
    >
      <StyleCYouMasthead title={title} line={line} />
      <StyleCYouBody style={s.body}>{body}</StyleCYouBody>
    </Screen>
  );

  const card = (strong: string | undefined, text: string, mark: 'checkmark-circle' | 'time') => (
    <View style={[cs.card, s.answer]} accessible>
      <Ionicons name={mark} size={26} color={sc.accentText} style={s.mark} />
      <Words title={strong} lines={[text]} size={s.told} />
    </View>
  );

  const draw = () => {
    if (doneWords) {
      return page('answer', doneWords.title, null, (
        <>
          {card(doneWords.strong, doneWords.text, done?.kind === 'removing' ? 'time' : 'checkmark-circle')}
          <PrimaryButton label="Done" onPress={onDone} testID="unpaid-done" />
        </>
      ), false);
    }
    if (item) {
      const w = pageWords(item);
      const now = going(item);
      const a = act(item);
      return page(`client-${item.id}`, w.title, w.plan, (
        <>
          <Text style={[cs.body, s.intro, { color: sc.textPrimary }]}>{w.what}</Text>
          {a && 'again' in a ? <StyleCNotice>{AGAIN[a.again]}</StyleCNotice> : null}
          <Tap big title={w.remove.title} lines={[w.remove.line]} onPress={() => { void HapticService.softImpact(); sheet.open(item); }}
            resting={!!now} going={now === 'remove' ? runningWords(item, now) : undefined} testID="unpaid-remove" />
          <Tap big title={w.keep.title} lines={[w.keep.line]} onPressIn={keepTap.down} onPress={() => { if (keepTap.takes()) void choose(item, 'keep'); }}
            resting={!!now} going={now === 'keep' ? runningWords(item, now) : undefined} testID="unpaid-keep" />
          <Text style={[cs.muted, s.small, s.stays]}>{w.stays}</Text>
        </>
      ));
    }
    if (failed) return page('failed', LIST.title, null, <QuietError message={AGAIN.list} onRetry={again} layout="inline" testID="unpaid-error" />);
    if (!items) return page('loading', LIST.title, null, <StyleCLoadingLines rows={3} label="Loading" />);
    if (waiting.length === 0) return page('nobody', NOBODY.title, null, card(undefined, NOBODY.text, 'checkmark-circle'));
    return page('list', LIST.title, countLine(waiting.length), (
      <>
        <Text style={[cs.body, s.intro, { color: sc.textPrimary }]}>{LIST.intro}</Text>
        <View style={[cs.card, s.rows]}>
          {items.map((i, at) => {
            const w = rowWords(i);
            return (
              <View key={i.id} style={at > 0 && cs.rowLine}>
                {i.removing ? <View style={s.row} accessible testID={`unpaid-row-${i.id}`}><Words {...w} /></View>
                  : <Tap {...w} onPress={() => { void HapticService.softImpact(); setView({ item: i, list: true }); }} testID={`unpaid-row-${i.id}`} />}
              </View>
            );
          })}
        </View>
      </>
    ));
  };

  return (
    <>
      {draw()}
      <RemoveSheet window={sheet} onRemove={(of) => { sheet.close(); void choose(of, 'remove'); }} />
    </>
  );
}

const s = StyleSheet.create({
  body: { paddingTop: 20, gap: 14 },
  noBack: { height: layout.touchMin }, // the room of the Back row, so the title stands where it stood
  grow: { flex: 1, minWidth: 0 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18 },
  question: { fontSize: 17, lineHeight: 24 },
  intro: { fontSize: 15, lineHeight: 23, letterSpacing: 0 },
  small: { fontSize: 14, lineHeight: 20.5 },
  what: { fontSize: 14.5, lineHeight: 21 },
  told: { fontSize: 15, lineHeight: 22 },
  under: { marginTop: 6 },
  resting: { opacity: 0.6 },
  stays: { marginTop: 4 },
  rows: { paddingVertical: 0, paddingHorizontal: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16, paddingHorizontal: 18 },
  answer: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  mark: { alignSelf: 'flex-start', marginTop: -3 },
});
