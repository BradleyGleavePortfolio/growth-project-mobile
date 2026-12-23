/** C5 Style C, slice 3: presentation only; checkout stays with its host. */
import React, { useEffect, useRef } from 'react';
import { Animated, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useTheme } from '../../../theme/ThemeProvider';
import { colors, layout, radius, typography } from '../../../theme/tokens';
import { QuietOverline, Screen, footerBottomPadding, useScreenInsets } from '../../../ui';
import { useWindowInsets } from '../../../ui/layout/ScreenArea';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { CoachMark } from '../../../components/purchase/PlanActiveMoment';
import { oneToOneCoachingLabel } from '../../../config/purchaseSurfaces';
import { nameOrNull } from '../../../utils/userName';

export const CLIENT_PLAN_COPY = {
  about: 'About this plan',
  included: "What's included",
  billing: 'Billing',
  due: 'Due today',
  from: (coach: string) => `From ${coach}`,
};

/** PlanMasthead's coach while the name is read: the disc keeps its place, with a check. An empty name draws no disc. */
export const COACH_PENDING = '\ufeff';

function PlanInk({ children, fill = false }: { children: React.ReactNode; fill?: boolean }) {
  const reduced = useReducedMotion();
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const ink = Animated.timing(opacity, { toValue: 1, duration: reduced ? 150 : 200, useNativeDriver: true });
    ink.start();
    return () => ink.stop();
  }, [opacity, reduced]);
  return <Animated.View style={[fill && { flex: 1 }, { opacity }]}>{children}</Animated.View>;
}

export function PlanMasthead({ title, coach: saved, price, onBack, eyebrow, ground, backTestID, maxScale }: {
  title: string; coach: string | null; price?: string; onBack?: () => void;
  /** The pay pages (PayPage): the small line over the title, the page's own green, the Back id, the text size limit. */
  eyebrow?: string; ground?: string; backTestID?: string; maxScale?: number;
}) {
  const coach = nameOrNull(saved);
  const { semanticColors: c } = useTheme();
  return (
    <View style={[s.masthead, { backgroundColor: ground ?? c.surface.masthead }]}>
      <View style={s.headingRow}>
        {onBack ? (
          <TouchableOpacity onPress={onBack} style={s.back} accessibilityRole="button" accessibilityLabel="Back" testID={backTestID}>
            <Ionicons name="chevron-back" size={24} color={c.textOnAccent} />
          </TouchableOpacity>
        ) : null}
        <View style={s.headingText}>
          {eyebrow ? <Text style={[s.eyebrow, { color: c.textOnMastheadMuted }]} maxFontSizeMultiplier={maxScale}>{eyebrow}</Text> : null}
          <Text style={[s.title, { color: c.textOnAccent }]} accessibilityRole="header" maxFontSizeMultiplier={maxScale}>{title}</Text>
          {price ? <Text style={[s.meta, { color: c.textOnAccent }]}>{price}</Text> : null}
        </View>
        {coach || saved === COACH_PENDING ? <CoachMark name={coach} size={44} /> : null}
      </View>
      <View style={[s.rule, { backgroundColor: colors.camel }]} />
      <View style={[s.paperEdge, { backgroundColor: c.bgPrimary }]} />
    </View>
  );
}

export function CoachNote({ description, coach: saved, compact = false }: { description: string | null; coach: string | null; compact?: boolean }) {
  const coach = nameOrNull(saved);
  const { semanticColors: c } = useTheme();
  return description ? (
    <View style={s.note}>
      {coach ? (
        <View style={[s.noteSeal, { backgroundColor: c.surface.masthead }]} accessible={false} importantForAccessibility="no-hide-descendants">
          <Text allowFontScaling={false} style={[s.initial, { color: c.textOnAccent }]}>{coach.trim().charAt(0)}</Text>
        </View>
      ) : null}
      <View style={s.headingText}>
        <Text style={[s.quote, { color: c.textPrimary }]}>{description}</Text>
        {coach && !compact ? <Text style={[s.meta, { color: c.textMuted }]}>{CLIENT_PLAN_COPY.from(coach)}</Text> : null}
      </View>
    </View>
  ) : null;
}

export function PlanOfferCard({ name, price, description, features, coach, onOpen, testID }: {
  name: string; price: string; description: string | null; features: string[];
  coach: string | null; onOpen: () => void; testID: string;
}) {
  const { semanticColors: c } = useTheme();
  return (
    <PlanInk><View style={[s.card, { backgroundColor: c.bgSurface, borderColor: c.border, borderLeftColor: colors.camel }]} testID={testID}>
      <Text style={[s.cardTitle, { color: c.textPrimary }]} accessibilityRole="header">{name}</Text>
      <Text style={[s.cardPrice, { color: c.accentText }]}>{price}</Text>
      {features.length ? <Text style={[s.meta, { color: c.textPrimary }]}>{features.slice(0, 2).join(' · ')}</Text> : null}
      <CoachNote description={description} coach={coach} compact />
      <TouchableOpacity
        style={s.open} onPress={onOpen} accessibilityRole="button"
        accessibilityLabel={`${CLIENT_PLAN_COPY.about}, ${name}, ${price}`} testID={`${testID}-open`}
      >
        <Text style={[s.link, { color: c.accentText }]}>{CLIENT_PLAN_COPY.about}</Text>
        <Ionicons name="chevron-forward" size={18} color={c.accentText} />
      </TouchableOpacity>
    </View></PlanInk>
  );
}

