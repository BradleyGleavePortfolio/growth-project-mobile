/**
 * PushConfirmModal — PR-17 M4 push confirm + date picker (mobile).
 *
 * After the coach chooses "push to existing buyers" (M3's prompt), this modal
 * shows the concrete confirmation/preview step (PR-17 decision #10: "delivers
 * to N buyers on <date>") AND collects the fire-at DATE (decision #2:
 * coach-chosen date) with PAST dates physically un-selectable via the date
 * picker's `minimumDate` (decision #6, UI Bible error-prevention).
 *
 * Scope (M4): this is the CONFIRM UI ONLY. It does NOT call the push API and
 * does NOT wire into CoachPackageContentsScreen — M5 owns the screen wiring and
 * passes the resolved audience count + the API call behind `onConfirm`.
 *
 * UI Bible compliance:
 *  - CALM / Hick's / Miller's: a single dominant primary action ("Confirm &
 *    schedule"); a de-emphasised "Cancel"; ≤5 decision elements (preview line,
 *    date picker, notify toggle, confirm, cancel). One concept per moment.
 *  - Error-prevention (decision #6): the date picker sets `minimumDate = today`
 *    so a past date can never be selected; confirm stays disabled until a valid
 *    future `fireAt` exists, and is also disabled when `audienceCount === 0`
 *    (calm empty-state) or while `submitting`.
 *  - Brand: colours come from `useTheme()` `semanticColors` (forest/oxblood
 *    accent) — NO hardcoded hex, NO emoji. Mirrors the M2 ContentAttachForm
 *    page-sheet Modal precedent for consistency.
 *  - Accessibility: stable testIDs, 44pt touch targets, safe-area aware,
 *    `submitting` disables confirm and shows progress.
 */

import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import DateTimePicker, {
  DateTimePickerEvent,
} from '@react-native-community/datetimepicker';

import { useTheme } from '../../../../theme/useTheme';
import { colors as palette, layout, typography } from '../../../../theme/tokens';
import { mediumTap, warningTap } from '../../../../utils/haptics';
import SheetTop, { usePickerLook, useSheetStyles } from './SheetTop';
import { startOfToday, useToday } from '../../../../hooks/useToday';

export interface PushConfirmModalProps {
  visible: boolean;
  contentTitle: string;
  audienceCount: number; // "delivers to N buyers" (M5 passes resolved count from preview endpoint)
  audienceLabel?: string; // e.g. "active clients" / "all clients" / cohort name (decision #1)
  buyerNotify: boolean; // per-push toggle, default ON (decision #9)
  onChangeBuyerNotify: (next: boolean) => void;
  fireAt: Date | null; // selected fire date (decision #2)
  onChangeFireAt: (next: Date) => void;
  /** For a message or a check-in: when it goes out if this day is picked. The chat rings by itself, so there is no switch. */
  textLine?: (day: Date) => string;
  onConfirm: () => void; // coach confirms → M5 calls the push API
  onCancel: () => void;
  submitting?: boolean; // disable confirm + show spinner while M5's API call is in flight
}

/** How long the button that sends takes no tap after the sheet opens (DECISION 8012567068). */
const NO_TAP_MS = 1000;

