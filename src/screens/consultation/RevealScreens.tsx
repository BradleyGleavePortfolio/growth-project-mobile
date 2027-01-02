/**
 * Consultation end states: summary, preparing, macro reveal, plan reveal,
 * paused, and the calm completion-problem state. Numbers and the program
 * come only from the server (POST /me/onboarding/complete); nothing here
 * computes macros on the device.
 * CONSULT-C-M (owner #ALM-E182, C7 Style B): your answers, paused and could not save are light pages with a forest card
 * (B_offline, B_food1, B_under16); preparing, daily targets and your plan are forest to the edges (B_loading, B_plan).
 */
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { HapticService } from '../../ui/haptics/haptics.service';
import RomanAvatar from '../../components/roman/RomanAvatar';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { Headline, type TextLinkProps } from '../../ui';
import type { Answers } from '../../lib/consultation/types';
import type { CompleteOnboardingResponse } from '../../api/consultationApi';
import { anyScreeningYes, CopyContext, fillCopy } from '../../lib/consultation/engine';
import {
  buildSummary,
  firstSessionLine,
  firstSessionWeekday,
  macroRomanLine,
  planWeekdays,
  proteinExample,
  REVEAL_COPY,
  sessionMinutesLine,
  weeksEyebrow,
} from '../../lib/consultation/copy';
import { FadeIn, FOREST_CARD_PAD, ForestCard, Frame, PREP_BAR, PrimaryButton, RomanCard, RomanLine, TextLink, useConsultationStyles, useFittedTitle } from './components';
import { InSight } from './inSight';
import { SUPPORT_EMAIL } from '../../constants/support';
import { layout, typography } from '../../theme/tokens';
import { FitText } from '../../ui/text/FitText';
import { SupportEmailFallback, useSupportEmail } from '../../components/support/SupportEmailFallback';
import { nameOrNull } from '../../utils/userName';

/** An underlined line on the forest; the long explanation opens on paper under it, since the green holds short text only. */
function Disclosure({ label, children, testID }: { label: string; children: React.ReactNode; testID?: string }) {
  const { s } = useConsultationStyles();
  const [open, setOpen] = useState(false);
  return (
    <InSight on={open} style={{ marginTop: 16 }}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        testID={testID}
        style={({ pressed }) => [s.forestLink, pressed && s.pressed]}
      >
        <Text style={s.forestLinkText}>{label}</Text>
      </Pressable>
      {open ? <FadeIn style={s.paperCard}>{children}</FadeIn> : null}
    </InSight>
  );
}

/** One of the client's numbers in an outlined tile on the forest: B_plan's two (`big`), or B_food1's name under it. */
function NumberTile({ label, value, unit, big, testID }: { label: string; value: string; unit?: string; big?: boolean; testID?: string }) {
  const { s } = useConsultationStyles();
  const minWidth = 92 * Math.min(1.4, useWindowDimensions().fontScale);
  return (
    <View accessible accessibilityLabel={`${label} ${value}${unit ? ' grams' : ''}`} style={[s.numberTile, { minWidth }]}>
      {big ? (
        <>
          {/* The caps are the mastheads' own (StyleCMastText): half of a 320 pt page holds the word and the number whole. */}
          <Text style={[s.eyebrow, s.eyebrowB, s.numberCaps]} maxFontSizeMultiplier={1.3}>{label}</Text>
          <FitText style={[s.number, s.numberBig]} maxFontSizeMultiplier={1.4} room={(w) => (w - 2 * layout.gutter - 10) / 2 - 30} tail={unit ? [` ${unit}`, s.numberUnit] : null}>
            {value}
          </FitText>
        </>
      ) : (
        <>
          <Text style={s.number} testID={testID} maxFontSizeMultiplier={1.4}>{`${value} ${unit}`}</Text>
          <Text style={s.numberLabel} maxFontSizeMultiplier={2}>{label}</Text>
        </>
      )}
    </View>
  );
}

/** Roman at work (B_loading): the bar fills once and waits; with Reduce Motion it stands still, as drawn. */
function PreparingBar() {
  const { s } = useConsultationStyles();
  const reduced = useReducedMotion();
  const at = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    at.setValue(reduced ? 0.45 : 0);
    if (reduced) return undefined;
    const run = Animated.timing(at, { toValue: 0.92, duration: 2600, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [at, reduced]);
  return (
    <View style={s.prepTrack}>
      <Animated.View style={[s.prepFill, { transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [-PREP_BAR, 0] }) }] }]} />
    </View>
  );
}

