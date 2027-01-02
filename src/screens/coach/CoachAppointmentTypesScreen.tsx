/**
 * CoachAppointmentTypesScreen — S-SCHED appointment types manager.
 *
 * Create, edit, archive and restore the appointment types clients book
 * from: name, description, length, confirmed right away (auto-approve),
 * S-SCHED-2 welcome call marker (one per coach; marking one clears the
 * other) and a default call link used when a session has no other link.
 * Archived types come from the server (include_archived) so they can be
 * restored at any time.
 *
 * COACH-HOURS-C-M: drawn as K5 Style C. In every state the forest top goes on under the bar's own forest
 * (navigation/forestBar.tsx); under it a white card for each type. The sheet has the same top and one white card.
 */
import React, { useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AndroidKeyboardSpace } from '../../ui/layout/KeyboardAvoidingView';
import type { RouteProp } from '@react-navigation/native';
import type { SessionType } from '../../api/schedulingApi';
import { useCoachAppointmentTypes } from '../../hooks/useCalendar';
import { calendarErrorMessage } from '../../calendar/schedulingErrors';
import { useCreateSessionType, useUpdateSessionType } from '../../hooks/useScheduling';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { colors as palette, layout, radius, spacing, typography, voiceFaces } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { useWindowInsets } from '../../ui/layout/ScreenArea';
import { Loading, Masthead } from './meals/mealUi';

type Params = { CoachAppointmentTypes: { coachId?: string } | undefined };

const DURATIONS = [15, 20, 30, 45, 60];

export interface TypeDraft {
  name: string;
  description: string;
  duration: string;
  autoApprove: boolean;
  isWelcome: boolean;
  defaultLink: string;
}

export function emptyDraft(): TypeDraft {
  return { name: '', description: '', duration: '30', autoApprove: false, isWelcome: false, defaultLink: '' };
}

export function draftFrom(t: SessionType): TypeDraft {
  return {
    name: t.name,
    description: t.description ?? '',
    duration: String(t.duration_minutes),
    autoApprove: t.auto_approve,
    isWelcome: t.is_welcome === true,
    defaultLink: t.default_meeting_url ?? '',
  };
}

