/**
 * AllergySafetyPrompt — one-time bottom sheet that asks newly-onboarded
 * lean users about food restrictions BEFORE they browse recipes.
 *
 * Why this exists
 * ───────────────
 * Wave 5's lean onboarding dropped the legacy 10-step flow's
 * `restrictions` chip set. This prompt asks for it again and saves it to
 * `profile.diet_restrictions` (backend `dietary_restrictions`).
 *
 * ALLERGY-M-130: what the copy says about hiding follows `rule` (the caller
 * reads GET /recipes/allergens, src/lib/recipeAllergens.ts). 'on': the server
 * hides shared recipes whose author declared one of the saved allergens, so
 * the copy says so and that undeclared recipes still show. 'off' (a backend
 * without the rule, ALLERGY-128): recipes are not filtered. 'unknown': no
 * claim either way. Every state tells the client to check each recipe's
 * ingredients.
 *
 * Trigger conditions (managed by the caller — useAllergySafetyPrompt):
 *   - User completed the lean flow (lean_onboarding_done === 'true')
 *   - profile.diet_restrictions is NOT an array (i.e. unanswered)
 *   - We have not yet shown the prompt this session/install
 *     (allergy_prompt_shown !== 'true')
 *
 * Once the user dismisses the prompt with EITHER an explicit answer or
 * "Set this up later", we set `allergy_prompt_shown=true` so we never
 * re-prompt. Repeated prompts are nagging; users can always update their
 * restrictions from Edit Profile.
 */
import React from 'react';
import { Modal, View, Text, Pressable, StyleSheet, ScrollView } from 'react-native';
import { colors, layout, lightTokens, typography, radius } from '../theme/tokens';
import { footerBottomPadding, useScreenInsets } from '../ui/layout/Screen';
import SheetGrip from './log/SheetGrip';
import type { RecipeAllergenRule } from '../lib/recipeAllergens';

const LEDE: Record<RecipeAllergenRule, string> = {
  on:
    'This is saved to your profile. Recipes that list an allergen you choose are hidden. ' +
    'Vegetarian, Vegan and Pescatarian are saved but do not hide recipes. Recipes without declared ' +
    "allergens still show, so check each recipe's ingredients before you cook. Choose None if you have no restrictions.",
  off:
    "This is saved to your profile. Recipes are not filtered by it, so check each recipe's ingredients " +
    'before you cook. Choose None if you have no restrictions.',
  unknown:
    "This is saved to your profile. Check each recipe's ingredients before you cook. Choose None if you have no restrictions.",
};

// Each label is saved as typed; the backend (src/recipes/allergens.ts) maps the allergy ones to
// its allergen codes. Soy, Sesame and Fish are the allergen names it maps (ALLERGY-CHOICES-131).
const RESTRICTION_OPTIONS = [
  'None',
  'Nut Allergy',
  'Peanut Allergy',
  'Shellfish Allergy',
  'Egg Allergy',
  'Dairy Allergy',
  'Soy',
  'Sesame',
  'Fish',
  'Gluten-Free',
  'Vegetarian',
  'Vegan',
  'Pescatarian',
];

interface Props {
  visible: boolean;
  onDismiss: () => void;
  /** Called with the chosen restrictions array (possibly empty if user picked "None"). */
  onSubmit: (restrictions: string[]) => Promise<void> | void;
  /** Called when the user chooses "Set this up later" without selecting. */
  onLater: () => Promise<void> | void;
  /** Whether the server hides recipes by saved allergens; absent = 'off' (the copy before the rule). */
  rule?: RecipeAllergenRule;
}

