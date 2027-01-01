/**
 * C8 v2 Log weight (index-v2 section 1, `weighin`): a cream sheet with the
 * number in a forest band, 0.1 steppers and the last weigh-in for context,
 * prefilled so most mornings are one tap on Save. Pounds go to the server;
 * the client sees and types their own unit. Weigh-ins always reach the
 * current coach (#SHARE-SIMPLE), so the line says so and offers no switch.
 * WEIGH-IN-FIX-M: with `change` it is "Change weigh-in" for that one: its day, number and note, and "Remove weigh-in".
 * There what does not fit scrolls and the foot (the answer, Save, Remove) stays; without it the sheet is as it was.
 * ONE-NEWEST-WEIGHT-M: a last weight that a device knows is not typed by one tap: it stands pale in the empty field, the steps count
 * from it, and Save is off until the client typed or stepped. The coach only gets weigh-ins the client entered.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { readUserCacheSync } from '../../../lib/userCache';
import MonogramBadge from '../../../components/community/coach/MonogramBadge';
import { weightApi, type WeighInChange } from '../../../services/api';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { useTheme } from '../../../theme/ThemeProvider';
import { colors, radius, typography } from '../../../theme/tokens';
import { Headline, PrimaryButton, TextLink, useWindowInsets } from '../../../ui';
import { PhonePicker } from '../../../ui/pickers/PhonePicker';
import { useFieldInView } from '../../../ui/layout/keepInView';
import { KeyboardAvoidingView } from '../../../ui/layout/KeyboardAvoidingView';
import { errorMessage } from '../../../types/common';
import { useReduceMotion } from '../wearables/components/useReduceMotion';
import { isEffectivelyOnline, useNetworkStatus } from '../../../hooks/useNetworkStatus';
import type { WeightLog } from '../../../types';
import { addDays, bucketDateLocal, getTodayString } from '../../../utils/date';
import { configFor } from '../../../api/wearablesConnectionsApi';
import { BOUNDS, dayWords, lastWas, monthDay, one, spokenWeighIn, toLbs, toUnit, type WeightUnit } from './progressV2';
import { saveWeighInOffline, WEIGH_IN_SAVED_OFFLINE } from './offlineWeighIn';
import type { NotSaved } from './useWeighInChanges';
import { featureFlags } from '../../../config/featureFlags';

/** The server refuses a day 3650 days back or older, and where its day has begun already that is one more. */
const OLDEST_DAYS = 3649;
const noon = (day: string) => new Date(`${day}T12:00:00`);

export interface LogWeightSheetV2Props {
  visible: boolean;
  unit: WeightUnit;
  today: string;
  lastLog: WeightLog | null;
  /** The coach's first name; null for a coachless client (no sharing line). Undefined while it loads. */
  coachName: string | null | undefined;
  onClose: () => void;
  /** `queued`: saved with no signal; it waits on this phone and sends itself (OFFLINE-WATER-WEIGHT-M). */
  onSaved: (lbs: number, queued?: boolean, row?: unknown) => void;
  /** The signed-in member the page shows: a weigh-in saved with no signal is queued for this member only. */
  userId?: string;
  /** The weigh-in to change; `onChange` answers null when the sheet may close. */
  change?: WeightLog | null;
  onChange?: (log: WeightLog, data: WeighInChange) => Promise<NotSaved | null>;
  onRemove?: (log: WeightLog) => void;
}

