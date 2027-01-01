/**
 * BulkInviteScreen: the coach's one way to invite clients by email
 * (INVITE-ONE-M; the old paste screen CoachBulkInvite is retired into it).
 *
 * Two input modes:
 *   - Paste: one invite per line, the email then an optional name and note
 *     after a comma or tab (parseInviteLines); a line of emails alone is a list.
 *   - CSV upload: pick a `.csv` via expo-document-picker, parse the first
 *     column (or an "email" header column if present).
 *
 * Every row is previewed (email, name, note, valid or invalid) before
 * sending. Submits to `POST /coach/invite-codes/bulk` with each row's name
 * and note (see `src/api/invites.ts`), then lists each email's result with
 * a copy of the failed list and a retry that puts the failed rows back,
 * names and notes included. What was not sent because it is no address stays
 * in the box as it was typed, also from a file (COACH-BUILDS). Style C (C7 C_create, the nearest drawing).
 * Until Get paid is finished no invite is mailed: FinishGetPaid stands in the
 * foot in place of Send, and what is typed stays (INVITE-STRIPE-STOP-M).
 */

import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import {
  invitesApi,
  isValidEmail,
  MAX_BULK_EMAILS,
  normaliseEmail,
  parseCsvEmails,
  parseInviteLines,
  type PastedInvite,
} from '../../api/invites';
import type {
  BulkInviteResult,
  BulkInviteResultStatus,
} from '../../types/invites';
import FinishGetPaid from '../../components/coach/setup/FinishGetPaid';
import { useShareStop } from '../../lib/coachSetup/shareStop';
import { useTheme } from '../../theme/ThemeProvider';
import { layout, radius, typography } from '../../theme/tokens';
import { Screen } from '../../ui/layout/Screen';
import { PrimaryButton } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { isConnectionFailure } from '../../ui/states/QuietStates';
import { Chips, Masthead, Notice } from './meals/mealUi';
import { errorMessage } from '../../types/common';

type InputMode = 'paste' | 'csv';

const MESSAGE_MAX = 500;
const CONFIRM_THRESHOLD = 50;
/** The server's limits on one row (BulkInviteRowDto). */
const NAME_MAX = 120;
const NOTE_MAX = 500;
/** Rows drawn in the preview; the rest are counted. */
const PREVIEW_MAX = MAX_BULK_EMAILS;

interface PreviewRow extends PastedInvite {
  valid: boolean;
}

interface ParsedInput {
  rows: PreviewRow[];
  valid: PastedInvite[];
  invalidCount: number;
}

/** A row with the words it was read from: the whole line, or its own word in a line of addresses. */
interface TypedInvite extends PastedInvite {
  typed: string;
}

/**
 * Sanitize a row for display: strip control chars and shorten to a hard
 * cap. React Native `Text` is not HTML, but we still don't want to surface
 * raw control characters or 10kB pasted blobs in the preview list.
 */
function sanitizeForDisplay(raw: string, max = 120): string {
  let out = '';
  for (let i = 0; i < raw.length && out.length < max; i++) {
    const c = raw.charCodeAt(i);
    if (c < 0x20 || c === 0x7f) continue;
    out += raw[i];
  }
  return out;
}

/** Validate and dedupe (first email wins), keeping every row for the preview; `refused` are rows the server did not take. */
function splitValid(invites: PastedInvite[], refused?: ReadonlySet<string>): ParsedInput {
  const rows: PreviewRow[] = [];
  const valid: PastedInvite[] = [];
  const seen = new Set<string>();
  for (const invite of invites) {
    const ok =
      isValidEmail(invite.email) &&
      (invite.name?.length ?? 0) <= NAME_MAX &&
      (invite.note?.length ?? 0) <= NOTE_MAX &&
      !refused?.has(toLine({ ...invite, email: normaliseEmail(invite.email) }));
    if (ok) {
      const email = normaliseEmail(invite.email);
      if (seen.has(email)) continue;
      seen.add(email);
      const row = { ...invite, email };
      valid.push(row);
      rows.push({ ...row, valid: true });
    } else {
      rows.push({
        email: sanitizeForDisplay(invite.email),
        name: invite.name && sanitizeForDisplay(invite.name),
        note: invite.note && sanitizeForDisplay(invite.note),
        valid: false,
      });
    }
  }
  return { rows, valid, invalidCount: rows.length - valid.length };
}

function parsePaste(raw: string, refused?: ReadonlySet<string>): ParsedInput {
  return splitValid(parseInviteLines(raw), refused);
}