/** STORE-1TO1: every package includes 1:1 coaching with its coach, so this list always shows, W2 first. */
export function PlanIncluded({ coach, features, testID }: { coach: string | null; features: string[]; testID: string }) {
  const { semanticColors: c } = useTheme();
  return (
    <View style={s.section}>
      <QuietOverline style={s.overline} accessibilityRole="header">{CLIENT_PLAN_COPY.included}</QuietOverline>
      {[oneToOneCoachingLabel(nameOrNull(coach)), ...features].map((feature, i) => (
        <View key={i} style={s.feature}>
          <View style={[s.dot, { backgroundColor: colors.camel }]} />
          <Text style={[s.body, { color: c.textPrimary }]} testID={i === 0 ? testID : undefined}>{feature}</Text>
        </View>
      ))}
    </View>
  );
}

export function ClientPlanPage({ name, price, description, features, coach, onBack, outcome, outcomeKey, children, footer }: {
  name: string; price: string; description: string | null; features: string[]; coach: string | null;
  onBack: () => void; outcome: React.ReactNode; outcomeKey: string | null; children: React.ReactNode; footer: React.ReactNode;
}) {
  const { semanticColors: c } = useTheme();
  const insets = useScreenInsets();
  // OFFLINE-BAND-ROOT-M: the page is drawn only in a full-screen Modal (ClientPackagesScreen), from the window's top:
  // its masthead takes the window's top inset (the bottom is the same in both).
  const windowTop = useWindowInsets().top;
  const reduced = useReducedMotion();
  const body = useRef<ScrollView>(null);
  // Style C declined / success boards: the outcome leads the body, so bring the top into view when it changes.
  useEffect(() => {
    if (outcomeKey) body.current?.scrollTo({ y: 0, animated: !reduced });
  }, [outcomeKey, reduced]);
  return (
    <PlanInk fill><StatusBar style="light" /><Screen
      inModal edges={['bottom']} testID="client-plan-page" scroll={false} contentStyle={s.unpadded}
      header={<View style={{ backgroundColor: c.surface.masthead, paddingTop: windowTop + 12, paddingHorizontal: 24 }}>
        <PlanMasthead title={name} price={price} coach={coach} onBack={onBack} />
      </View>}
      footer={footer}
    >
      <ScrollView ref={body} style={s.fill} showsVerticalScrollIndicator={false} testID="client-plan-page-body"
        contentContainerStyle={[s.scroll, { paddingBottom: footer ? layout.gutter : footerBottomPadding(insets.bottom) }]}>
        {outcomeKey ? <View style={s.outcome} testID="client-plan-outcome">{outcome}</View> : null}
        <CoachNote description={description} coach={coach} />
        <PlanIncluded coach={coach} features={features} testID="client-plan-one-to-one" />
        {children}
      </ScrollView>
    </Screen></PlanInk>
  );
}

const s = StyleSheet.create({
  masthead: { marginHorizontal: -24, paddingHorizontal: 24, paddingTop: 16, paddingBottom: 18 },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headingText: { flex: 1, minWidth: 0 },
  title: { ...typography.h2 },
  eyebrow: { ...typography.eyebrow, marginBottom: 2 },
  meta: { ...typography.bodySmall, marginTop: 6 },
  back: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  initial: { ...typography.h2, fontStyle: 'italic' },
  rule: { height: StyleSheet.hairlineWidth, marginTop: 20 },
  paperEdge: { height: 18, marginHorizontal: -24, marginTop: 12, marginBottom: -18, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
  card: { borderWidth: StyleSheet.hairlineWidth, borderLeftWidth: 3, borderRadius: radius.card, padding: 16, marginBottom: 12 },
  cardTitle: { ...typography.h2 },
  cardPrice: { ...typography.h3, fontVariant: ['tabular-nums'], marginTop: 6 },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginVertical: 18 },
  noteSeal: { width: 36, height: 36, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' },
  quote: { ...typography.h3, fontStyle: 'italic' },
  open: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, marginTop: 12, alignSelf: 'flex-start' },
  link: { ...typography.bodyMd },
  section: { marginVertical: 20 },
  overline: { ...typography.eyebrow, marginBottom: 12 },
  feature: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginVertical: 8 },
  dot: { width: 6, height: 6, borderRadius: radius.chip, marginTop: 10 },
  body: { ...typography.body, flex: 1 },
  unpadded: { paddingHorizontal: 0, paddingBottom: 0 },
  fill: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: layout.gutter },
  outcome: { marginTop: 18 },
});