// Warm, human preview formatting of the selected fire-at moment. Kept local
// (not the repo's `formatDate`, which takes a YYYY-MM-DD string) because a
// fire-at is a full Date including a time-of-day.
function formatFireAt(date: Date): string {
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

export default function PushConfirmModal({
  visible,
  contentTitle,
  audienceCount,
  audienceLabel = 'clients',
  buyerNotify,
  onChangeBuyerNotify,
  fireAt,
  onChangeFireAt,
  textLine,
  onConfirm,
  onCancel,
  submitting = false,
}: PushConfirmModalProps) {
  const { semanticColors: colors } = useTheme();
  const sheet = useSheetStyles();
  const pickerLook = usePickerLook();

  // Android shows the picker as a transient dialog; iOS renders it inline. We
  // gate the Android dialog behind this flag (opened from the date row).
  const [pickerOpen, setPickerOpen] = useState(false);

  // R4 STALE-MIDNIGHT FIX (R2 P1): `minimumDate` is re-derived on EVERY render
  // via a fresh `startOfToday()` (in useToday, which also draws the open sheet
  // again when the day turns) — NOT memoized once at mount with empty deps.
  // A value memoized at mount becomes stale after midnight: a same-day `fireAt`
  // that was valid when the modal opened silently becomes "past" once the wall
  // clock crosses into the next day, yet a mount-time `minimumDate` would keep
  // treating it as valid (Confirm enabled, onConfirm fireable). Recomputing here
  // means each render re-evaluates the gate against the current start-of-today,
  // and the picker receives the current minimum too. (`handleConfirm` ALSO
  // re-derives start-of-today at call time as a final guard — see below.)
  const minimumDate = useToday(visible);

  const hasAudience = audienceCount > 0;
  // Defence-in-depth (R2 P1): `fireAt` is valid ONLY when it is a non-null Date
  // that is NOT in the past, using the SAME now/today basis as the picker's
  // `minimumDate` (= start-of-today). Chosen basis: "today or later"
  // (`fireAt.getTime() >= minimumDate.getTime()`), NOT "future instant", so the
  // gate and the picker agree exactly — any whole day from today onward is
  // selectable AND confirmable. The picker's `minimumDate` blocks past dates
  // chosen IN the picker; this guard additionally blocks a past `fireAt` that
  // arrives via PROPS (e.g. M5 passing a stale/restored date, or a value that
  // crossed midnight). Decision #6: past dates are BLOCKED at the gate, not
  // only at the picker.
  const hasFireAt = fireAt != null && fireAt.getTime() >= minimumDate.getTime();
  // Confirm is enabled ONLY when there is an audience, a chosen future date, and
  // no in-flight submit (error-prevention + CALM single-decision gating).
  const canConfirm = hasAudience && hasFireAt && !submitting;

  // What the calendar marks is what is sent (DECISION 7992993046): it marks today
  // when the sheet opens, and the new today once the picked day has passed.
  useLayoutEffect(() => {
    if (visible && !hasFireAt) onChangeFireAt(minimumDate);
  }, [visible, hasFireAt, minimumDate, onChangeFireAt]);

  // The button that sends opens under the finger that tapped "Send to existing clients", so the second of two fast taps
  // would send. A tap in the first second of each opening is dropped, not kept; nothing on the sheet shows it. A timer,
  // not the phone's clock: that one can be set back while the sheet is open. It counts again when Android's calendar window
  // closes, whose OK can stand over the button.
  const takesTaps = useRef(false);
  useLayoutEffect(() => {
    takesTaps.current = false;
    if (!visible) return undefined;
    const second = setTimeout(() => { takesTaps.current = true; }, NO_TAP_MS);
    return () => clearTimeout(second);
  }, [visible, pickerOpen]);
  // A finger that came down in that second is dropped when it is lifted, however late. A screen reader's press has none.
  const early = useRef(false);

  const handlePickerChange = useCallback(
    (event: DateTimePickerEvent, selected?: Date) => {
      // Android closes the dialog on any interaction; iOS stays inline.
      if (Platform.OS !== 'ios') {
        setPickerOpen(false);
      }
      if (event.type === 'dismissed' || !selected) {
        return;
      }
      // Defence-in-depth: even though minimumDate blocks past dates in the UI,
      // never propagate a past selection upward.
      if (selected.getTime() < minimumDate.getTime()) {
        return;
      }
      onChangeFireAt(selected);
    },
    [minimumDate, onChangeFireAt],
  );

  const handleConfirm = useCallback(() => {
    const dropped = early.current || !takesTaps.current;
    early.current = false;
    if (dropped) return;
    // R4 STALE-MIDNIGHT FIX (R2 P1): re-derive start-of-today at CALL TIME and
    // re-validate `fireAt` here, independent of any render-time `canConfirm`.
    // This is the authoritative guard: even if the modal stayed open across
    // midnight (so the render that produced the press handler captured an older
    // start-of-today), onConfirm CANNOT fire with a null or now-past `fireAt`.
    // Decision #6: past dates are BLOCKED at confirm time.
    const todayAtCall = startOfToday();
    const fireAtValidNow =
      fireAt != null && fireAt.getTime() >= todayAtCall.getTime();
    if (!hasAudience || !fireAtValidNow || submitting) {
      warningTap();
      return;
    }
    mediumTap();
    onConfirm();
  }, [hasAudience, fireAt, submitting, onConfirm]);

  const previewLine = hasFireAt
    ? `This delivers “${contentTitle}” to ${audienceCount} ${audienceLabel} on ${formatFireAt(
        fireAt as Date,
      )}.`
    : `This delivers “${contentTitle}” to ${audienceCount} ${audienceLabel}. Choose a date below.`;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={submitting ? () => undefined : onCancel}
    >
      {/* COACH-PACKAGE-PARTS-C-M: SheetTop has the room at the top; Cancel in the foot is the way out. */}
      <SafeAreaView style={sheet.page} edges={['bottom']}>
        <SheetTop title="Send to clients" />

        <ScrollView
          contentContainerStyle={[sheet.content, styles.above]}
          keyboardShouldPersistTaps="handled"
          testID="push-confirm-modal"
        >
          <View style={sheet.card}>
            {/* Full preview copy (decision #10) — warm, not technical. */}
            <Text style={[styles.previewLine, { color: colors.textPrimary }]} testID="push-confirm-preview">
              {previewLine}
            </Text>
            {!hasAudience ? (
              // Calm empty-state when no clients match (audienceCount === 0).
              <Text style={sheet.words} testID="push-confirm-empty">
                No clients match yet. There is no one to deliver this to right now.
              </Text>
            ) : null}
          </View>

          <View style={sheet.card}>
            {/* Date picker — error-prevention: minimumDate = today blocks past
                dates from being selectable at all (decision #6). */}
            <View style={sheet.group}>
              <Text style={sheet.label}>When should this go out?</Text>
              {Platform.OS === 'ios' ? (
                <View testID="push-confirm-date">
                  <DateTimePicker
                    value={fireAt ?? minimumDate}
                    mode="date"
                    display="inline"
                    minimumDate={minimumDate}
                    onChange={handlePickerChange}
                    {...pickerLook}
                    accessibilityLabel="Choose the date this goes out"
                  />
                </View>
              ) : (
                <>
                  <TouchableOpacity
                    style={sheet.field}
                    onPress={() => setPickerOpen(true)}
                    accessibilityRole="button"
                    accessibilityLabel="Choose the date this goes out"
                    testID="push-confirm-date"
                  >
                    <Text style={sheet.words}>
                      {hasFireAt ? formatFireAt(fireAt as Date) : 'Pick a date'}
                    </Text>
                  </TouchableOpacity>
                  {pickerOpen ? (
                    <DateTimePicker
                      value={fireAt ?? minimumDate}
                      mode="date"
                      display="default"
                      minimumDate={minimumDate}
                      onChange={handlePickerChange}
                      {...pickerLook}
                    />
                  ) : null}
                </>
              )}
            </View>

            <View style={sheet.line} />

            {/* Client-notify toggle (decision #9) — default ON, warm label. */}
            {textLine ? (
              <Text style={sheet.strong} testID="push-confirm-hour">{textLine(hasFireAt ? (fireAt as Date) : minimumDate)}</Text>
            ) : (
              <View style={styles.notifyRow}>
                <View style={styles.notifyWords}>
                  <Text style={sheet.strong}>Notify these clients</Text>
                  <Text style={sheet.small}>Clients get a notification when this goes out.</Text>
                </View>
                <Switch
                  value={buyerNotify}
                  onValueChange={onChangeBuyerNotify}
                  trackColor={{ true: colors.accent, false: colors.border }}
                  thumbColor={colors.textOnAccent}
                  ios_backgroundColor={colors.border}
                  accessibilityRole="switch"
                  accessibilityLabel="Notify these clients"
                  accessibilityState={{ checked: buyerNotify }}
                  testID="push-confirm-notify"
                />
              </View>
            )}
          </View>
        </ScrollView>

        {/* It stands still: the calendar is so high that both answers would fall below the edge of most phones. */}
        <View style={styles.foot}>
          {/* Primary action — visually dominant (CALM / Hick's). */}
          <TouchableOpacity
            style={[sheet.button, !canConfirm && styles.dim]}
            onPressIn={() => { early.current = !takesTaps.current; }}
            onPress={handleConfirm}
            disabled={!canConfirm}
            accessibilityRole="button"
            accessibilityLabel="Confirm and schedule"
            accessibilityState={{ disabled: !canConfirm }}
            testID="push-confirm-submit"
          >
            {submitting ? (
              <ActivityIndicator color={colors.textOnAccent} />
            ) : (
              <Text style={sheet.buttonText} maxFontSizeMultiplier={1.6}>Confirm &amp; schedule</Text>
            )}
          </TouchableOpacity>

          {/* Secondary action — de-emphasised. */}
          <TouchableOpacity
            style={styles.cancelBtn}
            onPress={onCancel}
            disabled={submitting}
            accessibilityRole="button"
            accessibilityLabel="Cancel"
            testID="push-confirm-cancel"
          >
            <Text style={[sheet.buttonText, styles.cancelText]} maxFontSizeMultiplier={1.6}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  previewLine: { ...typography.h3, fontSize: 22, lineHeight: 28, fontVariant: ['lining-nums'] },
  notifyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: layout.touchMin },
  notifyWords: { flex: 1 },
  above: { paddingBottom: 20 },
  foot: { paddingHorizontal: layout.gutter, paddingTop: 12, paddingBottom: 4, gap: 4 },
  dim: { opacity: 0.5 },
  cancelBtn: { minHeight: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  cancelText: { color: palette.graphite },
});
