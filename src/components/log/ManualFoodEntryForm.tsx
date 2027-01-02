import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  ScrollView,
} from 'react-native';
import HapticPressable from '../HapticPressable';
import { Ionicons } from '@expo/vector-icons';
import { colors, layout, radius, typography, type SemanticTokens } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';
import { PrimaryButton, TextLink } from '../../ui';

export interface ManualFields {
  foodName: string;
  calories: string;
  protein: string;
  carbs: string;
  fat: string;
  quantity: string;
  unit: string;
}

interface Props {
  fields: ManualFields;
  onFieldChange: (field: keyof ManualFields, value: string) => void;
  onBack: () => void;
  onSubmit: () => void;
  saving?: boolean;
  /** The word on its button; the food log's by default. */
  confirmLabel?: string;
  /** QUICK-ADD: the short form. Carbs and fat may stay empty: the server then keeps them as not known. */
  carbsFatOptional?: boolean;
}

export default function ManualFoodEntryForm({ fields, onFieldChange, onBack, onSubmit, saving = false, confirmLabel = 'Log food', carbsFatOptional = false }: Props) {
  const [opened, setOpened] = useState(false);
  const all = !carbsFatOptional || opened || !!fields.carbs.trim() || !!fields.fat.trim();
  const missingMacros = !fields.protein.trim() || (!carbsFatOptional && (!fields.carbs.trim() || !fields.fat.trim()));
  const missingCalories = !fields.calories.trim();
  const nutritionMessage = carbsFatOptional
    ? missingMacros || missingCalories ? 'Enter calories and protein. Use 0 if there is none.' : null
    : missingMacros
    ? 'Enter protein, carbs and fat. Use 0 if there is none.'
    : missingCalories ? 'Enter calories. Use 0 if there is none.' : null;
  const { semanticColors: sc } = useTheme();
  const styles = makeStyles(sc);
  const field = (key: keyof ManualFields, label: string, placeholder: string, keyboardType?: 'numeric' | 'decimal-pad') => (
    <View style={styles.tile}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, styles.amount]}
        accessibilityLabel={label}
        placeholder={placeholder}
        placeholderTextColor={sc.textMuted}
        keyboardType={keyboardType}
        value={fields[key]}
        onChangeText={(v) => onFieldChange(key, v)}
      />
    </View>
  );
  return (
    <ScrollView
      style={styles.modalBody}
      contentContainerStyle={styles.manualForm}
      keyboardShouldPersistTaps="handled"
    >
      <HapticPressable intent="light" style={styles.backToSearch} onPress={onBack} accessibilityRole="button">
        <Ionicons name="chevron-back" size={20} color={sc.accentText} />
        <Text style={styles.backToSearchText}>Back to search</Text>
      </HapticPressable>
      <Text style={styles.title} accessibilityRole="header">{carbsFatOptional ? 'Enter manually' : 'Food details'}</Text>
      <Text style={styles.portionHelp}>{carbsFatOptional ? 'For the whole portion you ate.' : 'Enter nutrition for the whole portion below, not per serving.'}</Text>

      <Text style={styles.label}>Food name</Text>
      <TextInput
        style={[styles.input, styles.name]}
        accessibilityLabel="Food name"
        placeholder="Food name"
        placeholderTextColor={sc.textMuted}
        value={fields.foodName}
        onChangeText={(v) => onFieldChange('foodName', v)}
      />

      <View style={styles.row}>
        {field('calories', 'Calories', '0', 'numeric')}
        {field('protein', 'Protein (g)', '0', 'numeric')}
      </View>
      {all ? (
        <>
          <View style={styles.row}>
            {field('carbs', 'Carbs (g)', carbsFatOptional ? 'Not known' : '0', 'numeric')}
            {field('fat', 'Fat (g)', carbsFatOptional ? 'Not known' : '0', 'numeric')}
          </View>
          <View style={styles.row}>
            {field('quantity', 'Portion quantity', '1', 'decimal-pad')}
            {field('unit', 'Unit', 'serving')}
          </View>
        </>
      ) : <TextLink label="Add carbs and fat" onPress={() => setOpened(true)} tone="accent" align="start" style={styles.more} testID="manual-carbs-fat" />}

      {nutritionMessage && <Text style={[styles.portionHelp, styles.message]} accessibilityRole="alert">{nutritionMessage}</Text>}
      <PrimaryButton
        label={confirmLabel}
        onPress={onSubmit}
        disabled={missingMacros || missingCalories}
        loading={saving}
        testID="manual-log-food"
        style={styles.logButton}
      />
    </ScrollView>
  );
}

// FOODEDIT-C-M: the add sheet's own type, boxes and button (C2 C_add, FoodSearchView): its title one step under the sheet's own, words
// Inter 14/20 and 15/19, the name on the search field's 1.5 pt ink line, the numbers in the tools' 1 pt forest tiles.
const makeStyles = (sc: SemanticTokens) => StyleSheet.create({
  modalBody: {
    flex: 1,
  },
  manualForm: {
    paddingHorizontal: layout.gutter,
    paddingBottom: 40,
  },
  backToSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    minHeight: layout.touchMin,
    gap: 4,
    marginLeft: -6,
  },
  backToSearchText: {
    fontFamily: typography.bodyMd.fontFamily,
    fontSize: 15,
    lineHeight: 19,
    color: sc.accentText,
  },
  title: {
    ...typography.h3,
    letterSpacing: 0,
    color: sc.textPrimary,
    marginTop: 4,
  },
  portionHelp: { ...typography.bodySmall, lineHeight: 20, color: colors.graphite, marginTop: 2, marginBottom: 16 },
  label: { fontFamily: typography.bodyMd.fontFamily, fontSize: 13, lineHeight: 17, color: colors.graphite },
  // The whole field is a 44 pt target; its words are the search field's size.
  input: {
    minHeight: layout.touchMin,
    paddingVertical: 0,
    fontFamily: typography.body.fontFamily,
    fontSize: 17,
    color: sc.textPrimary,
  },
  name: { borderBottomWidth: 1.5, borderBottomColor: sc.textPrimary, marginBottom: 16 },
  amount: { fontVariant: ['lining-nums', 'tabular-nums'] },
  row: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  tile: {
    flex: 1,
    minWidth: 0,
    minHeight: 72,
    paddingTop: 10,
    paddingHorizontal: 12,
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: sc.accent,
    borderRadius: radius.card,
  },
  // The link's own 4 pt of padding: its words start where the boxes do.
  more: { marginLeft: -4 },
  message: { marginTop: 8, marginBottom: 0 },
  logButton: {
    marginTop: 16,
  },
});

/** FOODEDIT-C-M: the planned meal sheet asks the same four numbers, in the same tiles. */
export { makeStyles as quickAddStyles };