/** parseInviteLines reads each line by itself, so its rows are the same line by line. */
function typedInvites(raw: string): TypedInvite[] {
  return raw.split(/\r?\n/).flatMap((line) => {
    const rows = parseInviteLines(line);
    return rows.map((row) => ({ ...row, typed: rows.length > 1 ? row.email : line }));
  });
}

/**
 * The lines that were not sent, one under the other, ready for the box. Nobody in `sent` comes back with them, also
 * when the address stands a second time in a line with a mistake, or beside another one in a cell of a file.
 */
function notSent(invites: TypedInvite[], sent: PastedInvite[], refused: ReadonlySet<string>): string {
  const gone = new Set(sent.map((r) => r.email));
  return invites
    .filter((invite) => splitValid([invite], refused).invalidCount > 0)
    .flatMap(({ typed }) => {
      const rows = parseInviteLines(typed);
      const left = rows.filter((r) => !gone.has(normaliseEmail(r.email)));
      return left.length === rows.length ? [typed] : left.map(toLine);
    })
    .join('\n');
}

/** A row back as a pasted line, so a retry keeps its name and note. */
function toLine({ email, name, note }: PastedInvite): string {
  if (note) return `${email}, ${name ?? ''}, ${note}`;
  return name ? `${email}, ${name}` : email;
}

/** What is known after a Send that did not answer with results, and the page's words for it. */
type SendProblem = 'rows' | 'refused' | 'unknown' | 'failed';
const KEPT = 'Could not send invites. Your email list is still here.';
const SEND_PROBLEM: Record<SendProblem, string> = {
  rows: `${KEPT} Fix the rows marked invalid, or send the rest.`,
  refused: `${KEPT} Try again in a moment.`,
  unknown: 'Some invites may have gone out. Check the list before you send again.',
  failed: `${KEPT} Check your connection and try sending the invites again.`,
};

/** The rows a 400 names ("rows.1.email must be an email"), counted from 0 in the list that was sent. */
function refusedRows(message: unknown): number[] {
  return (Array.isArray(message) ? message : []).flatMap((m) => /^rows\.(\d+)\./.exec(String(m))?.[1] ?? []).map(Number);
}