export default function LogWeightSheetV2({ visible, unit: unitNow, today, lastLog, coachName, onClose, onSaved, userId, change, onChange, onRemove }: LogWeightSheetV2Props) {
  const { semanticColors: sc } = useTheme();
  // OFFLINE-WATER-WEIGHT-M: food's send decision, the call site's network state (LogScreen).
  const online = isEffectivelyOnline(useNetworkStatus());
  const { width } = useWindowDimensions();
  const reduce = useReduceMotion(); // index-v2 section 7: the sheet slides up, or fades with Reduce Motion
  const [text, setText] = useState('');
  const [unit, setUnit] = useState(unitNow); // of the number that stands there
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const [day, setDay] = useState(today);
  const [picking, setPicking] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const area = useFieldInView();
  const top = useWindowInsets().top;
  const from = change ?? lastLog;
  const device = change ? undefined : lastLog?.source;
  // What the client has touched stays: from then on no read, answer or removal fills this sheet anew until it is opened again.
  const sheet = change?.id ?? 'log';
  const touched = useRef<string | null>(null);
  const touch = () => { touched.current = sheet; };
  useEffect(() => {
    if (visible && touched.current === sheet) return;
    touched.current = null;
    if (!visible) return;
    setUnit(unitNow);
    setText(from && !device ? one(toUnit(from.weight, unitNow)) : '');
    setNotes(change?.notes ?? '');
    setPicking(false);
    if (change) { setDay(change.date); setAnswer(null); }
  }, [visible, sheet, from, device, change, unitNow]);

  const [lo, hi] = BOUNDS[unit];
  const value = parseFloat(text.replace(',', '.'));
  // Less and more step from a weight: the one that stands there, or the one before it. "1" on the way to "172" is none.
  const still = Number.isNaN(value) ? !from : value < lo || value > hi;
  const step = (d: number) => {
    void HapticService.selection();
    touch();
    setText(one(Math.min(hi, Math.max(lo, (Number.isNaN(value) ? toUnit(from?.weight ?? 0, unit) : value) + d))));
  };
  // What stands there is rounded: only a number that was changed counts as one.
  const moved = !!change && value !== Number(one(toUnit(change.weight, unit)));
  const save = async () => {
    if (busy.current) return;
    touch();
    if ((!change || moved) && (Number.isNaN(value) || value < lo || value > hi)) {
      void HapticService.warning();
      Alert.alert('Weight not saved', Number.isNaN(value) ? 'Enter your weight as a number.'
        : `Enter a weight between ${lo} and ${hi.toLocaleString('en-US')} ${unit}.`);
      return;
    }
    Keyboard.dismiss();
    const lbs = Math.round(toLbs(value, unit) * 100) / 100;
    const note = notes.trim();
    const data: WeighInChange = !change ? {} : {
      ...(moved ? { weight_lbs: lbs } : null),
      ...(day !== change.date ? { date: day } : null),
      ...(note !== (change.notes ?? '').trim() ? { notes: note || null } : null),
    };
    if (change && !Object.keys(data).length) { onClose(); return; }
    busy.current = true;
    setSaving(true);
    if (change) {
      setAnswer(null);
      const not = (await onChange?.(change, data)) ?? null;
      busy.current = false;
      setSaving(false);
      if (!not) { onClose(); return; }
      setAnswer(not.words);
      if (not.day) setDay(change.date); // so the next Save sends the rest
      return;
    }
    if (!online && userId) {
      // OFFLINE-WATER-WEIGHT-M (191-S5): no signal, so the weigh-in waits on this phone and sends itself later.
      try {
        await saveWeighInOffline(userId, { weight_lbs: lbs, date: today, notes: note || undefined });
      } catch {
        // LS-972R1 C5: the fallback words alone, never a storage or fence error's own text.
        void HapticService.error();
        Alert.alert("Couldn't log weight", 'Please try again.');
        return;
      } finally {
        busy.current = false;
        setSaving(false);
      }
      void HapticService.success();
      // REFINE-972: with offlineFoodInDay on, Progress V2 draws and says it (C8 C2_offline); off, the alert says it.
      if (!featureFlags.offlineFoodInDay) Alert.alert(...WEIGH_IN_SAVED_OFFLINE);
      onSaved(lbs, true);
      return;
    }
    let row: unknown;
    try {
      row = (await weightApi.log({ weight_lbs: lbs, date: today, notes: note || undefined }))?.data;
    } catch (err) {
      void HapticService.error();
      Alert.alert("Couldn't log weight", errorMessage(err, 'Please try again.'));
      return;
    } finally {
      busy.current = false;
      setSaving(false);
    }
    void HapticService.success();
    onSaved(lbs, false, row);
  };

  const was = lastWas(lastLog, unit, today);
  const pale = device && lastLog ? one(toUnit(lastLog.weight, unit)) : undefined;
  // Sized to its digits (about half an em each) so the unit sits beside the number on every platform.
  const size = Math.min(56, width * 0.15);
  const muted = { color: sc.textOnMastheadMuted };
  const stepper = (d: number, icon: 'remove' | 'add', label: string) => (
    <Pressable onPress={() => step(d)} disabled={still} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: still }} testID={`log-weight-${icon}`}
      style={[s.step, { borderColor: sc.textOnMastheadMuted }, still && s.still]}>
      <Ionicons name={icon} size={22} color={sc.textOnAccent} />
    </Pressable>
  );
  const close = () => { if (!change || !busy.current) onClose(); }; // a change under way: the sheet waits for the answer
  const calendar = picking ? (
    <PhonePicker mode="day" value={noon(day)} minDay={noon(addDays(getTodayString(), -OLDEST_DAYS))} maxDay={noon(getTodayString())} doneButton
      onPicked={(at) => { touch(); setDay(bucketDateLocal(at)); }} onClose={() => setPicking(false)} testID="weigh-in-day" />
  ) : null;
  const alone = picking && Platform.OS === 'ios'; // the calendar takes the place of the rest; Android has a window for it
  const Body: React.ElementType = change ? ScrollView : React.Fragment;
  const saveButton = (
    <PrimaryButton label={saving ? 'Saving' : 'Save'} accessibilityLabel={saving ? 'Saving' : change ? 'Save' : 'Save weight log entry'}
      onPress={() => { void save(); }} disabled={!text.trim() || (!!change && !online)} loading={saving} haptic={false} testID="log-weight-save" />
  );
  return (
    <Modal visible={visible} transparent animationType={reduce ? 'fade' : 'slide'} onRequestClose={close} testID="log-weight-modal">
      <KeyboardAvoidingView style={s.fill}>
        <Pressable style={[s.fill, s.end, { backgroundColor: sc.overlay }, change ? { paddingTop: top } : null]} onPress={Keyboard.dismiss} accessible={false}>
          <Pressable style={[s.sheet, { backgroundColor: sc.bgSurface }, change ? s.fits : null]} onPress={Keyboard.dismiss} accessible={false} testID="log-weight-sheet">
            <Body {...(change ? { ...area, style: s.area, contentContainerStyle: s.inside, keyboardShouldPersistTaps: 'handled', showsVerticalScrollIndicator: false } : null)}>
            <View style={s.row}>
              <Headline level="h2" style={change ? s.title : undefined}>{change ? 'Change weigh-in' : 'Log weight'}</Headline>
              <Pressable onPress={close} style={s.close} accessibilityRole="button" accessibilityLabel={change ? 'Close' : 'Close log weight modal'} testID="log-weight-close">
                <Ionicons name="close" size={24} color={sc.textPrimary} />
              </Pressable>
            </View>
            {change ? (
              <View style={[s.row, s.day, { borderBottomColor: sc.border }]}>
                <Text style={[s.dayText, { color: sc.textPrimary }]} testID="weigh-in-day-words">{dayWords(day, getTodayString())}</Text>
                {alone ? null : (
                  <Pressable onPress={() => setPicking(true)} disabled={saving} style={s.pick} accessibilityRole="button" accessibilityLabel="Change the day" testID="weigh-in-day-change">
                    <Text style={[s.pickText, { color: sc.accentText }]}>Change</Text>
                    <Ionicons name="chevron-forward" size={16} color={sc.accentText} />
                  </Pressable>
                )}
              </View>
            ) : <Text style={[s.date, { color: sc.textPrimary, borderBottomColor: sc.border }]}>Today, {monthDay(today)}</Text>}
            {calendar}
            {alone ? null : (<>
            <View style={[s.band, { backgroundColor: sc.surface.forestBand }]}>
              <View style={s.row}>
                {stepper(-0.1, 'remove', `0.1 ${unit} less`)}
                <View style={[s.number, { borderBottomColor: sc.data.trend }]}>
                  <TextInput value={text} placeholder={pale} placeholderTextColor={sc.textOnMastheadMuted} onFocus={touch} onChangeText={(t) => { touch(); setText(t); }} keyboardType="decimal-pad" maxFontSizeMultiplier={1}
                    accessibilityLabel={unit === 'kg' ? 'Weight in kilograms' : 'Weight in pounds'} testID="log-weight-input"
                    // While it is pale a screen reader hears whose number it is, as of its row in the list.
                    accessibilityHint={device && lastLog && !text ? spokenWeighIn(lastLog, unit, today, configFor(device).displayName) : undefined}
                    style={[s.value, { color: sc.textOnAccent, fontSize: size, lineHeight: size * 1.25, width: size * 0.5 * Math.max(4, (text || pale || '').length) }]} />
                  <Text style={[s.unit, muted]}>{unit}</Text>
                </View>
                {stepper(0.1, 'add', `0.1 ${unit} more`)}
              </View>
              {change ? ( // its room is kept, so the steps stay under the finger
                <Text style={[s.small, s.center, muted, !moved && s.hidden]} accessibilityElementsHidden={!moved}
                  importantForAccessibility={moved ? 'auto' : 'no-hide-descendants'}>{`It was ${one(toUnit(change.weight, unit))} ${unit}`}</Text>
              ) : was ? <Text style={[s.small, s.center, muted]}>{was}</Text> : null}
            </View>
            <TextInput value={notes} onFocus={touch} onChangeText={(t) => { touch(); setNotes(t); }} placeholder="Notes (optional)" placeholderTextColor={sc.textMuted}
              maxLength={500} accessibilityLabel="Enter optional notes" testID="log-weight-notes"
              style={[s.notes, { color: sc.textPrimary, borderColor: sc.border, backgroundColor: sc.bgPrimary }]} />
            {coachName !== null ? (
              <View style={[s.row, s.share]} testID="log-weight-sharing">
                <MonogramBadge personId={readUserCacheSync()?.coach_id} name={coachName ?? ''} tile={s.avatar}>
                  <View style={[s.avatar, { backgroundColor: sc.surface.forestBand }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                    <Text style={[s.initial, { color: sc.textOnAccent }]}>{(coachName ?? 'C').charAt(0).toUpperCase()}</Text>
                  </View>
                </MonogramBadge>
                <Text style={[s.small, s.flex, { color: sc.textPrimary }]}>{coachName ?? 'Your coach'} sees weigh-ins.</Text>
              </View>
            ) : null}
            </>)}
            </Body>
            {alone ? null : change ? (
              <View style={s.foot}>
                {!online ? <Text style={[s.answer, { color: sc.textPrimary }]} accessibilityLiveRegion="polite">No connection. A change needs one.</Text>
                  : answer ? <Text style={[s.answer, { color: colors.error }]} accessibilityRole="alert" accessibilityLiveRegion="assertive">{answer}</Text> : null}
                {saveButton}
                <TextLink label="Remove weigh-in" tone="accent" underline={false} disabled={saving || !online}
                  onPress={() => { if (!busy.current) { onRemove?.(change); onClose(); } }} testID="weigh-in-remove" />
              </View>
            ) : saveButton}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  // WEIGH-IN-FIX-M: the sheet with a weigh-in is never higher than the page; what stands over the foot scrolls.
  fits: { flexShrink: 1 },
  area: { flexGrow: 0 },
  inside: { gap: 16 },
  foot: { gap: 12 },
  title: { flexShrink: 1 },
  day: { flexWrap: 'wrap', borderBottomWidth: StyleSheet.hairlineWidth },
  dayText: { ...typography.body, flexGrow: 1, paddingVertical: 9 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, minWidth: 44 },
  pickText: { ...typography.bodyMd },
  answer: { ...typography.body },
  hidden: { opacity: 0 },
  end: { justifyContent: 'flex-end' },
  center: { textAlign: 'center' },
  sheet: { borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: 24, paddingTop: 24, paddingBottom: 40, gap: 16 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  date: { ...typography.body, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  band: { borderRadius: radius.card, padding: 16, gap: 8 },
  step: { width: 48, height: 48, borderRadius: radius.button, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  still: { opacity: 0.4 },
  number: { flexDirection: 'row', alignItems: 'baseline', flexShrink: 1, minWidth: 0, gap: 6, borderBottomWidth: 2, paddingHorizontal: 8 },
  value: { fontFamily: 'CormorantGaramond_400Regular', fontWeight: '400', fontVariant: ['lining-nums', 'tabular-nums'], flexShrink: 1, minWidth: 0, textAlign: 'center', padding: 0 },
  unit: { ...typography.bodyMd },
  small: { ...typography.bodySmall },
  notes: { ...typography.body, borderRadius: radius.input, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingVertical: 14 },
  share: { justifyContent: 'flex-start', gap: 12 },
  avatar: { width: 28, height: 28, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: 'CormorantGaramond_500Medium', fontWeight: '500', fontSize: 16, lineHeight: 20 },
});
