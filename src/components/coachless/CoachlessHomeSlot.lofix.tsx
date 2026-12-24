/**
 * CoachlessHomeSlot — the client Home surfaces for a person with no coach
 * (A1-COACHLESS; owner 10-01 13:34 "a simple banner at top of homepage" and
 * 13:41 Roman pitch).
 *
 * Gate: server flag `coachless_home` (GET /me/feature-flags; true only for a
 * student while FEATURE_COACHLESS_HOME is on), then GET /coachless/home
 * (`eligible` only while the client has no coach). Off, attached or a coach
 * account: nothing renders.
 *
 *   - part "join" (near the top of Home): JoinCoachBanner (owner 10-09
 *     00:0x) replaced the server-titled banner there. The owner's offer line
 *     and featured coach show inside it only while the featured coach accepts
 *     clients; its button then opens the code sheet prefilled with that code.
 *     With no offer it calls messageCoach (the Messages no-coach view with the
 *     code sheet and Contact support), like every other "Join a coach".
 *     Shown once the server answers eligible or the read fails.
 *   - Roman card (part "roman"): scripted (no AI call). It drops its "Enter
 *     the code" while the join banner can show (one join on Home). Shown only while the server returns
 *     it (featured coach accepting, caps and "Not now" applied server-side).
 *     Each display is recorded once (POST /coachless/roman-card/seen); "Not
 *     now" is persisted (POST /coachless/roman-card/not-now).
 *   - After a join, the welcome moment hands off to the Day 1 plan sheet
 *     (PackageSelectionSheet) with the featured package selected (Android;
 *     on iOS the labelled 1:1 coaching screen, ClientPackages), or to the
 *     coach thread.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { typography, radius } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { useFeatureFlags } from '../../hooks/useFeatureFlags';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useCoachlessClient } from '../../hooks/useCoachlessClient';
import { useEntitlement } from '../../entitlements/EntitlementProvider';
import { useNextWindow } from '../../hooks/useNextWindow';
import { track } from '../../lib/analytics';
import { joinOnItsWay } from '../../lib/joinPackage';
import { logger } from '../../utils/logger';
import { priceLabel, purchasableFromCoachPackage } from '../../lib/planTerms';
import { nonP2PPurchasesHidden } from '../../config/purchaseSurfaces';
import RomanAvatar from '../roman/RomanAvatar';
import { QuietOverline, QuietSection, quietActions } from '../../ui/sections/QuietSection';
import PackageSelectionSheet from '../PackageSelectionSheet';
import CoachCodeSheet from './CoachCodeSheet';
import JoinCoachBanner from './JoinCoachBanner';
import {
  getCoachlessHome,
  markRomanCardNotNow,
  markRomanCardSeen,
  type CoachlessHome,
} from '../../api/coachlessApi';

export const coachlessHomeKey = ['coachless', 'home'] as const;
/** Lets the code sheet finish closing before the plan sheet opens (two modals cannot animate at once on iOS). */
export const PLAN_SHEET_DELAY_MS = 450;
const noop = (): void => undefined;