// ─── Summary ─────────────────────────────────────────────────────────────────

export function SummaryScreen({
  answers,
  ctx,
  now,
  onEdit,
  onBack,
  onPrepare,
  preparing,
}: {
  answers: Answers;
  ctx: CopyContext;
  now: Date;
  onEdit: (chapter: 1 | 2 | 3 | 4 | 6) => void;
  onBack: () => void;
  onPrepare: () => void;
  preparing?: boolean;
}) {
  const { s } = useConsultationStyles();
  // Prototype 43: every chapter works offline; only Prepare needs the network.
  // The app-wide OfflineBanner already shows above the flow.
  const net = useNetworkStatus();
  const offline = !net.isOnline || net.isInternetReachable === false;
  // Prototype 43: "retries on reconnect and moves on by itself". Once the
  // phone was offline on this screen, the first reconnect prepares the plan
  // (once per visit), as Roman's offline line promises.
  const wasOffline = useRef(false);
  const autoPrepared = useRef(false);
  useEffect(() => {
    if (offline) {
      wasOffline.current = true;
      return;
    }
    if (wasOffline.current && !preparing && !autoPrepared.current) {
      autoPrepared.current = true;
      onPrepare();
    }
  }, [offline, preparing, onPrepare]);
  const sections = buildSummary(answers, now);
  // Month first on every phone: v1 is sold in the US (CONSULT-DATE-M). The hard space keeps "October 14" on one line.
  const day = now.toLocaleDateString('en-US', { month: 'long', day: 'numeric' }).replace(' ', '\u00a0');
  const forName = ctx.firstName?.trim() ? `Prepared for ${ctx.firstName.trim()} · ` : '';
  const prepare = (
    <PrimaryButton
      wrap
      label={offline && !preparing ? REVEAL_COPY.offlineCta : 'Prepare my plan'}
      onPress={onPrepare}
      disabled={preparing || offline}
      style={preparing ? s.atRest : undefined}
      testID="consult-prepare"
    />
  );
  if (preparing) {
    return (
      <Frame key="preparing" look="forest" testID="consult-screen-PREP" footer={prepare}>
        <View accessibilityRole="progressbar" accessibilityLiveRegion="polite" accessibilityLabel="Preparing your plan" testID="consult-preparing" style={s.prep}>
          <View style={s.prepFace}><RomanAvatar crop="neutral" size={64} /></View>
          <Headline align="center" style={[s.forestTitle, { marginTop: 20 }]}>Preparing your plan</Headline>
          <Text style={[s.body, s.romanOnForest, { textAlign: 'center', marginTop: 12 }]}>{"One moment. I'm working through your numbers."}</Text>
          <PreparingBar />
        </View>
      </Frame>
    );
  }
  return (
    <Frame look="tiles" onBack={onBack} testID="consult-screen-SUM" footer={prepare}>
      <ForestCard>
        <Text style={[s.eyebrow, s.eyebrowB, s.numberCaps]}>{`${forName}${day}`}</Text>
        <Headline style={[s.forestTitle, { marginTop: 10 }]}>Your consultation</Headline>
      </ForestCard>
      {sections.map((sec) => (
        <View key={sec.title} style={s.answerTile}>
          <View style={s.answerHead}>
            <Text style={[s.rowLabel, { flexShrink: 1 }]}>{sec.title}</Text>
            {sec.editChapter ? (
              <Pressable
                onPress={() => onEdit(sec.editChapter as 1 | 2 | 3 | 4 | 6)}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${sec.title.toLowerCase()}`}
                hitSlop={10}
                testID={`summary-edit-${sec.editChapter}`}
                style={({ pressed }) => [s.answerEdit, pressed && s.pressed]}
              >
                <Text style={[s.linkText, s.linkAccent, { textDecorationLine: 'underline' }]}>Edit</Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={[s.small, s.grey]}>{sec.body}</Text>
        </View>
      ))}
      <RomanCard style={{ marginTop: 16 }} text={offline ? REVEAL_COPY.offlineRoman : "That's everything I need. Shall I prepare your numbers and your plan?"} />
    </Frame>
  );
}

// ─── Completion problem (409 / network) ──────────────────────────────────────

export type CompleteProblem =
  | 'not_attached'
  | 'consultation_incomplete'
  | 'consent_missing'
  | 'consent_version_mismatch'
  | 'clinic_not_configured'
  | 'completion_in_progress'
  | 'invalid_answers'
  | 'network'
  | 'unknown';

const PROBLEM_COPY: Record<CompleteProblem, { head: string; body: string; cta: string }> = {
  not_attached: {
    head: 'A coach link is needed.',
    body: 'Your answers are saved. A coach must be linked before your numbers and plan can be prepared. Contact support for help with the link, or try again.',
    cta: 'Try again',
  },
  consultation_incomplete: {
    head: 'A few answers are still needed.',
    body: "Your answers are saved. I'll take you to the first one that still needs an answer.",
    cta: 'Take me there',
  },
  consent_missing: {
    head: 'One box still needs your agreement.',
    body: "Before I can prepare your plan, I'll need the first box at the start of the consultation, the training waiver and agreement to coach you. Nothing more is sent until it is ticked.",
    cta: 'Take me there',
  },
  consent_version_mismatch: {
    head: 'The agreement has been updated.',
    body: 'Please update the app to read the current agreement, then tick the first box again.',
    cta: 'Review the agreement',
  },
  clinic_not_configured: {
    head: 'Your plan could not be prepared.',
    body: 'Your answers are saved. The required coach setup is incomplete. Contact support for help, or try again.',
    cta: 'Try again',
  },
  completion_in_progress: {
    head: 'Your plan is already being prepared.',
    body: 'Give it a moment, then try again.',
    cta: 'Try again',
  },
  invalid_answers: {
    head: 'A few answers need another look.',
    body: `Some of your answers could not be saved as they are. They are kept on this phone. Please look over the summary, change anything that looks wrong, and try again. If it happens again, write to ${SUPPORT_EMAIL}.`,
    cta: 'Review my answers',
  },
  network: {
    head: "I couldn't reach the server.",
    body: 'Your answers are saved on this phone. When you are back online, I can prepare everything.',
    cta: 'Try again',
  },
  unknown: {
    head: 'I could not prepare your plan just now.',
    body: `The server ran into a problem. Your answers are kept on this phone, so nothing is lost. Tap Try again. If it happens again, write to ${SUPPORT_EMAIL}.`,
    cta: 'Try again',
  },
};

/**
 * The support line for an unexpected failure (owner rule 2026-10-01 13:34):
 * the short reference of the failed request, to quote to support.
 */
export function referenceLine(reference: string | null | undefined): string | null {
  return reference ? `Reference: ${reference}. Mention it if you write to support.` : null;
}

/**
 * Operator C-310-3: a minimal way out of the problem and paused screens.
 * "Try again" (or Continue) stays the primary action; below it, contact
 * support by email and, when the host provides it, sign out.
 */
export const ESCAPE_COPY = {
  support: 'Contact support',
  signOut: 'Sign out',
  signOutTitle: 'Sign out?',
  signOutBody: 'Answers that have not reached the server yet are removed from this phone. You can sign in again at any time.',
  cancel: 'Cancel',
} as const;

export const CONSULT_SUPPORT_SUBJECT = 'Help with my consultation';

/** The ways out the host can open (FIXAGE R4; AGEDELETE: the consultation's stop and paused screens too). */
export type AccountExits = { onSignOut?: () => void; onOpenDataExport?: () => void; onOpenDeleteAccount?: () => void };

/** Download my data and Delete my account (when the host opens them) above support and sign out. */
export function EscapeRow({ onSignOut, onOpenDataExport, onOpenDeleteAccount }: AccountExits) {
  const { s, palette } = useConsultationStyles();
  // One tile of forest lines, the whole width each, like the rows of your answers.
  const row = (line: boolean): Partial<TextLinkProps> => ({ tone: 'accent', underline: false, style: [s.wayOut, line && s.wayOutLine] });
  // Sol B-324-1: if no email app opens, the address (selectable), Copy and
  // Try again show in place, not in a dismissible alert.
  const supportEmail = useSupportEmail(CONSULT_SUPPORT_SUBJECT);
  return (
    <View style={[s.answerTile, s.waysOut]} testID="consult-escape">
      {onOpenDataExport ? <TextLink {...row(true)} label="Download my data" onPress={onOpenDataExport} testID="consult-data-export" /> : null}
      {onOpenDeleteAccount ? <TextLink {...row(true)} label="Delete my account" onPress={onOpenDeleteAccount} testID="consult-delete-account" /> : null}
      <InSight on={supportEmail.state !== 'idle' && supportEmail.state}>
        <TextLink
          {...row(!!onSignOut)}
          label={ESCAPE_COPY.support}
          role="link"
          testID="consult-support"
          onPress={() => {
            void supportEmail.open();
          }}
        />
        <SupportEmailFallback handle={supportEmail} textStyle={s.body} linkColor={palette.accentText} testID="consult-support-fallback" />
      </InSight>
      {onSignOut ? (
        <TextLink
          {...row(false)}
          label={ESCAPE_COPY.signOut}
          testID="consult-sign-out"
          onPress={() =>
            Alert.alert(ESCAPE_COPY.signOutTitle, ESCAPE_COPY.signOutBody, [
              { text: ESCAPE_COPY.cancel, style: 'cancel' },
              { text: ESCAPE_COPY.signOut, style: 'destructive', onPress: onSignOut },
            ])
          }
        />
      ) : null}
    </View>
  );
}

const PROBLEM_WORDS_LIMIT = 1.8;

/**
 * The support address in a forest card, with its full stop, never breaks: it grows with the words round it until it
 * fills its line. A letter of it is half its size wide in Inter, and a little room is left for a phone that rounds up.
 */
function useWholeAddress() {
  const room = useWindowDimensions().width - 2 * (layout.gutter + FOREST_CARD_PAD);
  const size = typography.body.fontSize;
  const fits = room / ((SUPPORT_EMAIL.length + 1) * 0.515 * size);
  return { style: { fontSize: size * Math.min(1, fits) }, limit: Math.min(PROBLEM_WORDS_LIMIT, Math.max(1, fits)) };
}

export function CompleteProblemScreen({
  problem,
  onAction,
  onBack,
  onSignOut,
  reference,
}: {
  problem: CompleteProblem;
  onAction: () => void;
  onBack: () => void;
  onSignOut?: () => void;
  /** Short support reference of the failed request (unknown and invalid answers only). */
  reference?: string | null;
}) {
  const { s } = useConsultationStyles();
  const c = PROBLEM_COPY[problem];
  const [before, after] = c.body.split(SUPPORT_EMAIL) as [string, string?];
  const address = useWholeAddress();
  const ref = problem === 'unknown' || problem === 'invalid_answers' ? referenceLine(reference) : null;
  return (
    <Frame look="tiles" onBack={onBack} testID={`consult-problem-${problem}`} footer={<PrimaryButton wrap label={c.cta} onPress={onAction} testID="consult-problem-action" />}>
      {/* Prototype 44 CalmError: Roman's face, a serif sentence, no red, no error haptic. */}
      <ForestCard style={{ marginTop: 8 }}>
        <View testID="consult-problem-roman">
          <RomanAvatar crop="neutral" size={40} />
        </View>
        <Headline style={[s.forestTitle, { marginTop: 14 }]}>{c.head}</Headline>
        <Text style={[s.onForestMuted, { marginTop: 12 }]} maxFontSizeMultiplier={PROBLEM_WORDS_LIMIT}>
          {before}
          {after === undefined ? null : <Text style={address.style} maxFontSizeMultiplier={address.limit}>{`${SUPPORT_EMAIL}${after}`}</Text>}
        </Text>
      </ForestCard>
      {ref ? (
        <Text style={[s.small, s.grey, { marginTop: 16 }]} selectable testID="consult-problem-reference">
          {ref}
        </Text>
      ) : null}
      <EscapeRow onSignOut={onSignOut} />
    </Frame>
  );
}

// ─── Paused ─────────────────────────────────────────────────────────────────

export function PausedScreen({ ctx, onResume, ...exits }: { ctx: CopyContext; onResume: () => void } & AccountExits) {
  const { s } = useConsultationStyles();
  return (
    <Frame look="tiles" testID="consult-paused" footer={<PrimaryButton wrap label="Continue my consultation" onPress={onResume} testID="consult-resume" />}>
      <ForestCard>
        <Headline style={s.forestTitle}>Your place is kept.</Headline>
        <RomanLine onForest text={fillCopy(REVEAL_COPY.paused, ctx)} />
      </ForestCard>
      <EscapeRow {...exits} />
    </Frame>
  );
}

// ─── Macro reveal ────────────────────────────────────────────────────────────

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
/** The server's name for the method, as people write it. */
const METHOD_NAME: Record<string, string> = { mifflin_st_jeor: 'Mifflin-St Jeor' };

export function MacroRevealScreen({
  result,
  held,
  answers,
  ctx,
  onNext,
}: {
  result: CompleteOnboardingResponse;
  /** caloriesHeld: these numbers keep the weight as it is. null: an answer was changed since they were made. */
  held: boolean | null;
  answers: Answers;
  ctx: CopyContext;
  onNext: () => void;
}) {
  const { s } = useConsultationStyles();
  const m = result.macros;
  const coach = nameOrNull(result.coach?.display_name) ?? ctx.coachName ?? null;
  const c2 = { ...ctx, coachName: coach };
  // Opus C-4 / contract item 8: never-trackers see calories and protein only
  // in week one. The full targets are still set on the server.
  const simple = result.macro_display_mode === 'simple';
  // Prototype 39: the numbers arrive with one success haptic (the Settings
  // switch is honoured; no engine means nothing happens), no count-up.
  useEffect(() => {
    void HapticService.success();
  }, []);
  const questionsLine = fillCopy(REVEAL_COPY.macroQuestions, c2);
  const rows = (simple
    ? [['Protein', m.protein_g]]
    : [['Protein', m.protein_g], ['Carbs', m.carbs_g], ['Fat', m.fat_g]]) as ReadonlyArray<readonly [string, number]>;
  return (
    <Frame look="forest" testID="consult-screen-MACRO" footer={<PrimaryButton wrap label="Next: your plan" tone="cream" onPress={onNext} testID="consult-macro-next" />}>
      <FadeIn><Text style={[s.eyebrow, s.eyebrowB, s.numberCaps]}>Your daily targets</Text></FadeIn>
      <FadeIn delayIndex={1} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 10, marginTop: 12 }}>
        <FitText style={[s.display, s.dayTotal]} maxFontSizeMultiplier={2} room={(w) => w - 2 * layout.gutter} accessibilityLabel={`${fmt(m.calories)} calories a day`} testID="macro-calories">
          {fmt(m.calories)}
        </FitText>
        <Text style={s.onForestMuted}>kcal</Text>
      </FadeIn>
      <FadeIn delayIndex={1}><Text style={s.onForestMuted}>calories a day</Text></FadeIn>
      <FadeIn delayIndex={2} style={s.numbers}>
        {rows.map(([l, v]) => <NumberTile key={l} label={l} value={fmt(v)} unit="g" testID={`macro-${l.toLowerCase()}`} />)}
      </FadeIn>
      <FadeIn delayIndex={3} style={{ marginTop: 8 }}>
        <RomanLine onForest text={macroRomanLine(answers.G1, ctx.firstName, m.floor_applied, held, anyScreeningYes(answers))} />
      </FadeIn>
      <Disclosure label="Why these numbers" testID="macro-why">
        <Text style={s.small}>Calories are your overall energy budget for the day, set from your height, weight, age, activity and goal.</Text>
        <Text style={s.small}>{`Protein helps you keep and build muscle, and keeps you fuller for longer. ${proteinExample(answers.N1, Math.round(m.protein_g))}`}</Text>
        {simple ? (
          <Text style={s.small} testID="macro-simple-note">
            {'Calories and protein are shown here. Carbs and fat targets are also set.'}
          </Text>
        ) : (
          <>
            <Text style={s.small}>{`Carbs are your body's main fuel for workouts and daily activity. Your target is ${fmt(m.carbs_g)} g.`}</Text>
            <Text style={s.small}>{`Fat supports your hormones and helps you absorb some vitamins. Your target is ${fmt(m.fat_g)} g.`}</Text>
          </>
        )}
        <Text style={s.small}>{'How to use these numbers: log what you eat, and aim to land close to each target by the end of the day. A little over or under is normal.'}</Text>
        <Text style={s.small}>{"If you're hungry, add vegetables, protein or water before more carbs or fat. If you're tired, check your carbs first, then your sleep and water."}</Text>
        <Text style={[s.small, s.grey]}>{`Method: ${METHOD_NAME[m.method] ?? m.method}.`}</Text>
        {questionsLine ? <Text style={s.small}>{questionsLine}</Text> : null}
      </Disclosure>
    </Frame>
  );
}

// ─── Plan reveal ─────────────────────────────────────────────────────────────

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function PlanRevealScreen({
  result,
  minutes = [],
  answers,
  ctx,
  now,
  onBack,
  onFinish,
}: {
  result: CompleteOnboardingResponse;
  /** The length of each session of the plan, as Train shows it; none while it is not known. */
  minutes?: readonly (number | null)[];
  answers: Answers;
  ctx: CopyContext;
  now: Date;
  onBack: () => void;
  onFinish: () => void;
}) {
  const { s, palette } = useConsultationStyles();
  const p = result.program;
  const coach = nameOrNull(result.coach?.display_name) ?? ctx.coachName ?? null;
  const c2 = { ...ctx, coachName: coach };
  const screened = anyScreeningYes(answers);
  const days = planWeekdays(p.key, p.days_per_week, firstSessionWeekday(answers.C1));
  // WALK-MENDS-M: no first session is named while the line above asks for the physician's OK.
  const first = screened ? null : firstSessionLine(answers.C1, now);
  const firstDay = screened ? null : firstSessionWeekday(answers.C1);
  const length = sessionMinutesLine(minutes);
  // Each reason once: Roman says the first, "Why this plan" has the others. None speaks of a coach to a client who has none.
  const [why, ...more] = p.why.filter((one) => one && !(ctx.coachless && /\byour coach\b/i.test(one)));
  const nameSize = useFittedTitle(p.name, 44);
  return (
    <Frame look="forest" onBack={onBack} testID="consult-screen-PLAN" footer={<PrimaryButton wrap label="Show me around" tone="cream" onPress={onFinish} testID="consult-finish" />}>
      <FadeIn><Text style={[s.eyebrow, s.eyebrowB, s.numberCaps]}>{weeksEyebrow(p.weeks)}</Text></FadeIn>
      <FadeIn delayIndex={1}>
        <Headline level="display" style={[s.onTile, { marginTop: 10 }, nameSize]} testID="plan-name">{p.name}</Headline>
        {screened ? (
          <Text style={[s.small, s.onTileMuted, { marginTop: 8 }]} testID="plan-physician-line">
            {fillCopy(REVEAL_COPY.physicianStart, c2)}
          </Text>
        ) : null}
      </FadeIn>
      {why ? (
        <FadeIn delayIndex={2}>
          <RomanLine onForest text={why} />
        </FadeIn>
      ) : null}
      <FadeIn delayIndex={3} style={{ marginTop: 24 }}>
        <Text style={[s.eyebrow, s.eyebrowB, s.numberCaps, { marginBottom: 12 }]}>Suggested training days</Text>
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between' }}
          accessible
          accessibilityLabel={`Suggested training days: ${days.map((d) => DAY_NAMES[d]).join(', ')}${firstDay !== null ? `. First session: ${DAY_NAMES[firstDay]}` : ''}`}
          testID="plan-week-strip"
        >
          {DAY_LETTERS.map((l, i) => {
            // B_plan: a ring and a dumbbell on each training day, the first one filled; a faint ring on the others.
            const isFirst = i === firstDay;
            const train = days.includes(i);
            return (
              <View key={i} style={{ alignItems: 'center', gap: 6 }}>
                <Text style={[s.small, s.onTileMuted]} maxFontSizeMultiplier={1.4}>{l}</Text>
                <View testID={isFirst ? 'plan-first-day-ring' : 'plan-day'} style={[s.day, train && s.dayTrain, isFirst && s.dayFirst]}>
                  {train ? <Ionicons name="barbell-outline" size={15} color={isFirst ? palette.accent : palette.onAccent} accessible={false} /> : null}
                </View>
              </View>
            );
          })}
        </View>
        {first ? <Text style={[s.h2, s.forestTitle, { marginTop: 20 }]}>{first}</Text> : null}
        <Text style={[s.small, s.onTileMuted, { marginTop: 4 }]} testID="plan-week-line">
          {`${p.days_per_week} ${p.days_per_week === 1 ? 'day' : 'days'} a week.${length ? ` ${length}` : ''}`}
        </Text>
        {/* B_plan: the day's two numbers, the ones the page before showed. */}
        <View style={s.numbers}>
          <NumberTile big label="Calories" value={fmt(result.macros.calories)} />
          <NumberTile big label="Protein" value={fmt(result.macros.protein_g)} unit="g" />
        </View>
      </FadeIn>
      <Disclosure label="Why this plan" testID="plan-why">
        <View>{more.map((w) => <Text key={w} style={s.listItem}>{w}</Text>)}</View>
        <Text style={s.small}>{fillCopy(REVEAL_COPY.planAdjust, c2)}</Text>
      </Disclosure>
    </Frame>
  );
}
