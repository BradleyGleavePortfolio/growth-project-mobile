/**
 * BroadcastComposerScreen — write one message and send it to many clients:
 * all clients, or the clients with a tag, on a package or on a program
 * (GET /coach/broadcasts/segment-options). Send now, schedule it, or repeat it
 * daily / weekly / monthly at a set time. The live count comes from
 * POST /coach/broadcasts/preview; sending is POST /coach/broadcasts with an
 * Idempotency-Key, so a retried tap never sends twice.
 *
 * Each client gets the message in their own coach thread, with their first
 * name for the mark the coach typed (messageWords.ts, as in a package).
 *
 * SEVERAL-PICK-M: opened with `ids` it goes to these clients, picked by hand on the client list: the row "To" stands in
 * the place of the audience, who does not get it is said by name, and after sending the client list says so. Opened from
 * Broadcasts it is what it was. Both wear the green top and white cards.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { StackActions, useNavigation, usePreventRemove, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { broadcastErrorMessage, broadcastsApi, broadcastsOff, type SegmentOptions } from '../../../api/broadcastsApi';
import { layout, radius, spacing, typography } from '../../../theme/tokens';
import { useTheme } from '../../../theme/ThemeProvider';
import { PrimaryButton } from '../../../ui/buttons/PrimaryButton';
import { Screen } from '../../../ui/layout/Screen';
import { Masthead, mealStyles as ms } from '../meals/mealUi';
import { NAME, wordsToKeep } from '../payments/contents/messageWords';
import { PickedLeftOut, PickedTo } from '../several/PickedTo';
import { doneLine, useQuietInk } from '../several/several';
import { usePickedLook } from '../several/usePickedLook';
import {
  BODY_MAX,
  WEEKDAYS_SHORT,
  audienceReady,
  deviceTimeZone,
  describeRepeat,
  formatLocalTime,
  formatWhen,
  recurrenceFor,
  segmentFor,
  toLocalTime,
  type Audience,
  type AudienceKind,
  type RepeatChoice,
  type RepeatKind,
} from './broadcastFormat';
import { useBroadcastSend } from './useBroadcastSend';

const AUDIENCE_LABELS: Record<AudienceKind, string> = { all: 'All clients', tag: 'Tag', package: 'Package', program: 'Program', client: 'Picked' };
const REPEAT_LABELS: Record<RepeatKind, string> = { none: 'Does not repeat', daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' };
const MAX_LEAD_MS = 365 * 86_400_000;

function optionValues(kind: AudienceKind, o: SegmentOptions | undefined): Array<{ value: string; label: string }> {
  if (!o) return [];
  if (kind === 'tag') return o.tags.map((t) => ({ value: t.tag, label: `${t.tag} (${t.client_count})` }));
  if (kind === 'package') return o.packages.map((p) => ({ value: p.id, label: p.name }));
  if (kind === 'program') return o.programs.map((p) => ({ value: p.id, label: p.name }));
  return [];
}

/** First problem with the form, in plain words, or null when it can be sent. */
export function composerProblem(input: {
  body: string;
  audience: Audience;
  later: boolean;
  sendAt: Date | null;
  repeat: RepeatChoice;
  now: Date;
}): string | null {
  const text = input.body.trim();
  if (text.length === 0) return 'Write the message first.';
  if (text.length > BODY_MAX) return `Shorten the message to ${BODY_MAX} characters or fewer.`;
  const { wrong } = wordsToKeep(text, BODY_MAX);
  if (wrong) return wrong;
  if (!audienceReady(input.audience)) return `Pick at least one ${input.audience.kind} for the audience.`;
  if (input.later) {
    if (!input.sendAt) return 'Pick a date and time to send it.';
    if (input.sendAt.getTime() <= input.now.getTime()) return 'Pick a time later than now, or choose Send now.';
    if (input.sendAt.getTime() > input.now.getTime() + MAX_LEAD_MS) return 'Pick a time within the next 12 months.';
  }
  if (input.repeat.kind === 'weekly' && input.repeat.weekdays.length === 0) return 'Pick at least one day of the week.';
  if (input.repeat.kind === 'monthly' && !(input.repeat.monthDay >= 1 && input.repeat.monthDay <= 31)) return 'Pick a day of the month from 1 to 31.';
  return null;
}