export default function BulkInviteScreen() {
  const { semanticColors: sc, colors } = useTheme();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const scrollRef = useRef<ScrollView>(null);
  const { state: share } = useShareStop(navigation);
  const open = useRef(false); // for the yes to "Send 51 invites?", which can come after the answer has turned
  open.current = share === 'open';

  const [mode, setMode] = useState<InputMode>('paste');
  const [paste, setPaste] = useState('');
  const [csvSummary, setCsvSummary] = useState<string | null>(null);
  const [csvEmails, setCsvEmails] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [problem, setProblem] = useState<{ kind: SendProblem; id: number } | null>(null);
  const answers = useRef(0);
  const seen = useRef(0); // the answer the page has gone to
  const [refused, setRefused] = useState<ReadonlySet<string>>(new Set());
  const [pickingCsv, setPickingCsv] = useState(false);
  const [results, setResults] = useState<BulkInviteResult[] | null>(null);
  const [lastSend, setLastSend] = useState<{ rows: PastedInvite[]; message: string } | null>(null);

  const parsed: ParsedInput = useMemo(() => {
    if (mode === 'csv') return splitValid(csvEmails.map((email) => ({ email })), refused);
    return parsePaste(paste, refused);
  }, [mode, paste, csvEmails, refused]);

  const validCount = parsed.valid.length;
  const overCap = validCount > MAX_BULK_EMAILS;
  const messageTooLong = message.length > MESSAGE_MAX;

  const onPickCsv = useCallback(async () => {
    setPickingCsv(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', '*/*'],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const asset = result.assets?.[0];
      if (!asset) return;
      const response = await fetch(asset.uri);
      const text = await response.text();
      const emails = parseCsvEmails(text);
      setCsvEmails(emails);
      setCsvSummary(`${asset.name ?? 'CSV'} — ${emails.length} rows`);
    } catch (err) {
      console.error('BulkInviteScreen: CSV import failed', errorMessage(err));
      Alert.alert(
        'Could not read CSV',
        'That file could not be read. Pick a .csv file and try again.',
      );
    } finally {
      setPickingCsv(false);
    }
  }, []);

  const doSubmit = useCallback(async () => {
    if (parsed.valid.length === 0 || !open.current) return;
    const sent = { rows: parsed.valid, message: message.trim() };
    const typed = mode === 'csv' ? csvEmails.map((email) => ({ email, typed: email })) : typedInvites(paste);
    const left = notSent(typed, sent.rows, refused);
    setSubmitting(true);
    setProblem(null);
    try {
      const res = await invitesApi.bulkInvite(sent.rows, sent.message || undefined);
      void HapticService.success();
      setLastSend(sent);
      setResults(res.results);
      // What was sent goes, so a second tap invites nobody twice. An address with a mistake stays, to be mended in the box.
      if (left) setMode('paste');
      setPaste(left);
      setCsvEmails([]);
      setCsvSummary(null);
      setMessage('');
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    } catch (err) {
      console.error('BulkInviteScreen: bulk send failed', errorMessage(err));
      void HapticService.error();
      const answer = (err as { response?: { status?: number; data?: { message?: unknown } } })?.response;
      const status = answer?.status ?? 0;
      const rows = status === 400 ? refusedRows(answer?.data?.message).flatMap((i) => sent.rows[i] ?? []) : [];
      if (rows.length > 0) setRefused((prev) => new Set([...prev, ...rows.map(toLine)]));
      // The server sends row by row: with no answer, or one that broke off (5xx), nobody knows how far it came.
      const kind = rows.length > 0 ? 'rows' : status >= 500 || isConnectionFailure(err) ? 'unknown' : status > 0 ? 'refused' : 'failed';
      answers.current += 1;
      setProblem({ kind, id: answers.current });
    } finally {
      setSubmitting(false);
    }
  }, [parsed.valid, message, mode, paste, csvEmails, refused]);

  const onSubmit = useCallback(() => {
    if (validCount === 0) return;
    if (overCap) {
      Alert.alert(
        'Too many emails',
        `Max ${MAX_BULK_EMAILS} per send. Remove ${validCount - MAX_BULK_EMAILS} and try again.`,
      );
      return;
    }
    if (messageTooLong) {
      Alert.alert('Message too long', `Max ${MESSAGE_MAX} characters.`);
      return;
    }
    if (validCount > CONFIRM_THRESHOLD) {
      Alert.alert(
        `Send ${validCount} invites?`,
        'Confirm before queuing the emails. This cannot be undone.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Send', style: 'destructive', onPress: doSubmit },
        ],
      );
      return;
    }
    void doSubmit();
  }, [validCount, overCap, messageTooLong, doSubmit]);

  const failed = useMemo(
    () => (results ?? []).filter((r) => r.status === 'failed'),
    [results],
  );
  const sentRow = useMemo(
    () => new Map((lastSend?.rows ?? []).map((r) => [r.email, r])),
    [lastSend],
  );

  const onCopyFailed = useCallback(async () => {
    if (failed.length === 0) return;
    await Clipboard.setStringAsync(failed.map((r) => r.email).join('\n'));
    Alert.alert('Copied', `${failed.length} failed emails copied.`);
  }, [failed]);

  const onRetryFailed = useCallback(() => {
    if (failed.length === 0) return;
    setMode('paste');
    const rows = failed.map((r) => toLine(sentRow.get(r.email) ?? { email: r.email })).join('\n');
    setPaste((kept) => (kept.trim() ? `${rows}\n${kept}` : rows));
    setMessage(lastSend?.message ?? '');
    setResults(null);
  }, [failed, sentRow, lastSend]);

  const onMode = useCallback((next: InputMode) => {
    setMode(next);
    setProblem(null);
  }, []);

  /** A phone tells every later change of the answer's place too, when the coach has gone back up to the rows. */
  const seeAnswer = () => {
    if (!problem || seen.current === problem.id) return;
    seen.current = problem.id;
    scrollRef.current?.scrollToEnd({ animated: true });
  };

  const field = [styles.field, { borderColor: sc.border, backgroundColor: sc.bgSurface, color: sc.textPrimary }];
  const card = [styles.card, { borderColor: sc.border, backgroundColor: sc.bgSurface }];
  const label = [typography.eyebrow, styles.label, { color: sc.textMuted }];
  const muted = [typography.bodySmall, { color: sc.textMuted }];
  const shown = parsed.rows.slice(0, PREVIEW_MAX);

  return (
    <Screen
      edges={[]}
      scrollRef={scrollRef}
      contentStyle={styles.content}
      footer={share === 'stop' ? <FinishGetPaid navigation={navigation} /> : (
        <PrimaryButton
          label={`Send ${validCount} invite${validCount === 1 ? '' : 's'}`}
          accessibilityLabel={`Send ${validCount} invites`}
          onPress={onSubmit}
          loading={submitting}
          disabled={validCount === 0 || overCap || messageTooLong || share === 'checking'}
          testID="bulk-submit"
        />
      )}
    >
      <Masthead
        title="Invite clients by email"
        sub="Paste a list of emails or upload a CSV. Each invitee gets an email with a unique link that opens this app and links them to you."
        onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
      >
        <Chips<InputMode>
          label="Invite clients by email"
          items={[['paste', 'Paste'], ['csv', 'Upload CSV']]}
          value={mode}
          onChange={onMode}
        />
      </Masthead>

      {results ? (
        <View style={card} testID="bulk-results">
          <Text accessibilityRole="header" style={[typography.h2, { color: sc.textPrimary }]}>Send summary</Text>
          {results.map((r, idx) => {
            const name = sentRow.get(r.email)?.name;
            return (
              <View
                key={`${r.email}-${idx}`}
                style={[styles.row, idx > 0 && styles.rowLine, { borderColor: sc.border }]}
                testID={`bulk-result-${r.status}`}
              >
                <Text style={[typography.bodyMd, { color: sc.textPrimary }]}>{r.email}</Text>
                <View style={styles.rowMeta}>
                  <ResultPill status={r.status} />
                  {name ? <Text style={[muted, styles.rowName]}>{name}</Text> : null}
                </View>
              </View>
            );
          })}
          {failed.length > 0 && (
            <View style={styles.failedActions}>
              <OutlineButton label="Copy failed list" a11y="Copy failed emails" onPress={onCopyFailed} testID="bulk-copy-failed" />
              <OutlineButton label={`Retry ${failed.length}`} a11y="Retry failed emails" onPress={onRetryFailed} disabled={share !== 'open'} testID="bulk-retry-failed" />
            </View>
          )}
        </View>
      ) : null}

      {mode === 'paste' ? (
        <View>
          <Text style={label}>Emails</Text>
          {/* Over the box: under it the foot cut the sentence in two (COACH-WORDS-M). */}
          <Text style={[muted, styles.hint]} testID="bulk-paste-hint">
            One per line, or comma / tab separated with optional name and note.
          </Text>
          <TextInput
            accessibilityLabel="Paste emails"
            value={paste}
            onChangeText={(t) => { setPaste(t); setProblem(null); }}
            multiline
            numberOfLines={6}
            placeholder={'alice@example.com, Alice\nbob@example.com\n...'}
            placeholderTextColor={sc.textMuted}
            style={[field, styles.paste]}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            testID="bulk-paste-input"
          />
        </View>
      ) : (
        <View>
          <Text style={label}>CSV file</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Pick CSV file"
            onPress={onPickCsv}
            disabled={pickingCsv}
            style={({ pressed }) => [field, styles.upload, pressed && styles.pressed]}
            testID="bulk-csv-pick"
          >
            {pickingCsv ? (
              <ActivityIndicator color={sc.accent} />
            ) : (
              <Text style={[typography.bodyMd, { color: sc.textPrimary }]}>
                {csvSummary ?? 'Choose .csv file'}
              </Text>
            )}
          </Pressable>
          <Text style={[muted, styles.helper]}>
            First column or the column named "email" is used. Headers are
            detected automatically.
          </Text>
        </View>
      )}

      {parsed.rows.length > 0 && (
        <View style={card} testID="bulk-parsed-summary">
          <Text accessibilityRole="header" style={[typography.h2, { color: sc.textPrimary }]}>
            Parsed rows ({parsed.rows.length})
          </Text>
          <Text style={[typography.bodySmall, { color: overCap || parsed.invalidCount > 0 ? colors.error : sc.textMuted }]}>
            {validCount} valid
            {parsed.invalidCount > 0 ? ` · ${parsed.invalidCount} invalid` : ''}
            {overCap ? ` · over cap (max ${MAX_BULK_EMAILS})` : ''}
          </Text>
          {shown.map((r, idx) => (
            <View
              key={`${r.email}-${idx}`}
              style={[styles.row, idx > 0 && styles.rowLine, { borderColor: sc.border }]}
              testID={r.valid ? 'bulk-row-valid' : 'bulk-row-invalid'}
            >
              <Text style={[typography.bodyMd, { color: r.valid ? sc.textPrimary : colors.error }]}>{r.email}</Text>
              <View style={styles.rowMeta}>
                <Text
                  style={[
                    typography.caption,
                    styles.badge,
                    r.valid
                      ? { color: sc.textOnAccent, backgroundColor: sc.accent }
                      : { color: colors.error, borderColor: colors.error, borderWidth: 1 },
                  ]}
                >
                  {r.valid ? 'valid' : 'invalid'}
                </Text>
                {r.name ? <Text style={[muted, styles.rowName]}>{r.name}</Text> : null}
              </View>
              {r.note ? <Text style={muted}>{r.note}</Text> : null}
            </View>
          ))}
          {parsed.rows.length > PREVIEW_MAX && (
            <Text style={muted}>+{parsed.rows.length - PREVIEW_MAX} more</Text>
          )}
        </View>
      )}

      <View>
        <Text style={label}>Message (optional)</Text>
        <TextInput
          accessibilityLabel="Optional message"
          value={message}
          onChangeText={setMessage}
          multiline
          numberOfLines={3}
          maxLength={MESSAGE_MAX + 50}
          placeholder="Hey — joining me on TGP Fitness, here's your invite."
          placeholderTextColor={sc.textMuted}
          style={[field, styles.message]}
          testID="bulk-message-input"
        />
        <Text style={[muted, styles.helper, messageTooLong && { color: colors.error }]}>
          {message.length}/{MESSAGE_MAX}
        </Text>
      </View>

      {problem ? (
        // The last thing on the page, under a preview of up to 100 rows: the page goes to it, once for each answer.
        <View key={problem.id} testID="bulk-send-failed" accessibilityLiveRegion="polite" style={styles.answer} onLayout={seeAnswer}>
          <Notice icon={problem.kind === 'failed' || problem.kind === 'unknown' ? 'cloud-offline-outline' : 'alert-circle-outline'}>
            {SEND_PROBLEM[problem.kind]}
          </Notice>
          {problem.kind === 'unknown' ? (
            <OutlineButton label="Emailed invites" a11y="Emailed invites" onPress={() => navigation.navigate('CoachInvites')} testID="bulk-check-list" />
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}

function OutlineButton({ label, a11y, onPress, disabled, testID }: { label: string; a11y: string; onPress: () => void; disabled?: boolean; testID: string }) {
  const { semanticColors: sc } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.outline, { borderColor: sc.accent }, disabled && styles.waits, pressed && styles.pressed]}
      testID={testID}
    >
      <Text style={[typography.bodyMd, { color: sc.accentText }]}>{label}</Text>
    </Pressable>
  );
}

function ResultPill({ status }: { status: BulkInviteResultStatus }) {
  const { semanticColors: sc, colors } = useTheme();
  const label =
    status === 'created' ? 'Sent' : status === 'reused' ? 'Reused' : 'Failed';
  const icon = status === 'failed' ? 'alert-circle-outline' : 'checkmark-circle-outline';
  const ink = status === 'failed' ? colors.error : sc.accentText;
  return (
    <View style={styles.pill}>
      <Ionicons name={icon} size={16} color={ink} />
      <Text style={[typography.caption, { color: ink }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16 },
  answer: { gap: 8 },
  label: { marginBottom: 8 },
  field: {
    borderWidth: 1,
    borderRadius: radius.input,
    paddingHorizontal: 16,
    paddingVertical: 14,
    ...typography.body,
  },
  paste: { minHeight: 150, textAlignVertical: 'top' },
  message: { minHeight: 90, textAlignVertical: 'top' },
  upload: { minHeight: layout.buttonHeight, alignItems: 'center', justifyContent: 'center', borderStyle: 'dashed' },
  helper: { marginTop: 6 },
  hint: { marginBottom: 8 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, padding: 20, gap: 4 },
  // Email on its own line (full width, so it wraps less), then the badge and the name, then the note.
  row: { gap: 4, paddingVertical: 12 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth },
  rowMeta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  rowName: { flexShrink: 1 },
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.chip, overflow: 'hidden' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  // Two buttons side by side, each as wide as its words; when both do not fit, each takes its own full-width line.
  failedActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  outline: {
    flexGrow: 1,
    flexShrink: 0,
    flexBasis: 'auto',
    minHeight: layout.touchMin + 4,
    borderWidth: 1,
    borderRadius: radius.button,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  pressed: { opacity: 0.6 },
  waits: { opacity: 0.5 },
});

// Exported for tests.
export const __test = {
  parsePaste,
  splitValid,
  toLine,
  MESSAGE_MAX,
  CONFIRM_THRESHOLD,
};