export default function AllergySafetyPrompt({
  visible,
  onDismiss,
  onSubmit,
  onLater,
  rule = 'off',
}: Props) {
  const [selected, setSelected] = React.useState<string[]>([]);
  const [submitting, setSubmitting] = React.useState(false);
  const insets = useScreenInsets();
  const scroll = React.useRef<ScrollView>(null);

  const toggle = (label: string) => {
    setSelected((prev) => {
      if (label === 'None') {
        // None is mutually exclusive with everything else.
        return prev.includes('None') ? [] : ['None'];
      }
      const without = prev.filter((x) => x !== 'None');
      return prev.includes(label)
        ? without.filter((x) => x !== label)
        : [...without, label];
    });
  };

  const canSubmit = selected.length > 0;

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      // "None" answer → empty array (the canonical "I have no restrictions").
      const payload = selected.includes('None') ? [] : selected;
      await onSubmit(payload);
    } finally {
      setSubmitting(false);
      onDismiss();
    }
  };

  const handleLater = async () => {
    setSubmitting(true);
    try {
      await onLater();
    } finally {
      setSubmitting(false);
      onDismiss();
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={handleLater}
      onShow={() => scroll.current?.flashScrollIndicators()}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { paddingBottom: footerBottomPadding(insets.bottom) }]} accessibilityViewIsModal testID="allergy-sheet">
          <SheetGrip />
          {/* Words and choices in one scroll: at large text the words alone fill the sheet, and the choices must still be
              reached. Its bar, in the side margin, shows as the sheet comes up with more than fits. */}
          <ScrollView ref={scroll} style={styles.scroll} contentContainerStyle={styles.scrollIn} testID="allergy-scroll">
            <Text style={styles.eyebrow}>BEFORE YOU BROWSE</Text>
            <Text style={styles.headline} accessibilityRole="header">Anything to avoid?</Text>
            <Text style={styles.lede}>{LEDE[rule]}</Text>
            <View style={styles.chipsContainer}>
              {RESTRICTION_OPTIONS.map((label) => {
                const isSelected = selected.includes(label);
                return (
                  <Pressable
                    key={label}
                    onPress={() => toggle(label)}
                    style={[styles.chip, isSelected ? styles.chipSelected : null]}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    accessibilityState={{ selected: isSelected }}
                  >
                    <Text
                      style={[
                        styles.chipLabel,
                        isSelected ? styles.chipLabelSelected : null,
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>

          <Pressable
            onPress={handleSubmit}
            disabled={!canSubmit || submitting}
            style={[
              styles.primaryBtn,
              (!canSubmit || submitting) && styles.primaryBtnDisabled,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Save restrictions"
            accessibilityState={{ disabled: !canSubmit || submitting }}
          >
            <Text style={[styles.primaryBtnText, (!canSubmit || submitting) && styles.primaryBtnTextDisabled]}>SAVE</Text>
          </Pressable>

          <Pressable
            onPress={handleLater}
            disabled={submitting}
            style={styles.laterBtn}
            accessibilityRole="button"
            accessibilityLabel="Set this up later"
          >
            <Text style={[styles.laterText, submitting && styles.laterTextDisabled]}>Set this up later</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

// FOODEDIT-C-M: the food area's sheet (C2 C_portion): grip, small line, serif line, words in graphite, one forest button,
// one quiet link. The choices are outlined pills; the chosen one is filled forest, as the kitchen's round check is.
const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: lightTokens.overlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: lightTokens.bgPrimary,
    paddingHorizontal: layout.gutter,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    maxHeight: '88%',
  },
  eyebrow: {
    ...typography.eyebrow,
    fontFamily: 'Inter_600SemiBold',
    fontWeight: '600',
    color: colors.graphite,
    marginBottom: 2,
  },
  headline: {
    ...typography.h2,
    color: colors.ink,
  },
  lede: {
    ...typography.bodySmall,
    lineHeight: 20,
    color: colors.graphite,
    marginTop: 6,
    marginBottom: 16,
  },
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
    marginHorizontal: -layout.gutter,
  },
  scrollIn: {
    paddingHorizontal: layout.gutter,
  },
  chipsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: layout.touchMin,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: lightTokens.border,
    borderRadius: radius.chip,
    backgroundColor: lightTokens.bgSurface,
  },
  chipSelected: {
    borderColor: colors.forest,
    backgroundColor: colors.forest,
  },
  chipLabel: {
    ...typography.bodyMd,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: 0,
    color: colors.ink,
  },
  chipLabelSelected: {
    color: lightTokens.textOnAccent,
  },
  primaryBtn: {
    minHeight: layout.buttonHeight,
    borderRadius: radius.button,
    backgroundColor: colors.forest,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
  },
  primaryBtnDisabled: {
    backgroundColor: lightTokens.disabledBg,
  },
  primaryBtnText: {
    ...typography.bodyMd,
    fontFamily: 'Inter_600SemiBold',
    fontWeight: '600',
    fontSize: 14,
    lineHeight: 18,
    letterSpacing: 0.6,
    color: lightTokens.textOnAccent,
  },
  primaryBtnTextDisabled: { color: lightTokens.textOnDisabled },
  laterBtn: {
    minHeight: layout.touchMin,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  laterText: {
    ...typography.body,
    lineHeight: 22,
    color: colors.graphite,
    textDecorationLine: 'underline',
  },
  // While a save is pending Later cannot be tapped: it keeps the disabled stone (#168-13 applies to live text only).
  laterTextDisabled: { color: colors.stone },
});