/** Home renders part "join" after its hero and part "roman" lower; no part = both. */
export default function CoachlessHomeSlot({ part }: { part?: 'join' | 'roman' }): React.ReactElement | null {
  const { flags } = useFeatureFlags();
  const user = useCurrentUser();
  const coachless = useCoachlessClient();
  const { messageCoach } = useEntitlement();
  const qc = useQueryClient();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const enabled = flags.coachless_home && !!user && !user.coach_id;

  const query = useQuery({
    queryKey: coachlessHomeKey,
    queryFn: getCoachlessHome,
    enabled,
    staleTime: 60_000,
  });
  const home: CoachlessHome | null =
    query.data && query.data.enabled && query.data.home.eligible ? query.data.home : null;

  // A new sheet for each tap: one that an iPhone refused comes with the next one.
  const { open: openSheet, close: closeSheet, ...sheet } = useNextWindow<string>();
  const [plan, setPlan] = useState<{ packageId: string | null } | null>(null);
  const [romanHidden, setRomanHidden] = useState(false);
  const seenFor = useRef<string | null>(null);
  const planTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (planTimer.current) clearTimeout(planTimer.current);
    },
    [],
  );

  const roman =
    part !== 'join' && home && home.roman_card && home.banner?.code && !romanHidden ? home.roman_card : null;
  const joinOnHome = enabled && coachless;
  const showJoin = part !== 'roman' && joinOnHome && (query.isError || !!home);
  const offerCode = home?.banner?.offer_text && home.banner.code ? home.banner.code : null;

  // One impression per displayed card (the server applies the caps).
  useEffect(() => {
    if (!roman) return;
    const id = `${roman.code}|${roman.text}`;
    if (seenFor.current === id) return;
    seenFor.current = id;
    track('coachless_roman_card_shown');
    markRomanCardSeen()
      .then((r) => {
        if (!r.visible) setRomanHidden(true);
      })
      .catch((e: unknown) => logger.warn('CoachlessHomeSlot', 'roman card seen not recorded', e));
  }, [roman]);

  const notNow = useCallback(() => {
    setRomanHidden(true);
    track('coachless_roman_card_not_now');
    markRomanCardNotNow()
      .then(() => qc.invalidateQueries({ queryKey: coachlessHomeKey }))
      .catch((e: unknown) => logger.warn('CoachlessHomeSlot', 'roman card not-now not recorded', e));
  }, [qc]);

  const refetchHome = useCallback(() => {
    void qc.invalidateQueries({ queryKey: coachlessHomeKey });
  }, [qc]);

  if (!flags.coachless_home) return null;

  return (
    <>
      {showJoin ? (
        <JoinCoachBanner
          offer={home ? <Banner home={home} presentation="offer" onUseCode={noop} onEnterCode={noop} /> : null}
          onJoin={offerCode ? () => { if (!joinOnItsWay()) openSheet(offerCode); } : messageCoach}
        />
      ) : null}
      {roman ? (
        <RomanCard text={roman.text} onEnterCode={joinOnHome ? undefined : () => openSheet(roman.code)} onNotNow={notNow} />
      ) : null}
      {sheet.visible ? (
        <CoachCodeSheet
          key={sheet.opening}
          visible
          initialCode={sheet.of}
          onClose={() => closeSheet()}
          onAttached={refetchHome}
          onChoosePlan={(packageId) => {
            // B-386-OPUS-1: iOS sells a client plan only on the labelled 1:1
            // coaching screen (store package P0); Android keeps the Day 1 sheet.
            if (nonP2PPurchasesHidden()) {
              navigation.navigate('MoreTab', { screen: 'ClientPackages', initial: false });
              return;
            }
            planTimer.current = setTimeout(() => setPlan({ packageId }), PLAN_SHEET_DELAY_MS);
          }}
          onMessageCoach={() => navigation.navigate('Messages')}
        />
      ) : null}
      {plan ? (
        <PackageSelectionSheet
          visible
          initialPackageId={plan.packageId}
          onDismiss={() => setPlan(null)}
          onPaymentSuccess={() => setPlan(null)}
        />
      ) : null}
    </>
  );
}