/** True for a complete https link without embedded credentials. */
export function isHttpsLink(raw: string): boolean {
  const url = raw.trim();
  if (url.length === 0 || url.length > 500) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !!parsed.hostname && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

/** Returns an error message, or null when the draft can be saved. */
export function validateDraft(d: TypeDraft): string | null {
  if (d.name.trim().length === 0) return 'Give the appointment type a name.';
  if (d.name.trim().length > 120) return 'Keep the name under 120 characters.';
  const n = Number(d.duration);
  if (!Number.isInteger(n) || n < 5 || n > 480) return 'Length must be between 5 and 480 minutes.';
  if (d.description.length > 2000) return 'Keep the description under 2000 characters.';
  if (d.defaultLink.trim().length > 0 && !isHttpsLink(d.defaultLink)) {
    return 'Enter a complete https call link without a password, or leave the call link empty.';
  }
  return null;
}

export default function CoachAppointmentTypesScreen({ route }: { route?: RouteProp<Params, 'CoachAppointmentTypes'> }) {
  const { colors, semanticColors: sc } = useTheme();
  const clock = useWindowInsets().top;
  const me = useCurrentUser();
  const coachId = route?.params?.coachId ?? me?.id;
  const q = useCoachAppointmentTypes(coachId);
  const create = useCreateSessionType();
  const update = useUpdateSessionType();
  const [editing, setEditing] = useState<SessionType | 'new' | null>(null);
  const [draft, setDraft] = useState<TypeDraft>(emptyDraft());
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);

  const open = (t: SessionType | 'new') => {
    setEditing(t);
    setDraft(t === 'new' ? emptyDraft() : draftFrom(t));
    setError(null);
  };

  /** The red line goes with the sheet: on the list it would stand under a type it is not about. */
  const close = () => {
    setEditing(null);
    setError(null);
  };

  const save = () => {
    if (saving.current || !editing) return;
    const problem = validateDraft(draft);
    if (problem) {
      setError(problem);
      return;
    }
    saving.current = true;
    const link = draft.defaultLink.trim();
    const linkValue = link.length > 0 ? link : null;
    const before = editing === 'new' ? null : editing;
    // Welcome marker and default link are sent only when they carry a value
    // or change, so an unchanged edit keeps the existing DTO shape.
    const common = {
      name: draft.name.trim(),
      description: draft.description.trim(),
      duration_minutes: Number(draft.duration),
      auto_approve: draft.autoApprove,
      ...(draft.isWelcome !== (before?.is_welcome === true) ? { is_welcome: draft.isWelcome } : {}),
      ...(linkValue !== (before?.default_meeting_url ?? null) ? { default_meeting_url: linkValue } : {}),
    };
    const done = {
      onSuccess: close,
      onError: (err: unknown) => setError(calendarErrorMessage(err, 'save the appointment type', 'coach')),
      onSettled: () => {
        saving.current = false;
      },
    };
    if (editing === 'new') {
      create.mutate(
        { ...common, default_video_provider: 'manual' },
        done,
      );
    } else {
      update.mutate({ id: editing.id, input: common }, done);
    }
  };

  const setArchived = (t: SessionType, archived: boolean) => {
    if (saving.current || busy) return;
    saving.current = true;
    setError(null);
    update.mutate({ id: t.id, input: { archived } }, {
      onError: (err: unknown) => setError(calendarErrorMessage(err, archived ? 'archive the appointment type' : 'restore the appointment type', 'coach')),
      onSettled: () => { saving.current = false; },
    });
  };

  const all = q.data ?? [];
  const archivedRows = all.filter((row) => !!row.archived_at);
  const rows = [...all.filter((row) => !row.archived_at), ...archivedRows];
  const busy = create.isPending || update.isPending;

  const grey = { color: palette.graphite };
  const card = [styles.card, { backgroundColor: sc.bgSurface, borderColor: colors.border }];
  const outlined = [styles.outlined, { borderColor: colors.border }];
  const buttonWord = [typography.bodyMd, styles.buttonText, { color: colors.textPrimary }];
  const label = [styles.label, { color: colors.textPrimary }];
  const input = [styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.background }];
  const track = { trackColor: { false: colors.border, true: colors.primary }, thumbColor: sc.textOnAccent, ios_backgroundColor: colors.border };
  // A pull down shows the top's forest above it, never a light line.
  const pull = <View style={[styles.pull, { backgroundColor: sc.surface.masthead }]} />;

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.container} testID="coach-types">
      {pull}
      <Masthead underBar title="Appointment types" sub="Clients book from these in their Calendar, inside your availability and time off." />
      <View style={styles.body}>
        <PrimaryButton wrap label="Add appointment type" onPress={() => open('new')} testID="coach-types-add" />
        {q.isLoading ? <Loading label="Loading." /> : null}
        {q.isError ? (
          <View style={card}>
            <Text style={[typography.body, grey]}>{calendarErrorMessage(q.error, 'load appointment types', 'coach')}</Text>
            <Pressable onPress={() => void q.refetch()} accessibilityRole="button" accessibilityLabel="Refresh appointment types" style={[outlined, styles.gap]}>
              <Text style={buttonWord} maxFontSizeMultiplier={1.6}>Refresh appointment types</Text>
            </Pressable>
          </View>
        ) : null}
        {!q.isLoading && !q.isError && rows.length === 0 ? (
          <View style={card}>
            <Text style={[typography.body, grey]} testID="coach-types-empty">
              No appointment types yet. Clients cannot book until you add one.
            </Text>
          </View>
        ) : null}
        {rows.map((t) => (
          <View key={t.id} style={[card, t.archived_at ? styles.archived : null]} testID={`coach-type-${t.id}`}>
            <Text style={[typography.h3, { color: colors.textPrimary }]}>
              {t.name}
              {t.archived_at ? ' (archived)' : ''}
            </Text>
            <Text style={[typography.bodySmall, grey, styles.close]}>
              {`${t.duration_minutes} minutes. ${t.auto_approve ? 'Confirmed right away.' : 'You confirm each request.'}`}
            </Text>
            {t.is_welcome && !t.archived_at ? (
              <Text style={[typography.bodySmall, grey]} testID={`coach-type-welcome-${t.id}`}>
                Welcome call. New clients are asked to book this one first.
              </Text>
            ) : null}
            {!t.archived_at ? (
              <Text style={[typography.bodySmall, grey]}>
                {t.default_meeting_url ? 'Default call link set.' : 'No default call link. You add a link to each session.'}
              </Text>
            ) : null}
            <View style={styles.actions}>
              <Pressable onPress={() => open(t)} accessibilityRole="button" accessibilityLabel={`Edit ${t.name}`} style={[outlined, styles.half]} testID={`coach-type-edit-${t.id}`}>
                <Text style={buttonWord} maxFontSizeMultiplier={1.6}>Edit</Text>
              </Pressable>
              <Pressable
                onPress={() => setArchived(t, !t.archived_at)}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={t.archived_at ? `Restore ${t.name}` : `Archive ${t.name}`}
                style={[outlined, styles.half]}
                testID={`coach-type-archive-${t.id}`}
              >
                <Text style={buttonWord} maxFontSizeMultiplier={1.6}>{t.archived_at ? 'Restore' : 'Archive'}</Text>
              </Pressable>
            </View>
          </View>
        ))}
        {archivedRows.length ? <Text style={[typography.bodySmall, grey]}>Archived types stay here so you can restore them. Clients cannot book them.</Text> : null}
        {!editing && error ? <Text accessibilityLiveRegion="polite" style={[typography.bodySmall, { color: colors.error }]}>{error}</Text> : null}
      </View>

      <Modal visible={editing !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => { if (!busy) close(); }}>
        {/* The link field and Save sit low: the sheet scrolls them above the keyboard. */}
        <AndroidKeyboardSpace style={{ backgroundColor: colors.background }}>
          {/* Android: the sheet is a whole window and takes the page's light clock, so the green stays behind the clock. */}
          {Platform.OS === 'android' ? <View style={{ height: clock, backgroundColor: sc.surface.masthead }} /> : null}
          <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.container} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" testID="coach-type-editor">
            {pull}
            {Platform.OS === 'android' ? null : <View style={[styles.sheetTop, { backgroundColor: sc.surface.masthead }]} />}
            <Masthead underBar title={editing === 'new' ? 'New appointment type' : 'Edit appointment type'} />
            <View style={styles.body}>
              <View style={card}>
                <Text style={[label, styles.first]}>Name</Text>
                <TextInput value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} maxLength={120} accessibilityLabel="Name" style={input} testID="coach-type-name" />
                <Text style={label}>Description (optional)</Text>
                <TextInput value={draft.description} onChangeText={(description) => setDraft({ ...draft, description })} maxLength={2000} multiline accessibilityLabel="Description" style={[input, styles.long]} />
                <Text style={label}>Length in minutes</Text>
                <View style={styles.chips}>
                  {DURATIONS.map((m) => {
                    const selected = draft.duration === String(m);
                    return (
                      <Pressable key={m} onPress={() => setDraft({ ...draft, duration: String(m) })} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={`${m} minutes`} style={[styles.chip, { borderColor: selected ? sc.accent : colors.border, backgroundColor: selected ? sc.accent : 'transparent' }]}>
                        <Text style={[typography.body, { color: selected ? sc.textOnAccent : colors.textPrimary }]} maxFontSizeMultiplier={2}>{m}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <TextInput value={draft.duration} onChangeText={(duration) => setDraft({ ...draft, duration: duration.replace(/[^0-9]/g, '') })} keyboardType="number-pad" maxLength={3} accessibilityLabel="Length in minutes" style={input} testID="coach-type-duration" />
                <View style={styles.switchRow}>
                  <Text style={[typography.body, { color: colors.textPrimary, flex: 1 }]}>Confirm right away (no approval)</Text>
                  <Switch value={draft.autoApprove} onValueChange={(autoApprove) => setDraft({ ...draft, autoApprove })} {...track} accessibilityLabel="Confirm right away" testID="coach-type-auto" />
                </View>
                <View style={styles.switchRow}>
                  <Text style={[typography.body, { color: colors.textPrimary, flex: 1 }]}>Welcome call (new clients book this first)</Text>
                  <Switch value={draft.isWelcome} onValueChange={(isWelcome) => setDraft({ ...draft, isWelcome })} {...track} accessibilityLabel="Welcome call" testID="coach-type-welcome" />
                </View>
                {draft.isWelcome ? (
                  <Text style={[typography.bodySmall, grey]}>
                    Only one type can be the welcome call. Saving this one moves the welcome call here.
                  </Text>
                ) : null}
                <Text style={label}>Default call link (optional)</Text>
                <TextInput
                  value={draft.defaultLink}
                  onChangeText={(defaultLink) => setDraft({ ...draft, defaultLink })}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  maxLength={500}
                  placeholder="https://your-call-link"
                  placeholderTextColor={colors.textMuted}
                  accessibilityLabel="Default call link"
                  style={input}
                  testID="coach-type-link"
                />
                <Text style={[typography.bodySmall, grey, styles.hint]}>
                  Used for sessions of this type that have no other call link. Clients see it only on confirmed sessions.
                </Text>
              </View>
              {error ? <Text style={[typography.bodySmall, { color: colors.error }]} testID="coach-type-error" accessibilityLiveRegion="polite">{error}</Text> : null}
              <PrimaryButton label="Save" onPress={save} loading={busy} style={styles.save} testID="coach-type-save" />
              <Pressable onPress={close} disabled={busy} accessibilityRole="button" accessibilityLabel="Close" style={[outlined, styles.underSave]}>
                <Text style={buttonWord} maxFontSizeMultiplier={1.6}>Close</Text>
              </Pressable>
            </View>
          </ScrollView>
        </AndroidKeyboardSpace>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // Masthead steps out of the 24 at the sides.
  container: { paddingHorizontal: layout.gutter, paddingBottom: spacing['3xl'] },
  pull: { position: 'absolute', left: 0, right: 0, top: -1000, height: 1000 },
  // iPhone: a page sheet has no bar and no clock over the title, only its own round corners.
  sheetTop: { height: spacing.lg, marginHorizontal: -layout.gutter },
  body: { marginTop: layout.gutter, gap: spacing.md },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, padding: spacing.lg },
  close: { marginTop: spacing.xs },
  hint: { marginTop: spacing.sm },
  archived: { opacity: 0.6 },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  half: { flex: 1, paddingHorizontal: spacing.xs },
  gap: { marginTop: spacing.lg },
  save: { marginTop: spacing.md },
  outlined: { minHeight: 48, borderWidth: 1, borderRadius: radius.button, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, alignItems: 'center', justifyContent: 'center' },
  underSave: { minHeight: layout.buttonHeight },
  buttonText: { textAlign: 'center' },
  label: { ...typography.bodySmall, fontFamily: voiceFaces.semibold, marginTop: spacing.lg, marginBottom: spacing.sm },
  first: { marginTop: 0 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.input, padding: spacing.md, ...typography.body },
  long: { minHeight: 72 },
  // Five in a row; on a 320 phone four, and the fifth keeps their width.
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.sm },
  chip: { flexGrow: 1, flexBasis: 48, maxWidth: '22%', minHeight: layout.touchMin, borderWidth: 1, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', minHeight: layout.touchMin, marginTop: spacing.md, gap: spacing.md },
});
