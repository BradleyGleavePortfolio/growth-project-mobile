/**
 * S3 group 12 with S2's three pack tiles (#CREDIT-S): one suggested pack, with
 * Roman's coverage sentence and the three tiles under it, the suggestion
 * chosen. Two full-width forest buttons follow: "Buy {amount} of credits" buys
 * the chosen tile; "Other amounts" (owner 10-19: a full dark green button, not
 * a subtitle) only opens the custom amount and then leaves (#161-8 op 1). The
 * field's own button reads "Enter an amount" and stays disabled until a valid
 * amount is typed. A tile tap closes the field and brings both buttons back.
 * The existing head-coach gate supplies the pace; this view never calculates a
 * pace or changes checkout. Without a suggestion (REFINE-3-3) nothing is chosen
 * at first: the three tiles and Custom choose, the amount box stands there only
 * for Custom, and one button, quiet until there is a sum, says it and pays. The
 * screen owns the choice, so a cancelled or failed checkout comes back to the
 * same tile or the same open custom amount.
 */
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../theme/ThemeProvider';
import { radius, spacing, typography } from '../../../theme/tokens';
import { PrimaryButton } from '../../../ui/buttons/PrimaryButton';
import { formatCents } from '../../../api/types/coachAIBudget';
import { CREDIT_PACK_NON_REFUNDABLE, creditPacksHidden } from '../../../config/purchaseSurfaces';
import { renewalDay } from '../../../screens/coach/settings/AICreditsRow';
import { useCoachCredits } from './useCoachCredits';
import { paceOf } from './creditPace';
import CreditPackTiles from './CreditPackTiles';
import { buyAmountLabel, CREDIT_CHOICE_COPY, CREDIT_MOMENT_COPY } from './creditCopy';

/** The chosen tile (null = the suggestion, or nothing yet where there is none) and whether Other amounts is open. */
export type PackChoice = { cents: number | null; custom: boolean };

export default function CreditPackSelection({
  options,
  onSelect,
  customField,
  customCents,
  choice,
  onChoice,
}: {
  options: number[];
  onSelect: (choice: number | 'custom') => void;
  customField: React.ReactNode;
  /** The typed amount when it is a valid custom pack (inside the server bounds), else null. */
  customCents: number | null;
  choice: PackChoice;
  onChoice: (choice: PackChoice) => void;
}) {
  const { semanticColors: sc } = useTheme();
  const credits = useCoachCredits();
  const suggestion = credits?.packsSold ? paceOf(credits.budget)?.suggestedCents : null;
  const renews = credits ? renewalDay(credits.budget.period_end) : null;
  const packs = useMemo(() => [...options].sort((x, y) => x - y), [options]);
  const { custom } = choice;
  const fine = (
    <Text style={[styles.fine, { color: sc.textMuted }]} testID="ai-pack-non-refundable">
      {CREDIT_PACK_NON_REFUNDABLE}
    </Text>
  );
  const pick = (cents: number) => onChoice({ cents, custom: false });
  if (suggestion == null || !renews) {
    if (creditPacksHidden()) return null; // as PackOptionsRow: no price where the build sells none
    const chosen = choice.cents != null && packs.includes(choice.cents) ? choice.cents : null;
    const sum = custom ? customCents : chosen;
    return (
      <View style={styles.stack}>
        <CreditPackTiles packs={packs} selected={custom ? null : chosen} onSelect={pick}
          custom={{ on: custom, onPress: () => onChoice({ ...choice, custom: true }) }} />
        {custom ? customField : null}
        <PrimaryButton
          label={sum != null ? CREDIT_CHOICE_COPY.buy(sum) : custom ? CREDIT_MOMENT_COPY.enterAmount : CREDIT_CHOICE_COPY.pickFirst}
          disabled={sum == null}
          onPress={() => { if (sum != null) onSelect(custom ? 'custom' : sum); }}
          testID="credit-pack-buy"
        />
        {fine}
      </View>
    );
  }
  const pack = choice.cents ?? suggestion;
  const roman = `A ${formatCents(suggestion)} pack should cover you until ${renews}.`;
  return (
    <View style={styles.stack}>
      <View style={[styles.card, { backgroundColor: sc.textPrimary }]} testID="credit-pack-suggested">
        <Text style={[styles.caption, { color: sc.bgPrimary }]}>Suggested</Text>
        <Text style={[styles.amount, { color: sc.bgPrimary }]}>{formatCents(suggestion)}</Text>
        <Text style={[styles.roman, { color: sc.bgPrimary }]}>{roman}</Text>
        <View style={styles.tiles}>
          <CreditPackTiles packs={packs} selected={custom ? null : pack} onSelect={pick} onInk />
        </View>
      </View>
      {custom ? (
        <View style={styles.stack} testID="credit-pack-other-amounts">
          {customField}
          <PrimaryButton
            label={customCents == null ? CREDIT_MOMENT_COPY.enterAmount : buyAmountLabel(customCents)}
            disabled={customCents == null}
            onPress={() => onSelect('custom')}
            testID="ai-pack-option-custom"
          />
        </View>
      ) : (
        <>
          <PrimaryButton label={buyAmountLabel(pack)} onPress={() => onSelect(pack)} testID="credit-pack-buy" />
          <PrimaryButton
            label={CREDIT_MOMENT_COPY.otherAmounts}
            expanded={false}
            onPress={() => onChoice({ ...choice, custom: true })}
            testID="credit-pack-other"
          />
        </>
      )}
      {fine}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: spacing.md },
  card: { padding: spacing.xl, borderRadius: radius.card },
  caption: { ...typography.caption },
  amount: { ...typography.display, fontVariant: ['lining-nums'], marginTop: spacing.xs },
  roman: { ...typography.bodySmall, marginTop: spacing.md },
  tiles: { marginTop: spacing.lg },
  fine: { ...typography.bodySmall },
});
