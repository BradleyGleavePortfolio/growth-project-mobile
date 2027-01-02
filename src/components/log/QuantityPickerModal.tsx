import React from 'react';
import {
  View,
  StyleSheet,
  Modal,
  TextInput,
  Platform,
  ScrollView,
  useWindowDimensions,
  AccessibilityInfo,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, gold, layout, radius, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';
import { QuietText as Text } from '../../ui/progress/QuietBar';
import HapticPressable from '../HapticPressable';
import { QuietOverline } from '../../ui/sections/QuietSection';
import { PrimaryButton, TextLink } from '../../ui';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';
import { SearchResult, unitOptionsFor } from '../../utils/log/types';
import { amountIn, calcMacros, parseQuantityInput, quantityMultiplier, servingLine } from '../../utils/log/macros';
import { carbsFatWords } from '../../utils/log/notKnown';
import { dayLeft, type Fuel } from '../../utils/log/foodTimeline';
import { aboutGrams, boxUnits, shortName, unitTab, unitWord } from '../../utils/log/logBox';
import PortionRuler, { rulerStep, stepDown, stepUp } from './PortionRuler';
import { useUnitChange } from './useUnitChange';
import { fitTitle, fitUnitTabs, sheetRoom } from './portionFit';

interface Props {
  visible: boolean;
  selectedFood: SearchResult | null;
  quantityInput: string;
  selectedUnit: string;
  onQuantityChange: (value: string) => void;
  /** The unit tapped, and the same amount of the food in it; '' where nobody knows what a serving weighs. */
  onUnitChange: (unit: string, quantity: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
  saving?: boolean;
  /** The confirm button and its no-quantity hint; the food log's by default. */
  confirmLabel?: string;
  emptyHint?: string;
  /** A message under the portion (screen readers hear it); `blocked` keeps the confirm off. */
  notice?: string | null;
  blocked?: boolean;
  /** The meal this food goes to ("For Lunch"); the coach picker passes its slot name ("For Pre-workout"). */
  mealLabel?: string;
  /**
   * FOOD-DAY-STYLEC-M (C2 C_portion, C2-S-32): the day before this plate, its target and what was eaten.
   * Passed only by the Food tab behind featureFlags.foodPlanChecklist; without it no "After this plate" line.
   */
  day?: { target: Fuel; eaten: Fuel } | null;
  /** C2-S-33: "Add another food" logs this plate and keeps the add sheet open; it takes Cancel's place. */
  onAddAnother?: () => void;
  /** MEAL-FOODS-BASE-M: further rows of the page that opened this one, between the button and the last line. */
  under?: React.ReactNode;
  /**
   * GOAL-930-M (C2 C_error): a save from this sheet failed. The card shows its title and words, and the primary
   * repeats the action that failed (`retry`; the caller names the primary through confirmLabel, "Try again").
   * Passed only by the Food tab behind featureFlags.foodPlanChecklist; absent, the sheet draws as before.
   */
  saveFailure?: { title: string; message: string; retry: 'confirm' | 'addAnother' } | null;
  /**
   * FOOD-PAGES-WEEK-ONE-M: drawn inside the Add food sheet, whose own keyboard view starts at the top of the phone. The one
   * in here would count from the top of the sheet and end under the number pad, so it is a plain view there.
   */
  inSheet?: boolean;
  /**
   * ROMAN-LOGS-M: the amount of a food in Roman's box. Nothing is saved here: the button goes back to the box. Its units stand in
   * full words, minus and plus beside the number, and where the numbers come from under them.
   */
  inBox?: { source: string | null; onOther: () => void; onRemove?: () => void };
}

export default function QuantityPickerModal({ visible, ...props }: Props) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={() => { if (!props.saving) props.onCancel(); }}
    >
      <QuantityPickerContent {...props} />
    </Modal>
  );
}