export default function BroadcastComposerScreen({ route }: { route?: { params?: { ids?: string[] } } }) {
  const { colors, semanticColors: sc } = useTheme();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const picked = route?.params?.ids;
  const [body, setBody] = useState('');
  const [chosen, setAudience] = useState<Audience>({ kind: 'all', values: [] });
  const audience = useMemo<Audience>(() => (picked ? { kind: 'client', values: picked } : chosen), [picked, chosen]);
  const [later, setLater] = useState(false);
  const [sendAt, setSendAt] = useState<Date | null>(null);
  const [repeat, setRepeat] = useState<RepeatChoice>({ kind: 'none', localTime: '09:00', weekdays: [new Date().getDay()], monthDay: new Date().getDate() });
  const [picker, setPicker] = useState<'date' | 'time' | 'repeatTime' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const options = useQuery({ queryKey: ['broadcasts', 'segment-options'], queryFn: () => broadcastsApi.segmentOptions() });
  const segment = useMemo(() => segmentFor(audience), [audience]);
  const ready = audienceReady(audience);
  const { preview, count, looking, lookAgain, page } = usePickedLook(segment, picked, ready);
  const atPress = useRef<{ count?: number; planned: boolean }>({ planned: false }); // what the line after sending is made from

  const recurrence = recurrenceFor(repeat);
  const { send, isPending, sent } = useBroadcastSend(
    { body: wordsToKeep(body, BODY_MAX).kept, segment, timezone: deviceTimeZone(), send_at: later && sendAt ? sendAt.toISOString() : null, recurrence },
    (err) => setFormError(broadcastErrorMessage(err, repeat.kind === 'none' && !later ? 'sent' : 'scheduled')),
  );

  usePreventRemove(body.length > 0 && !sent, ({ data }) => {
    Alert.alert('Discard this message?', 'Leaving removes the text from this message.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  // Leave only after the successful send has disabled the native-stack guard.
  useEffect(() => {
    if (!sent) return;
    if (picked) navigation.dispatch(StackActions.popTo('ClientsList', { said: doneLine(sent, atPress.current.planned, atPress.current.count) }));
    else navigation.goBack();
  }, [sent]); // eslint-disable-line react-hooks/exhaustive-deps -- once

  const whoOf = (n: number | undefined) => (n === undefined ? 'the selected clients' : n === 1 ? '1 client' : `${n} clients`);

  const onSubmit = () => {
    if (isPending || looking) return;
    const problem = composerProblem({ body, audience, later, sendAt, repeat, now: new Date() });
    if (problem) {
      setFormError(problem);
      return;
    }
    if (count === 0) {
      setFormError('No clients match this audience right now. Pick a wider audience.');
      return;
    }
    setFormError(null);
    if (!picked) {
      ask(whoOf(count));
      return;
    }
    void lookAgain().then((now) => {
      if (!now || !navigation.isFocused()) return;
      atPress.current = { count: now.count, planned: later || repeat.kind !== 'none' };
      ask(whoOf(now.count));
    });
  };

  const ask = (who: string) => {
    const title = recurrence
      ? `Repeat this for ${who}?`
      : later && sendAt
        ? `Schedule for ${who}?`
        : `Send to ${who} now?`;
    const detail = recurrence
      ? `${describeRepeat(recurrence)}${later && sendAt ? `, starting ${formatWhen(sendAt.toISOString())}` : ''}. Each client gets it in their own thread.`
      : later && sendAt
        ? `It goes out ${formatWhen(sendAt.toISOString())}. Each client gets it in their own thread.`
        : 'Each client gets it in their own thread now. If a client picked quiet hours, the phone stays silent until they end.';
    Alert.alert(title, detail, [
      { text: 'Not yet', style: 'cancel' },
      { text: recurrence ? 'Start' : later ? 'Schedule' : 'Send', onPress: send },
    ]);
  };

  const onPick = (_e: DateTimePickerEvent, picked?: Date) => {
    const which = picker;
    setPicker(Platform.OS === 'ios' ? which : null);
    if (!picked || held) return;
    if (which === 'repeatTime') {
      setRepeat((r) => ({ ...r, localTime: toLocalTime(picked) }));
      return;
    }
    const next = new Date(sendAt ?? Date.now() + 3_600_000);
    if (which === 'date') next.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
    else next.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
    setSendAt(next);
  };

  const muted = { color: useQuietInk() };
  const chip = (selected: boolean) => [styles.chip, { borderColor: selected ? sc.accent : sc.border }, selected && styles.chipOn];
  const chipText = (selected: boolean) => [typography.bodySmall, selected && styles.chipTextOn, { color: selected ? sc.accentText : sc.textPrimary }];
  const card = [ms.card, styles.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }];
  const masthead = <Masthead title="New message" sub={picked ? 'Each client gets it in their own chat.' : undefined} onBack={() => navigation.goBack()} />;

  if (options.isError && broadcastsOff(options.error)) {
    return (
      <Screen edges={['bottom']} contentStyle={styles.content}>
        {masthead}
        <Text style={[typography.body, muted]} testID="composer-off">
          Broadcasts are not available on this account yet. One-to-one messages with clients work as usual.
        </Text>
      </Screen>
    );
  }

  const kinds: AudienceKind[] = ['all', ...(['tag', 'package', 'program'] as const).filter((k) => optionValues(k, options.data).length > 0)];
  const values = optionValues(audience.kind, options.data);
  const [rh, rm] = repeat.localTime.split(':').map(Number);
  const pickerValue = picker === 'repeatTime' ? new Date(2000, 0, 1, rh, rm) : sendAt ?? new Date(Date.now() + 3_600_000);
  // Shown under the control that opened it. Android opens a dialog; iOS shows
  // the picker inline with a Done button.
  const pickerFor = (which: Array<'date' | 'time' | 'repeatTime'>) =>
    picker && which.includes(picker) ? (
      <View>
        <DateTimePicker
          key={picker}
          value={pickerValue}
          mode={picker === 'date' ? 'date' : 'time'}
          display={Platform.OS === 'ios' ? (picker === 'date' ? 'inline' : 'spinner') : 'default'}
          minimumDate={picker === 'date' ? new Date() : undefined}
          onChange={onPick}
          testID="composer-picker"
        />
        {Platform.OS === 'ios' ? (
          <Pressable onPress={() => setPicker(null)} accessibilityRole="button" accessibilityLabel="Done choosing" style={[chip(false), { alignSelf: 'flex-end' }]} testID="composer-picker-done">
            <Text style={chipText(false)}>Done</Text>
          </Pressable>
        ) : null}
      </View>
    ) : null;

  const held = (!!picked && (isPending || looking)) || undefined; // what was looked at and what goes out are one
  const countLine = (
    <Text style={[typography.bodySmall, { color: sc.textPrimary, marginTop: picked ? 0 : spacing.sm }]} accessibilityLiveRegion="polite" testID="composer-count">
      {!ready
        ? 'Pick who gets it.'
        : preview.isLoading
          ? 'Counting clients.'
          : preview.isError
            ? `The client count did not load. ${broadcastErrorMessage(preview.error, 'counted')}`
            : `Goes to ${count ?? 0} of ${preview.data?.roster_size ?? 0} ${preview.data?.roster_size === 1 ? 'client' : 'clients'}.${preview.data?.excluded_blocked_count ? ` ${preview.data.excluded_blocked_count} who blocked messages are left out.` : ''}`}
    </Text>
  );
  return (
    <Screen edges={['bottom']} contentStyle={styles.content} scrollRef={page} testID="broadcast-composer" footer={<>
      {formError ? (
        <Text style={[typography.bodySmall, { color: colors.error }]} accessibilityLiveRegion="polite" testID="composer-error">
          {formError}
        </Text>
      ) : null}
      {/* Every picked client is left out: the button waits, and the row "To" says why. */}
      <PrimaryButton onPress={onSubmit} loading={looking} busy={isPending || looking} disabled={isPending || (!!picked && count === 0)} wrap testID="composer-send"
        accessibilityLabel={picked ? undefined : 'Review and send broadcast'}
        label={isPending ? 'Sending' : repeat.kind !== 'none' ? 'Start repeating' : later ? 'Schedule' : picked && count ? `Send to ${whoOf(count)}` : 'Send now'} />
    </>}>
      {masthead}
      {/* Who is left out stands under the names, not under the text: on a small phone it would be out of sight there. */}
      {picked ? <><PickedTo ids={picked} held={!!held} />{count === undefined ? countLine : null}<PickedLeftOut ids={picked} preview={preview.data} /></> : (
        <View style={card}>
          <Text style={[styles.label, muted]}>Send to</Text>
          <View style={styles.wrap}>
            {kinds.map((k) => (
              <Pressable key={k} onPress={() => setAudience({ kind: k, values: [] })} accessibilityRole="button" accessibilityState={{ selected: audience.kind === k }} accessibilityLabel={`Send to ${AUDIENCE_LABELS[k]}`} style={chip(audience.kind === k)} testID={`composer-audience-${k}`}>
                <Text style={chipText(audience.kind === k)}>{AUDIENCE_LABELS[k]}</Text>
              </Pressable>
            ))}
          </View>
          {options.isLoading ? <ActivityIndicator style={{ marginTop: spacing.sm }} color={sc.textMuted} /> : null}
          {options.isError ? (
            <Text style={[typography.bodySmall, muted, { marginTop: spacing.sm }]}>
              {`Tags, packages and programs did not load. ${broadcastErrorMessage(options.error, 'loaded')}`}
            </Text>
          ) : null}
          {audience.kind !== 'all' ? (
            <View style={styles.wrap}>
              {values.map((v) => {
                const on = audience.values.includes(v.value);
                return (
                  <Pressable
                    key={v.value}
                    onPress={() => setAudience((a) => ({ ...a, values: on ? a.values.filter((x) => x !== v.value) : [...a.values, v.value] }))}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={v.label}
                    style={chip(on)}
                    testID={`composer-value-${v.value}`}
                  >
                    <Text style={chipText(on)}>{v.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          {countLine}
        </View>
      )}

      <View>
        <Text style={[styles.label, muted]}>Message</Text>
        <TextInput
          value={body}
          onChangeText={setBody}
          editable={!looking}
          multiline
          maxLength={BODY_MAX}
          placeholder="Gym closed Monday, do the home plan."
          placeholderTextColor={sc.textMuted}
          accessibilityLabel="Broadcast message"
          style={[styles.input, styles.body, { color: sc.textPrimary, borderColor: sc.border, backgroundColor: sc.bgSurface }]}
          testID="composer-body"
        />
        <Text style={[typography.bodySmall, muted]}>
          {body.length} of {BODY_MAX}. Type {NAME} to greet each client by first name.
        </Text>
      </View>

      <View style={card}>
        <Text style={[styles.label, muted]}>When</Text>
        <View style={styles.wrap}>
          <Pressable disabled={held} onPress={() => setLater(false)} accessibilityRole="button" accessibilityState={{ selected: !later }} accessibilityLabel={repeat.kind === 'none' ? 'Send now' : 'Start now'} style={chip(!later)} testID="composer-now">
            <Text style={chipText(!later)}>{repeat.kind === 'none' ? 'Send now' : 'Start now'}</Text>
          </Pressable>
          <Pressable disabled={held} onPress={() => { setLater(true); if (!sendAt) setSendAt(new Date(Date.now() + 3_600_000)); }} accessibilityRole="button" accessibilityState={{ selected: later }} accessibilityLabel={repeat.kind === 'none' ? 'Schedule for later' : 'Start later'} style={chip(later)} testID="composer-later">
            <Text style={chipText(later)}>{repeat.kind === 'none' ? 'Schedule' : 'Start later'}</Text>
          </Pressable>
        </View>
        {later && sendAt ? (
          <View style={styles.wrap}>
            <Pressable disabled={held} onPress={() => setPicker('date')} accessibilityRole="button" accessibilityLabel={`Date, ${formatWhen(sendAt.toISOString())}`} style={chip(false)} testID="composer-date">
              <Text style={chipText(false)}>{sendAt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</Text>
            </Pressable>
            <Pressable disabled={held} onPress={() => setPicker('time')} accessibilityRole="button" accessibilityLabel="Time" style={chip(false)} testID="composer-time">
              <Text style={chipText(false)}>{formatLocalTime(toLocalTime(sendAt))}</Text>
            </Pressable>
          </View>
        ) : null}
        {later ? pickerFor(['date', 'time']) : null}
        <View style={[styles.rule, { borderTopColor: sc.border }]} />
        <Text style={[styles.label, muted]}>Repeat</Text>
        <View style={styles.wrap}>
          {(Object.keys(REPEAT_LABELS) as RepeatKind[]).map((k) => (
            <Pressable disabled={held} key={k} onPress={() => setRepeat((r) => ({ ...r, kind: k }))} accessibilityRole="button" accessibilityState={{ selected: repeat.kind === k }} accessibilityLabel={REPEAT_LABELS[k]} style={chip(repeat.kind === k)} testID={`composer-repeat-${k}`}>
              <Text style={chipText(repeat.kind === k)}>{REPEAT_LABELS[k]}</Text>
            </Pressable>
          ))}
        </View>
        {repeat.kind === 'weekly' ? (
          <View style={styles.wrap}>
            {WEEKDAYS_SHORT.map((d, i) => {
              const on = repeat.weekdays.includes(i);
              return (
                <Pressable disabled={held} key={d} onPress={() => setRepeat((r) => ({ ...r, weekdays: on ? r.weekdays.filter((x) => x !== i) : [...r.weekdays, i] }))} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={d} style={chip(on)} testID={`composer-weekday-${i}`}>
                  <Text style={chipText(on)}>{d}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {repeat.kind === 'monthly' ? (
          <TextInput
            value={String(repeat.monthDay || '')}
            onChangeText={(t) => setRepeat((r) => ({ ...r, monthDay: Number(t.replace(/\D/g, '')) || 0 }))}
            editable={!held}
            keyboardType="number-pad"
            maxLength={2}
            accessibilityLabel="Day of the month"
            style={[styles.input, { color: sc.textPrimary, borderColor: sc.border }]}
            testID="composer-month-day"
          />
        ) : null}
        {repeat.kind !== 'none' ? (
          <View>
            <Pressable disabled={held} onPress={() => setPicker('repeatTime')} accessibilityRole="button" accessibilityLabel={`Time of day, ${formatLocalTime(repeat.localTime)}`} style={[chip(false), { alignSelf: 'flex-start', marginTop: spacing.sm }]} testID="composer-repeat-time">
              <Text style={chipText(false)}>{`At ${formatLocalTime(repeat.localTime)}`}</Text>
            </Pressable>
            {pickerFor(['repeatTime'])}
            <Text style={[typography.bodySmall, muted, { marginTop: spacing.xs }]}>
              {recurrence ? `${describeRepeat(recurrence)}, this phone's time zone. Months without that day use their last day.` : null}
            </Text>
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingBottom: 24 },
  card: { paddingHorizontal: 16, paddingVertical: 14, gap: 0 },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, marginHorizontal: -16, marginVertical: 14 },
  label: { ...typography.bodySmall, fontFamily: 'Inter_600SemiBold' },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.input, padding: spacing.md, marginTop: spacing.sm, ...typography.body },
  body: { minHeight: 148, textAlignVertical: 'top', marginBottom: spacing.xs },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  chip: { minHeight: layout.touchMin, borderWidth: 1, borderRadius: radius.chip, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  chipOn: { borderWidth: 1.5 },
  chipTextOn: { fontFamily: 'Inter_600SemiBold' },
});