export function Banner({
  home,
  onUseCode,
  onEnterCode,
  presentation = 'card',
}: {
  home: CoachlessHome;
  onUseCode: (code: string) => void;
  onEnterCode: () => void;
  /** 'section' = Home's hairline look (DES-K2-128); 'offer' = only the offer and coach (JoinCoachBanner). */
  presentation?: 'card' | 'section' | 'offer';
}) {
  const { semanticColors: sc } = useTheme();
  const banner = home.banner;
  if (!banner) return null;
  const coach = home.featured_coach;
  const pkg = coach?.package ? purchasableFromCoachPackage(coach.package) : null;
  const offerCode = banner.offer_text && banner.code ? banner.code : null;
  const section = presentation === 'section';
  const offer = (
    <>
      {offerCode ? (
        <Text style={[styles.body, { color: sc.textPrimary }]} testID="coachless-offer">
          {banner.offer_text}
        </Text>
      ) : null}
      {offerCode && coach ? (
        <View style={styles.coach} testID="coachless-featured-coach">
          {coach.photo_url ? (
            <Image source={{ uri: coach.photo_url }} style={styles.photo} accessibilityIgnoresInvertColors />
          ) : null}
          <View style={{ flex: 1 }}>
            {coach.name ? <Text style={[styles.coachName, { color: sc.textPrimary }]}>{coach.name}</Text> : null}
            {coach.business_name ? (
              <Text style={[styles.small, { color: sc.textMuted }]}>{coach.business_name}</Text>
            ) : null}
            {coach.package ? (
              <Text style={[styles.small, { color: sc.textMuted }]}>
                {pkg ? `${coach.package.name}, ${priceLabel(pkg)}` : coach.package.name}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}
    </>
  );
  if (presentation === 'offer') return offer;
  const content = (
    <>
      <Text style={[styles.title, { color: sc.textPrimary }]}>{banner.title}</Text>
      {offer}
    </>
  );
  if (section) {
    return (
      <QuietSection testID="coachless-banner" accessibilityRole="summary">
        {content}
        <View style={quietActions.row}>
          {offerCode ? (
            <Pressable
              onPress={() => onUseCode(offerCode)}
              accessibilityRole="button"
              testID="coachless-use-code"
              style={({ pressed }) => [quietActions.action, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Text style={[quietActions.label, { color: sc.accentText }]}>{`Use code ${offerCode}`}</Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={onEnterCode}
            accessibilityRole="button"
            testID="coachless-enter-code"
            style={({ pressed }) => [quietActions.action, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Text style={[quietActions.label, { color: offerCode ? sc.textMuted : sc.accentText }]}>
              {offerCode ? 'Enter a different code' : 'Enter a coach code'}
            </Text>
          </Pressable>
        </View>
      </QuietSection>
    );
  }
  return (
    <View
      style={[styles.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }]}
      testID="coachless-banner"
      accessibilityRole="summary"
    >
      {content}
      {offerCode ? (
        <Pressable
          onPress={() => onUseCode(offerCode)}
          accessibilityRole="button"
          testID="coachless-use-code"
          style={({ pressed }) => [styles.cta, { backgroundColor: sc.accent, opacity: pressed ? 0.85 : 1 }]}
        >
          <Text style={[styles.ctaText, { color: sc.textOnAccent }]}>{`Use code ${offerCode}`}</Text>
        </Pressable>
      ) : null}
      <Pressable
        onPress={onEnterCode}
        accessibilityRole="button"
        testID="coachless-enter-code"
        style={({ pressed }) => [styles.link, { opacity: pressed ? 0.6 : 1 }]}
      >
        <Text style={[styles.linkText, { color: sc.textPrimary }]}>
          {offerCode ? 'Enter a different code' : 'Enter a coach code'}
        </Text>
      </Pressable>
    </View>
  );
}

/** No onEnterCode = no "Enter the code" (Home's join banner already offers it). */
export function RomanCard({ text, onEnterCode, onNotNow }: { text: string; onEnterCode?: () => void; onNotNow: () => void }) {
  const { semanticColors: sc } = useTheme();
  return (
    <QuietSection testID="coachless-roman-card">
      <View style={styles.head}>
        <RomanAvatar crop="neutral" size={32} />
        <QuietOverline style={styles.headOverline}>FROM ROMAN</QuietOverline>
      </View>
      <Text style={[styles.body, { color: sc.textPrimary, marginTop: 12 }]}>{text}</Text>
      <View style={quietActions.row}>
        {onEnterCode ? (
          <Pressable onPress={onEnterCode} accessibilityRole="button" testID="coachless-roman-yes" style={quietActions.action}>
            <Text style={[quietActions.label, { color: sc.accentText }]}>Enter the code</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={onNotNow} accessibilityRole="button" testID="coachless-roman-not-now" style={quietActions.action}>
          <Text style={[quietActions.label, { color: sc.textMuted }]}>Not now</Text>
        </Pressable>
      </View>
    </QuietSection>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 0.5, borderRadius: radius.lg, paddingHorizontal: 20, paddingVertical: 18, marginBottom: 24 },
  head: { flexDirection: 'row', alignItems: 'center' },
  headOverline: { marginLeft: 12, marginBottom: 0 },
  title: { ...typography.bodyMd, marginBottom: 6 },
  body: { ...typography.body, marginBottom: 12 },
  small: { ...typography.bodySmall },
  coach: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  coachName: { ...typography.bodyMd },
  photo: { width: 44, height: 44, borderRadius: 22, marginRight: 12 },
  cta: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  ctaText: { ...typography.bodyMd },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', marginTop: 4 },
  linkText: { ...typography.bodyMd, textDecorationLine: 'underline' },
});