// Search and portion selection can share one native sheet without asking
// UIKit to present a sibling modal while Add Food is already presented.
// STYLEC-916 (C2 C_portion): grip, meal overline, serif name, unit tabs, the
// amount over a 10 g ruler, one summary line, then one filled action.
const UNIT_ORDER = ['g', 'oz', 'serving', 'cup', 'tbsp', 'tsp'];

export function QuantityPickerContent({
  selectedFood,
  quantityInput,
  selectedUnit,
  onQuantityChange,
  onUnitChange,
  onConfirm,
  onCancel,
  saving = false,
  confirmLabel = 'Log food',
  emptyHint = 'Enter a quantity greater than zero to log this food.',
  notice,
  blocked = false,
  mealLabel,
  day,
  onAddAnother,
  under,
  saveFailure,
  inSheet = false,
  inBox,
}: Omit<Props, 'visible'>) {
  const quantity = parseQuantityInput(quantityInput);
  const { semanticColors: sc } = useTheme();
  const styles = makeStyles(sc);
  const failureAnnouncement = saveFailure ? `${saveFailure.title}. ${saveFailure.message}` : null;
  // iOS does not announce an inline alert role; Android uses the live region below, without a second announcement.
  // Depend on the words rather than the prop object so quantity/unit edits do not repeat the same failure.
  React.useEffect(() => {
    if (Platform.OS === 'ios' && failureAnnouncement) AccessibilityInfo.announceForAccessibility(failureAnnouncement);
  }, [failureAnnouncement]);
  React.useEffect(() => {
    if (Platform.OS === 'ios' && notice) AccessibilityInfo.announceForAccessibility(notice);
  }, [notice]);
  // The amount field is as wide as its digits (Cormorant figures are about 0.5 em) so the unit sits beside it.
  const amountWidth = Math.ceil(Math.max(1, quantityInput.length) * 28 * Math.min(useWindowDimensions().fontScale || 1, 1.3)) + 12;
  const previewMacros = selectedFood
    ? calcMacros(selectedFood, quantity ?? 0, selectedUnit)
    : { calories: 0, protein: 0, carbs: 0, fat: 0 };
  const shown = (value: number) => Number.isFinite(value) ? String(Math.round(value)) : '—';
  const units = [...(inBox ? boxUnits(selectedFood) : unitOptionsFor(selectedFood))].sort((a, b) => UNIT_ORDER.indexOf(a) - UNIT_ORDER.indexOf(b));
  const screenSize = useWindowDimensions();
  const room = sheetRoom(screenSize.width);
  const name = inBox ? shortName(selectedFood?.name ?? '') : selectedFood?.name ?? '';
  const title = fitTitle(name, room, screenSize.fontScale || 1, typography.h1.letterSpacing);
  const tabs = fitUnitTabs(inBox ? units.map(unitTab) : units, room, screenSize.fontScale || 1);
  // No-break spaces keep each number with its unit when the line wraps (320 pt, 130% text).
  const summary = `${shown(previewMacros.calories)}\u00A0${inBox ? 'calories (kcal)' : 'kcal'}, ${shown(previewMacros.protein)}\u00A0g protein, `
    + `${carbsFatWords(`${shown(previewMacros.carbs)}\u00A0g`, `${shown(previewMacros.fat)}\u00A0g`,
      { carbs: !Number.isFinite(previewMacros.carbs), fat: !Number.isFinite(previewMacros.fat) })}.`;
  // C2-S-32: what the day says once this plate is logged (dayLeft). Once the plate passes the target there is no drawn sentence,
  // so no line; protein still to go never reads below 0.
  const times = quantityMultiplier(selectedFood, quantity ?? 0, selectedUnit);
  const after = day && selectedFood && quantity != null
    ? dayLeft(day.target, day.eaten, { calories: selectedFood.calories * times, protein: selectedFood.protein * times }) : null;
  const afterPlate = after && !after.over && Number.isFinite(after.kcal) && Number.isFinite(after.protein)
    ? `After this plate: ${after.kcal.toLocaleString('en-US')} kcal left and ${after.protein.toLocaleString('en-US')} g protein to go.`
    : null;
  const inUnit = useUnitChange(selectedFood, (amount, from, to) => amountIn(selectedFood, amount, from, to, (n, unit) => quantityMultiplier(selectedFood, n, unit)));
  const serving = inBox && selectedUnit !== 'serving' ? null : servingLine(selectedFood);
  const about = inBox ? aboutGrams(selectedFood, quantity, selectedUnit) : null;
  const step = (next: typeof stepUp) => () => onQuantityChange(String(next(quantity ?? 0, rulerStep(selectedUnit))));
  const stepper = (label: string, icon: 'remove' | 'add', next: typeof stepUp) => (
    <HapticPressable intent="light" disableAnimation disabled={saving} onPress={step(next)} accessibilityRole="button" accessibilityLabel={label}
      accessibilityValue={{ text: quantity == null ? '' : `${quantityInput} ${unitWord(quantity, selectedUnit)}` }} style={styles.stepper} testID={`portion-${icon}`}>
      <Ionicons name={icon} size={24} color={sc.accentText} />
    </HapticPressable>
  );

  return (
    <KeyboardAvoidingView
      style={styles.quantityModalContainer}
      enabled={!inSheet}
    >
      <ScrollView
        contentContainerStyle={styles.quantityModalContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.gripWrap} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <View testID="sheet-grip" style={styles.grip} />
        </View>
        {mealLabel ? <QuietOverline style={styles.mealLine}>For {mealLabel}</QuietOverline> : null}
        <Text style={[styles.quantityFoodName, { fontSize: title.fontSize, lineHeight: title.lineHeight }]}
          allowFontScaling={false} accessibilityRole="header" accessibilityLabel={selectedFood?.name}>{title.text}</Text>
        {selectedFood?.brand ? (
          <Text style={styles.quantityFoodBrand}>{selectedFood.brand}</Text>
        ) : null}

        {/* PORTION-WRAP-M: one row of tabs at every phone width and text size (portionFit); wraps only if a window is narrower than any phone. */}
        <View style={[styles.unitTabs, { columnGap: tabs.gap, flexWrap: tabs.wrap ? 'wrap' : 'nowrap',
          justifyContent: tabs.spread ? 'space-between' : 'flex-start', marginHorizontal: -tabs.bleed }]}>
          {units.map((u) => (
            <HapticPressable
              key={u}
              intent="light"
              disableAnimation
              accessibilityRole="tab"
              accessibilityLabel={`Portion unit ${inBox ? unitTab(u) : u}`}
              accessibilityState={{ selected: selectedUnit === u }}
              style={[styles.unitTab, { minWidth: tabs.minWidth, paddingHorizontal: tabs.padding }, selectedUnit === u && styles.unitTabActive]}
              onPress={() => onUnitChange(u, inUnit(quantityInput, selectedUnit, u))}
            >
              <Text allowFontScaling={false} style={[styles.unitTabText, { fontSize: Math.min(15 * (screenSize.fontScale || 1), tabs.fontSize) },
                selectedUnit === u && styles.unitTabTextActive]}>{inBox ? unitTab(u) : u}</Text>
            </HapticPressable>
          ))}
        </View>

        <View style={[styles.amountRow, inBox ? styles.stepRow : null]}>
          {inBox ? stepper('Less', 'remove', stepDown) : null}
          <TextInput
            accessibilityLabel="Food quantity"
            style={[styles.quantityInput, { width: amountWidth }, inBox ? styles.typed : null]}
            value={quantityInput}
            onChangeText={onQuantityChange}
            keyboardType="decimal-pad"
            selectTextOnFocus
            placeholder="1"
            placeholderTextColor={sc.textMuted}
            maxFontSizeMultiplier={1.3}
          />
          <Text style={[styles.amountUnit, inBox ? styles.typedUnit : null]} importantForAccessibility="no" accessibilityElementsHidden>{inBox ? unitWord(quantity ?? 0, selectedUnit) : selectedUnit}</Text>
          {inBox ? stepper('More', 'add', stepUp) : null}
        </View>
        <PortionRuler value={quantity} unit={selectedUnit} label="Quantity" disabled={saving}
          onChange={(next) => onQuantityChange(String(next))} />
        {inBox ? <Text style={[styles.servingSizeInfo, styles.hint]}>Tap the number to type.</Text> : null}

        {quantity != null ? <Text style={styles.summary} testID="portion-summary">{summary}</Text> : null}
        {afterPlate ? <Text style={styles.afterPlate} testID="portion-after-plate">{afterPlate}</Text> : null}
        {serving ? <Text style={styles.servingSizeInfo}>{serving}</Text> : null}
        {inBox?.source ? <Text style={styles.servingSizeInfo}>{inBox.source}</Text> : null}
        {about ? <Text style={styles.servingSizeInfo}>{`That is about ${about} ${about === 1 ? 'gram' : 'grams'}. If you weighed it, use grams.`}</Text> : null}
        {!inBox && ['cup', 'tbsp', 'tsp'].includes(selectedUnit) ? (
          <Text style={styles.servingSizeInfo}>Volume weights are estimates. Use grams for a weighed portion.</Text>
        ) : null}
        {quantity == null ? (
          <Text style={styles.servingSizeInfo}>{emptyHint}</Text>
        ) : null}
        {notice ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.servingSizeInfo}>{notice}</Text> : null}
        {/* GOAL-930-M (C_error .c-err): the failed save stays on screen with the portion, announced once. */}
        {saveFailure ? (
          <View accessible accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.failure} testID="portion-save-failure">
            <Text style={styles.failureTitle}>{saveFailure.title}</Text>
            <Text style={styles.failureText}>{saveFailure.message}</Text>
          </View>
        ) : null}

        <PrimaryButton
          label={confirmLabel}
          disabled={quantity == null || blocked}
          loading={saving}
          onPress={saveFailure?.retry === 'addAnother' && onAddAnother ? onAddAnother : onConfirm}
          testID="quantity-log-food"
          style={[styles.quantityLogButton, saveFailure || (afterPlate && !serving
            && !['cup', 'tbsp', 'tsp'].includes(selectedUnit) && !notice) ? styles.afterPlateButton : undefined]}
        />
        {under}
        {inBox ? (
          <View style={[styles.boxLinks, screenSize.fontScale > 1.2 ? styles.boxLinksNear : null]}>
            <TextLink label="Choose another food" tone="accent" disabled={saving} onPress={inBox.onOther} testID="quantity-other-food" />
            {inBox.onRemove ? <TextLink label="Remove" tone="accent" disabled={saving} onPress={inBox.onRemove} testID="quantity-remove" /> : null}
          </View>
        ) : onAddAnother ? (
          <TextLink label="Add another food" tone="accent" disabled={saving || quantity == null || blocked} onPress={onAddAnother}
            testID="quantity-add-another" />
        ) : (
          <TextLink label="Cancel" tone="accent" disabled={saving} onPress={onCancel} />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** FOODEDIT-C-M: the food log's edit sheet draws its name, tabs, amount and numbers with these same styles and order. */
export { makeStyles as portionStyles, UNIT_ORDER as PORTION_UNIT_ORDER };

const makeStyles = (sc: ReturnType<typeof useTheme>['semanticColors']) => StyleSheet.create({
  quantityModalContainer: {
    flex: 1,
    backgroundColor: sc.bgPrimary,
  },
  quantityModalContent: {
    paddingHorizontal: layout.gutter,
    paddingBottom: 40,
  },
  gripWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 14,
  },
  grip: {
    width: 36,
    height: 5,
    borderRadius: radius.control,
    backgroundColor: sc.border,
  },
  mealLine: {
    fontFamily: 'Inter_600SemiBold',
    color: sc.textMuted,
    marginTop: 0,
    marginBottom: 2,
  },
  quantityFoodName: {
    ...typography.h1,
    fontSize: 24,
    lineHeight: 30,
    color: sc.textPrimary,
  },
  quantityFoodBrand: {
    fontSize: 14,
    color: colors.graphite,
    marginTop: 2,
  },
  unitTabs: {
    flexDirection: 'row',
    marginTop: 6,
    borderBottomWidth: 1,
    borderBottomColor: sc.border,
  },
  unitTab: {
    minHeight: layout.touchMin,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  unitTabActive: {
    borderBottomColor: gold[300],
  },
  unitTabText: {
    fontFamily: typography.bodyMd.fontFamily,
    color: sc.textMuted,
  },
  unitTabTextActive: {
    fontFamily: typography.bodyMd.fontFamily,
    color: sc.textPrimary,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    marginTop: 12,
  },
  quantityInput: {
    minWidth: 48,
    minHeight: layout.buttonHeight,
    paddingVertical: 0,
    paddingHorizontal: 4,
    fontFamily: typography.h3.fontFamily,
    fontSize: 48,
    lineHeight: 60,
    color: sc.textPrimary,
    textAlign: 'center',
    // Figures of one height, as every large number in the app; proportional, so the 1 stands close to the 5 (m#1138).
    fontVariant: ['lining-nums'],
  },
  // ROMAN-LOGS-M (the drawing's picture 2): minus, the number on a line, plus.
  stepRow: { alignItems: 'center', marginBottom: 8 },
  stepper: {
    width: 48, height: 48, borderRadius: radius.chip, borderWidth: 1.5, borderColor: sc.accent, alignItems: 'center', justifyContent: 'center',
  },
  typed: { marginLeft: 'auto', borderBottomWidth: 1.5, borderBottomColor: sc.accent },
  typedUnit: { marginRight: 'auto', marginTop: 14, flexShrink: 1 },
  hint: { textAlign: 'center' },
  boxLinks: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 24, marginTop: 4 },
  boxLinksNear: { columnGap: 4 }, // both links on one line at 360 with large letters, as drawn
  amountUnit: {
    fontFamily: typography.body.fontFamily,
    fontSize: 16,
    color: sc.textMuted,
    marginLeft: 6,
  },
  summary: {
    // Named here, not only by QuietText: the edit sheet draws this style on a plain Text (FOODEDIT-C-M).
    fontFamily: typography.body.fontFamily,
    fontSize: 14,
    lineHeight: 20.02,
    color: sc.textMuted,
    marginTop: 4,
    marginBottom: 4,
    fontVariant: ['lining-nums', 'tabular-nums'],
  },
  // C_portion: the after-this-plate line sits under the summary in ink, at the summary's size (C_portion draws both lines as one meta size).
  afterPlate: {
    fontSize: 14,
    lineHeight: 20.02,
    color: sc.textPrimary,
    marginTop: 0,
    marginBottom: 10,
    fontVariant: ['lining-nums', 'tabular-nums'],
  },
  servingSizeInfo: {
    fontSize: 14,
    lineHeight: 20.02,
    color: sc.textMuted,
    marginTop: 4,
  },
  quantityLogButton: {
    marginTop: 10,
    marginBottom: 0,
  },
  afterPlateButton: {
    marginTop: 0,
  },
  // C_error.html :137-138 (.c-err): a 3 pt warning-ink left edge on the warning fill, corners 0 12 12 0, padding 10 12,
  // margin 10 0 (the 10 below is the button's space), Inter 15/21.75 in ink, the title bold on its own line (Inter 600,
  // the boldest weight the app loads).
  failure: {
    borderLeftWidth: 3,
    borderLeftColor: colors.warningInk,
    backgroundColor: colors.warningBg,
    borderTopRightRadius: radius.button,
    borderBottomRightRadius: radius.button,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginVertical: 10,
  },
  failureTitle: {
    fontFamily: typography.micro.fontFamily,
    fontSize: 15,
    lineHeight: 21.75,
    color: sc.textPrimary,
  },
  failureText: {
    fontFamily: typography.body.fontFamily,
    fontSize: 15,
    lineHeight: 21.75,
    color: sc.textPrimary,
  },
});
