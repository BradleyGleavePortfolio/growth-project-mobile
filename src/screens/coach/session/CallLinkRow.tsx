/**
 * COACH-SESSION-C-M: the call link on the page of one session: what stands there now, and a box to add or change it. The page keeps what
 * is typed, so it outlives a look at the chat and the picker of a new time; an answer stays until the page is left.
 */
import React, { useRef } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { normalizeCallLinkInput, resolveCallLink, type CoachingSession } from '../../../api/schedulingApi';
import { calendarErrorMessage } from '../../../calendar/schedulingErrors';
import { useAttachManualVideoLink } from '../../../hooks/useScheduling';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, spacing, typography } from '../../../theme/tokens';
import { initialLinkText, type Answers } from '../CoachBookingInboxScreen';
import { OutlineButton, cardStyles } from '../calendar/RequestCard';
import { Answer } from './Answer';

export interface LinkDraft { open: boolean; text?: string; said?: string }

export function CallLinkRow({ session: s, answers, draft, onDraft, onSaved, onRefused, onUse, show, line }: {
  session: CoachingSession;
  answers: Answers;
  draft: LinkDraft;
  onDraft: React.Dispatch<React.SetStateAction<LinkDraft>>;
  onSaved: (saved: CoachingSession) => void;
  onRefused: () => void;
  /** The part to keep over the keyboard while the box is in use; null: no longer. */
  onUse: (part: View | null) => void;
  show: (part: View | null) => void;
  /** Another row stands over this one. */
  line: boolean;
}): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const attach = useAttachManualVideoLink();
  const box = useRef<View>(null);
  const link = resolveCallLink(s.video_url);
  const stands = link ? (link.kind === 'phone' ? `Phone call on ${link.display}` : 'Call link added') : s.status === 'pending_provider' ? 'Call link is being prepared.' : null;
  const typed = draft.text ?? initialLinkText(s.video_url);

  const save = () => {
    const parsed = normalizeCallLinkInput(typed);
    if (!parsed.ok) { onDraft((d) => ({ ...d, said: parsed.message })); return; }
    onDraft((d) => ({ ...d, said: undefined }));
    answers.send(s.id, () => attach.mutateAsync({ id: s.id, input: { video_url: parsed.url } }).then(onSaved),
      { tone: 'ok', text: parsed.url.startsWith('tel:') ? 'Phone number saved. Your client can call it from their session.' : 'Call link saved. Your client can open it from their session.' },
      (err) => calendarErrorMessage(err, 'save the call link', 'coach', 'save_link'),
      (n) => {
        if (n.tone === 'error') { onDraft((d) => ({ ...d, said: n.text })); onRefused(); return; }
        Keyboard.dismiss();
        onUse(null); // a box that goes away says nothing of it
        onDraft({ open: false, said: n.text });
      });
  };

  return (
    <View ref={box} collapsable={false} style={[styles.all, line && [styles.line, { borderTopColor: sc.border }], (draft.open || !!draft.said) && styles.below]} testID="session-call-link">
      <View style={styles.row}>
        <Ionicons name={link?.kind === 'phone' ? 'call-outline' : 'videocam-outline'} size={20} style={cardStyles.grey} />
        <View style={styles.words}>
          {stands ? <Text style={[typography.body, { color: sc.textPrimary }]}>{stands}</Text> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={link ? 'Change the call link' : 'Add a call link'} accessibilityState={{ expanded: draft.open }} hitSlop={8}
            onPress={() => onDraft((d) => ({ open: !d.open, text: d.text }))} style={({ pressed }) => [styles.word, pressed && styles.pressed]} testID="session-call-link-open">
            <Text style={[cardStyles.semibold, { color: sc.accentText }]}>{link ? 'Change' : 'Add a call link'}</Text>
          </Pressable>
        </View>
      </View>
      {draft.open ? (
        <View style={styles.box} onLayout={() => show(box.current)}>
          <TextInput
            value={typed} onChangeText={(text) => onDraft((d) => ({ ...d, text }))} autoCapitalize="none" autoCorrect={false} keyboardType="url" maxLength={2000}
            accessibilityLabel={`Call link or phone number for ${s.title}`} placeholder="https://your-call-link or +1 425 555 0100" placeholderTextColor={sc.textMuted}
            onFocus={() => onUse(box.current)} onBlur={() => onUse(null)}
            style={[styles.input, { color: sc.textPrimary, borderColor: sc.border, backgroundColor: sc.bgPrimary }]} testID={`coach-call-link-${s.id}`}
          />
          <OutlineButton forest label="Save call link" disabled={answers.onTheWay(s.id)} onPress={save} testID={`coach-save-link-${s.id}`} />
        </View>
      ) : null}
      {draft.said ? <Answer words={draft.said} onCome={() => show(box.current)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: spacing.sm, paddingVertical: spacing.xs },
  line: { borderTopWidth: StyleSheet.hairlineWidth },
  below: { paddingBottom: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: layout.touchMin },
  words: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.md },
  word: { minHeight: layout.touchMin, justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  box: { gap: spacing.sm },
  input: { minHeight: layout.touchMin, borderWidth: 1, borderRadius: radius.input, paddingVertical: spacing.md, paddingHorizontal: spacing.sm, ...typography.bodySmall }, // the whole hint fits at 390 and 375
});
