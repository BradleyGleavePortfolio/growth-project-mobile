/**
 * CHECKIN-ASKS-M: the page "What it asks" of a check-in (sheet 39, panel 6): which of the four of the daily check-in, up to
 * ten own questions, and whether it goes out on a day the client has checked in already. The picks stand in the page until
 * Done; the close sign leaves them as they were. Nothing is saved before the form is.
 */
import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { CheckInAsks, OwnQuestion } from '../../../../api/packageContentsApi';
import { useTheme } from '../../../../theme/ThemeProvider';
import { colors, layout } from '../../../../theme/tokens';
import { warningTap } from '../../../../utils/haptics';
import { DAILY_ASKS } from '../../../client/habits/checkInPayload';
import QuestionSheet, { howAnswered, quickTaps, SheetPage } from './QuestionSheet';
import { useSheetStyles } from './SheetTop';

/** What a check-in asks while its coach has picked nothing; it is never sent (the server reads nothing as this). */
const FIRST: CheckInAsks = { ask: [...DAILY_ASKS], own: [] };
const isFirst = ({ ask, own, when_done }: CheckInAsks) => ask.length === DAILY_ASKS.length && !own.length && !when_done;
const OWN_MAX = 10;
/** Each of the four, on its row and in the value of the form's row. */
const DAILY = { mood: ['Mood', 'mood'], energy: ['Energy', 'energy'], sleep: ['Sleep', 'sleep'], note: ['A line for you', 'a line'] };
const ANYWAY = 'Send it even if the client has already checked in that day';
export const LEFT_OUT = 'It is not sent on a day the client has already checked in.';

/** 'Energy, a line and 2 own questions' */
export function asksInWords({ ask, own }: CheckInAsks = FIRST): string {
  const daily = DAILY_ASKS.filter((name) => ask.includes(name)).map((name) => DAILY[name][1]).join(', ');
  const mine = own.length ? `${own.length} own ${own.length === 1 ? 'question' : 'questions'}` : '';
  const all = [daily, mine].filter(Boolean).join(' and ');
  return all.charAt(0).toUpperCase() + all.slice(1);
}

interface Props {
  /** Undefined: the first suggestion. */
  asks: CheckInAsks | undefined;
  onDone: (asks: CheckInAsks | undefined) => void;
  onClose: () => void;
}

export default function CheckInAsksSheet({ visible, ...page }: Props & { visible: boolean }) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={page.onClose}>
      <AsksPage {...page} />
    </Modal>
  );
}

function AsksPage({ asks = FIRST, onDone, onClose }: Props) {
  const { semanticColors: sc } = useTheme();
  const sheet = useSheetStyles();
  const [draft, setDraft] = useState(asks); // a key that this app does not know stays in it
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null); // the place of the question on the page over this one
  const [{ changed, settled }] = useState(() => quickTaps(Date.now()));
  const { ask, own, when_done } = draft;
  const change = (part: Partial<CheckInAsks>) => {
    setDraft((now) => ({ ...now, ...part }));
    setError(null);
  };
  const back = (questions?: OwnQuestion[]) => {
    changed();
    setOpen(null);
    if (questions) change({ own: questions });
  };
  const sendAnyway = (on: boolean) => setDraft(({ when_done: _off, ...now }) => (on ? { ...now, when_done: 'send' } : now));
  const done = () => {
    if (ask.length + own.length) return onDone(isFirst(draft) ? undefined : draft);
    setError('Pick at least one question, or write your own.');
    warningTap();
  };
  const row = (first: boolean) => ({ pressed }: { pressed: boolean }) => [s.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: sc.border }, pressed && s.pressed];
  return (
    <SheetPage id="check-in-asks" title="What it asks" onClose={settled(onClose)} button="Done" onButton={settled(done)} error={error}>
      <View style={sheet.group}>
        <Text style={sheet.label}>From the daily check-in</Text>
        <View style={[sheet.card, s.rows]}>
          {DAILY_ASKS.map((name, i) => {
            const on = ask.includes(name);
            return (
              <Pressable
                key={name}
                style={row(i === 0)}
                onPress={settled(() => change({ ask: DAILY_ASKS.filter((one) => (one === name ? !on : ask.includes(one))) }))}
                accessibilityRole="checkbox"
                accessibilityLabel={DAILY[name][0]}
                accessibilityState={{ checked: on }}
              >
                <Text style={[sheet.words, s.words]}>{DAILY[name][0]}</Text>
                <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? sc.accent : sc.textMuted} />
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={sheet.group}>
        <Text style={sheet.label}>Your questions</Text>
        <View style={[sheet.card, s.rows]}>
          {own.map(({ id, kind, text }, i) => (
            <Pressable
              key={`${id}${text}`}
              style={row(i === 0)}
              onPress={settled(() => setOpen(i))}
              accessibilityRole="button"
              accessibilityLabel={`${text}, ${howAnswered(kind)}`}
              testID={`check-in-asks-own-${i}`}
            >
              <View style={s.words}>
                <Text style={sheet.words}>{text}</Text>
                <Text style={sheet.small}>{howAnswered(kind)}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.graphite} />
            </Pressable>
          ))}
          {own.length < OWN_MAX ? (
            <Pressable style={row(!own.length)} onPress={settled(() => setOpen(own.length))} accessibilityRole="button" accessibilityLabel="Write a question" testID="check-in-asks-write">
              <Ionicons name="add" size={22} color={sc.accentText} />
              <Text style={[sheet.strong, s.words, { color: sc.accentText }]}>Write a question</Text>
            </Pressable>
          ) : null}
        </View>
        {own.length < OWN_MAX ? null : <Text style={sheet.small}>Ten questions is the limit.</Text>}
      </View>
      <View style={s.anyway}>
        <View style={s.words}>
          <Text style={sheet.words}>{ANYWAY}</Text>
          {when_done ? null : <Text style={sheet.small}>{LEFT_OUT}</Text>}
        </View>
        <Switch
          value={when_done === 'send'}
          onValueChange={sendAnyway}
          trackColor={{ true: sc.accent, false: sc.border }}
          thumbColor={sc.textOnAccent}
          ios_backgroundColor={sc.border}
          accessibilityRole="switch"
          accessibilityLabel={ANYWAY}
          accessibilityState={{ checked: when_done === 'send' }}
          testID="check-in-asks-anyway"
        />
      </View>
      <QuestionSheet
        visible={open !== null}
        question={open === null ? undefined : own[open]}
        others={own.filter((_, i) => i !== open).map(({ text }) => text)}
        onSave={(question) => back(own[open as number] ? own.map((one, i) => (i === open ? question : one)) : [...own, question])}
        onRemove={() => back(own.filter((_, i) => i !== open))}
        onClose={() => back()}
      />
    </SheetPage>
  );
}

const s = StyleSheet.create({
  rows: { paddingVertical: 0, paddingHorizontal: 16, gap: 0 },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  pressed: { opacity: 0.6 },
  words: { flex: 1 },
  anyway: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: layout.touchMin },
});
