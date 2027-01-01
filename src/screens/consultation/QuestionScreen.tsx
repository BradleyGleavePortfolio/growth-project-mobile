/**
 * QuestionScreen renders one consultation screen from its data definition.
 * The template id picks the body; copy, options and validation all come
 * from `lib/consultation/definitions.ts`.
 */
import React, { useMemo, useState } from 'react';
import { Alert, Linking, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PRIVACY_POLICY_URL } from '../../config/env';
import { featureFlags } from '../../config/featureFlags';
import type { AiConsentUpgradeCopy } from '../../api/aiConsentApi';
import { QUESTIONS, SCREENS } from '../../lib/consultation/definitions';
import { crisisWords } from '../../lib/crisisDial';
import { layout, schemeCard } from '../../theme/tokens';
import CoachSharingNotice from '../../components/coachSharing/CoachSharingNotice';
import type {
  AnswerValue,
  Answers,
  ChapterProgress,
  ConsentAnswer,
  MeasureAnswer,
  ScreenDef,
} from '../../lib/consultation/types';
import {
  ageOn,
  answerKeyOf,
  CopyContext,
  detailShown,
  fillCopy,
  hasValue,
  isConsentAnswerCurrent,
  isVisible,
  optionsFor,
  questionsOf,
  toggleSelection,
  validateScreen,
} from '../../lib/consultation/engine';
import {
  offersBoxConsentScreenCopy,
  oneBoxConsentScreenCopy,
  P8_COPY,
  RENEWAL_OFFERS_CHECKBOX_LABEL,
} from '../../lib/consultation/copy';
import { CONSULT_CONSENT_OFFERS_BOX_COPY_VERSIONS } from '../../lib/consultation/consentVersion';
import {
  Checkbox,
  Chip,
  FadeIn,
  FootLines,
  ForestCard,
  Frame,
  LabeledInput,
  OptionRow,
  Pill,
  PrimaryButton,
  QuestionHeader,
  RomanCard,
  RomanLine,
  TextLink,
  UnitTabs,
  useWheelsAtRest,
  Wheel,
  WheelRuns,
  Wheels,
  s,
  useFittedTitle,
} from './components';
import { InSight, Settling } from './inSight';
import { HapticService } from '../../ui/haptics/haptics.service';
import { Headline } from '../../ui';

export interface QuestionScreenProps {
  screen: ScreenDef;
  answers: Answers;
  progress: ChapterProgress | null;
  ctx: CopyContext;
  now: Date;
  /** Set an answer. `advance` asks the flow to move on (auto-advance). */
  onAnswer: (key: string, value: AnswerValue | undefined, opts?: { advance?: boolean }) => void;
  /** Set several answers of this page at once (the seven of P); `undefined` takes one away. */
  onAnswers?: (patch: Answers) => void;
  /** Continue / Skip: move to the next screen. */
  /**
   * `aiChoice` was box 2 of P0 (optional Roman and AI). Since STORE-E4 P0 has
   * one box and sends null; every other screen omits it.
   */
  onNext: (patch?: Answers, aiChoice?: boolean | null) => void;
  onBack: (() => void) | null;
  onFinishLater: (() => void) | null;
  /** AGEGATE16 age step (FIXAGE R4): its ways out, under B2, on its stop screen and at the foot of the first page. */
  escape?: (stopped: boolean) => React.ReactNode;
  /** Prototype 42: Roman's welcome-back line replaces the chapter line on the first screen after a resume. */
  romanOverride?: string | null;
  /** P0 only: recording in progress, or why the last attempt failed. */
  /**
   * `aiAllowed`: what box 2 shows (the client's latest choice while the
   * ledger is catching up, else the confirmed ledger state). `aiReady`:
   * false while the saved choice is still being read and nothing is known
   * on this device yet (Opus C-310-7), so an untouched box is never mistaken
   * for a choice. `aiUnconfirmed`: the client said no to box 2 and the
   * ledger has not confirmed the withdrawal yet (Sol B-310-5), so P0 says
   * it is not confirmed rather than that it is off. `aiUnknown`: the saved
   * choice could not be read in time (C-310-9): P0 says so and where to
   * check it; box 2 stays optional and untouched sends nothing.
   * `aiMemory` (R11-C2B): the server's client-ai-v5 copy box 2 shows instead
   * of the pinned v4 paragraph (same label, same tick, still unticked by
   * default); the P0 record then names consult-consent-v6 (or v6-coach-free).
   */
  consent?: {
    error: 'version_mismatch' | null;
    aiAllowed?: boolean;
    aiReady?: boolean;
    aiUnconfirmed?: boolean;
    aiUnknown?: boolean;
    aiMemory?: AiConsentUpgradeCopy | null;
    /** CRISIS-APP-COPY: the server answered with client-ai-v8 / v9, so P0 shows v8 and records v9 / v10. */
    aiCrisis?: boolean;
    /** CONSENT-M: the server answered with the Health-notes copies (b#1117), so P0 shows and records them. */
    aiHealth?: boolean;
    /** B-SHARE-GUEST-127: the coach-sharing sentence printed above P0 Continue (null: none). */
    coachSharing?: { version: string; coachName: string | null } | null;
    /** RENEWAL-BOX-M: this server refused the screen with the offers box, so P0 shows the one-box screen. */
    oneBoxOnly?: boolean;
  };
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
function range(a: number, b: number): number[] {
  const r: number[] = [];
  for (let x = a; x <= b; x += 1) r.push(x);
  return r;
}
const ftIn = (v: number) => `${Math.floor(v / 12)} ft ${v % 12} in`;

/**
 * The owner's picked first-day look (MOCK-ONBQ option A, then C7 Style B, #ALM-E182) on every question but the
 * agreement (P0), which keeps its own cards and takes the frame only. Behind featureFlags.consultTilesV2 (on in the
 * store build); answers, order, skips and saves are unchanged either way.
 */
export const TILE_SCREENS: ReadonlySet<string> = new Set([...SCREENS, ...QUESTIONS].map((x) => x.id).filter((id) => id !== 'P0'));
export const tilesOn = (id: string): boolean => featureFlags.consultTilesV2 && TILE_SCREENS.has(id);
const frameLook = (): 'tiles' | 'plain' => (featureFlags.consultTilesV2 ? 'tiles' : 'plain');

export default function QuestionScreen(props: QuestionScreenProps) {
  const { screen, answers, progress, ctx, now, onNext, onBack, onFinishLater } = props;
  const f = (t?: string) => (t ? fillCopy(t, ctx) : undefined);
  const key = answerKeyOf(screen);
  const value = answers[key];
  const validation = validateScreen(screen, answers, now);
  const tiles = tilesOn(screen.id);
  const greeting = useFittedTitle(f(screen.question) ?? '', 40);

  const header = (
    <QuestionHeader
      eyebrow={screen.eyebrow}
      timeLeft={screen.timeLeft}
      sub={f(screen.sub)}
      roman={f(props.romanOverride ?? screen.roman)}
      question={f(screen.question) ?? ''}
      long={screen.longQuestion}
      why={f(screen.why)}
      centered={screen.template === 'consent'}
      tiles={tiles}
    />
  );

  const frame = (body: React.ReactNode, footer: React.ReactNode) => (
    <Frame
      progress={progress}
      onBack={onBack}
      onFinishLater={onFinishLater}
      pauseLabel={screen.pause}
      footer={footer}
      look={frameLook()}
      testID={`consult-screen-${screen.id}`}
    >
      {header}
      <View style={[s.answers, tiles && s.answersB]}>{body}</View>
    </Frame>
  );

  const skipLink = screen.skippable ? (
    <TextLink label={screen.skipLabel ?? 'Skip'} tone={tiles ? 'accent' : undefined} onPress={() => onNext()} testID="consult-skip" />
  ) : null;

  const continueBtn = (enabled: boolean, onPress: () => void = () => onNext()) => (
    <PrimaryButton wrap label={screen.cta ?? 'Continue'} onPress={onPress} disabled={!enabled} testID="consult-continue" />
  );

  switch (screen.template) {
    case 'rows':
    case 'yesno':
    case 'chips': {
      const multi = screen.template === 'chips' && !screen.single;
      const showCta = screen.template === 'yesno' ? detailShown(screen, answers)
        : screen.template === 'chips' && !!screen.cta && (multi || !screen.autoAdvance);
      const ready = validation.valid && (screen.template === 'yesno' || (multi ? Array.isArray(value) && value.length > 0 : value != null));
      return frame(
        <QuestionAnswers {...props} />,
        showCta || skipLink ? (
          <>
            {skipLink}
            {showCta ? continueBtn(ready) : null}
          </>
        ) : null,
      );
    }

    case 'group':
      return <GroupBody {...props} header={header} />;
    case 'screening':
      return <ScreeningBody {...props} header={header} />;
    case 'dob':
      return <DobBody {...props} header={header} />;
    case 'measure':
      return <MeasureBody {...props} header={header} />;
    case 'goalWeight':
      return <GoalWeightBody {...props} header={header} />;

    case 'consent':
      return <ConsentBody {...props} header={header} />;

    case 'message': {
      const list = (title: string, lines: readonly string[]) => (
        <View style={tiles ? [s.discloseCard, s.creamCard] : undefined}>
          <Text style={[s.eyebrow, tiles ? s.eyebrowB : { marginTop: 20 }, { marginBottom: 4 }]}>{title}</Text>
          {lines.map((t) => fillCopy(t, ctx)).filter(Boolean).map((t, i, all) => (
            <Text key={t} style={[s.listItem, tiles && i === all.length - 1 && { borderBottomWidth: 0, paddingBottom: 0 }]}>{t}</Text>
          ))}
        </View>
      );
      const physician = <Text style={[s.small, !tiles && { marginTop: 20 }]} testID="p8-physician-line">{P8_COPY.physician}</Text>;
      return frame(
        <View>
          <Text style={s.small}>{P8_COPY.intro}</Text>
          {list(P8_COPY.guidanceTitle, P8_COPY.guidance)}
          {list(P8_COPY.nextTitle, P8_COPY.next)}
          {tiles ? <View style={[s.discloseCard, s.creamCard, schemeCard]}>{physician}</View> : physician}
          <Text style={[s.mutedSmall, tiles && s.grey, { marginTop: tiles ? 16 : 12 }]} {...crisisWords(P8_COPY.emergency)} />
          <Text style={[s.mutedSmall, tiles && s.grey, { marginTop: 12 }]}>{P8_COPY.disclaimer}</Text>
        </View>,
        continueBtn(true),
      );
    }

    case 'intro':
    default:
      return (
        <Frame onBack={null} onFinishLater={null} footer={continueBtn(true)} look={frameLook()} testID={`consult-screen-${screen.id}`}>
          <View style={{ paddingTop: tiles ? 0 : 48 }}>
            <FadeIn><Text style={[s.eyebrow, tiles && s.eyebrowB]}>{screen.eyebrow}</Text></FadeIn>
            <FadeIn delayIndex={1}>
              <Headline level="display" style={[{ marginTop: 16 }, tiles && [s.questionB, greeting]]}>{f(screen.question)}</Headline>
            </FadeIn>
            {screen.roman ? (
              <FadeIn delayIndex={2} style={{ marginTop: tiles ? 20 : 12 }}>
                {tiles ? <RomanCard text={f(screen.roman) ?? ''} /> : <RomanLine text={f(screen.roman) ?? ''} size={40} />}
              </FadeIn>
            ) : null}
            <FadeIn delayIndex={3}>
              {tiles ? <View style={{ height: 20 }} /> : <View style={s.hair} />}
              <Text style={[s.body, tiles && s.grey]}>{f(screen.sub)}</Text>
              {tiles ? <Pill icon="time-outline" text={screen.timeLeft ?? ''} /> : <Text style={[s.mutedSmall, { marginTop: 20 }]}>{screen.timeLeft}</Text>}
            </FadeIn>
            {props.escape?.(false)}
          </View>
        </Frame>
      );
  }
}

type BodyProps = QuestionScreenProps & { header: React.ReactNode };

function BodyFrame({ props, header, children, footer, told = null }: { props: QuestionScreenProps; header: React.ReactNode; children: React.ReactNode; footer: React.ReactNode; told?: React.ContextType<typeof WheelRuns> }) {
  return (
    <Frame
      progress={props.progress}
      onBack={props.onBack}
      onFinishLater={props.onFinishLater}
      pauseLabel={props.screen.pause}
      footer={footer}
      title={props.screen.template === 'consent' ? fillCopy(props.screen.question, props.ctx) : undefined}
      look={frameLook()}
      testID={`consult-screen-${props.screen.id}`}
    >
      {header}
      <View style={[s.answers, tilesOn(props.screen.id) && s.answersB]}><WheelRuns.Provider value={told}>{children}</WheelRuns.Provider></View>
    </Frame>
  );
}

type AnswersProps = Pick<QuestionScreenProps, 'screen' | 'answers' | 'ctx' | 'now' | 'onAnswer'> & { together?: boolean };

/**
 * What one question asks for: its tiles or pills, what a choice opens, and why Continue waits. `together`: it stands on a
 * page with others, so an answer never moves on, and short answers are pills, which take a third of the height.
 */
export function QuestionAnswers({ screen, answers, ctx, now, onAnswer, together = false }: AnswersProps) {
  const key = answerKeyOf(screen);
  const value = answers[key];
  const validation = validateScreen(screen, answers, now);
  const options = optionsFor(screen, now);
  const tiles = tilesOn(screen.id);
  const pills = together && !screen.big && options.every((o) => !o.sub && o.label.length <= 24);
  const advances = !together && !!screen.autoAdvance;

  const detail = screen.detail && detailShown(screen, answers) ? (
    <FadeIn style={{ marginTop: tiles && screen.template === 'yesno' ? 4 : 16, gap: tiles ? 16 : 0 }}>
      {screen.detail.chipsKey && screen.detail.chipsOptions ? (
        <View>
          <Text style={[tiles ? s.eyebrow : s.h3, tiles && s.eyebrowB, { marginBottom: 12 }]}>{screen.detail.chipsLabel}</Text>
          <View style={s.chips}>
            {screen.detail.chipsOptions.map((o) => {
              const cur = Array.isArray(answers[screen.detail!.chipsKey!]) ? (answers[screen.detail!.chipsKey!] as string[]) : [];
              return (
                <Chip
                  key={o.value}
                  option={o}
                  selected={cur.includes(o.value)}
                  tiles={tiles}
                  onPress={() => onAnswer(screen.detail!.chipsKey!, toggleSelection(cur, o.value))}
                  testID={`consult-detail-chip-${o.value}`}
                />
              );
            })}
          </View>
        </View>
      ) : null}
      {screen.detail.textKey ? (
        <LabeledInput
          label={fillCopy(screen.detail.textLabel ?? '', ctx)}
          value={typeof answers[screen.detail.textKey] === 'string' ? (answers[screen.detail.textKey] as string) : ''}
          onChange={(t) => onAnswer(screen.detail!.textKey!, t)}
          maxLength={screen.detail.textMaxLength}
          multiline={screen.detail.textMultiline}
          tiles={tiles}
          testID={`consult-detail-text-${screen.id}`}
        />
      ) : null}
      <Settling />
    </FadeIn>
  ) : null;

  const message = validation.message && !validation.valid && screen.template !== 'consent' ? (
    <InSight>
      <Text style={s.errorNote} accessibilityLiveRegion="polite" testID="consult-validation">
        {validation.message}
      </Text>
    </InSight>
  ) : null;

  if (screen.template !== 'chips' && !pills) {
    const yesno = screen.template === 'yesno';
    const rows = options.map((o) => (
      <OptionRow
        key={o.value}
        option={o}
        selected={value === o.value}
        tall={yesno}
        tiles={tiles}
        half={tiles && yesno}
        onPress={() => onAnswer(key, o.value, { advance: advances && !o.noAutoAdvance })}
        testID={`consult-option-${o.value}`}
      />
    ));
    return (
      <InSight on={!!detail} accessibilityRole="radiogroup" style={{ gap: tiles ? 12 : 8 }}>
        {tiles && yesno ? <View style={{ flexDirection: 'row', gap: 10 }}>{rows}</View> : rows}
        {detail}
        {message}
      </InSight>
    );
  }

  const multi = screen.template === 'chips' && !screen.single;
  const cur = Array.isArray(value) ? (value as string[]) : [];
  const max = screen.validation?.maxSelections;
  const capped = multi && !!max && cur.length >= max;
  // C7 Style B: one answer of a few is a full-width tile (B_food); more than one stays pills (N2, as built).
  const asRows = tiles && !multi && !screen.big && !pills;
  return (
    <View>
      <View style={asRows ? { gap: 12 } : screen.big ? s.chipsBig : s.chips} accessibilityRole={multi ? undefined : 'radiogroup'} testID={screen.big ? 'consult-chips-big' : undefined}>
        {options.map((o) => asRows ? (
          <OptionRow
            key={o.value}
            option={o}
            selected={value === o.value}
            tiles
            onPress={() => onAnswer(key, o.value, { advance: advances })}
            testID={`consult-chip-${o.value}`}
          />
        ) : (
          <Chip
            key={o.value}
            option={o}
            single={!multi}
            big={screen.big}
            selected={multi ? cur.includes(o.value) : value === o.value}
            capped={capped}
            tiles={tiles}
            onPress={() =>
              multi
                ? onAnswer(key, toggleSelection(cur, o.value, { exclusive: screen.exclusive, max }))
                : onAnswer(key, o.value, { advance: advances })
            }
            testID={`consult-chip-${o.value}`}
          />
        ))}
      </View>
      {capped ? <InSight><Text style={[s.capNote, tiles && s.grey]} accessibilityLiveRegion="polite">Up to three.</Text></InSight> : null}
      {detail ? <InSight>{detail}</InSight> : null}
      {message}
    </View>
  );
}

const GROUP_HINT = 'An answer is still missing.';

/**
 * START-SHORT, 2: short questions that belong together, one under the other. The header is the first one's. Each next one
 * comes into sight with the answer to the one before it, so none is passed by unseen; Continue waits for the needed ones.
 */
function GroupBody(props: BodyProps) {
  const { screen, answers, ctx, now, onNext, header } = props;
  const tiles = tilesOn(screen.id);
  const parts = questionsOf(screen).filter((p) => isVisible(p, answers));
  const goes = validateScreen(screen, answers, now).valid;
  return (
    <BodyFrame
      props={props}
      header={header}
      footer={
        <>
          <PrimaryButton wrap label={screen.cta ?? 'Continue'} disabled={!goes} accessibilityHint={goes ? undefined : GROUP_HINT} onPress={() => onNext()} testID="consult-continue" />
          <FootHint text={GROUP_HINT} waits={!goes} tiles={tiles} testID="consult-group-hint" />
        </>
      }
    >
      {parts.map((p, i) => (
        <InSight key={p.id} on={i > 0 && hasValue(answers[answerKeyOf(parts[i - 1])])} style={i ? { marginTop: 32, gap: 16 } : undefined} testID={`consult-part-${p.id}`}>
          {i ? <QuestionHeader question={fillCopy(p.question, ctx)} why={`${p.skippable ? 'Optional. ' : ''}${fillCopy(p.why ?? '', ctx)}`} long tiles={tiles} /> : null}
          <QuestionAnswers screen={p} answers={answers} ctx={ctx} now={now} onAnswer={props.onAnswer} together />
        </InSight>
      ))}
    </BodyFrame>
  );
}

function parseIso(v: unknown): { y: number; m: number; d: number } | null {
  if (typeof v !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null;
}

function DobBody(props: BodyProps) {
  const { screen, answers, now, onAnswer, onNext, header } = props;
  const tiles = tilesOn(screen.id);
  const parsed = parseIso(answers.B2);
  // FIXAGE2 R6: "only a date the client actually chose is ever saved as
  // their date of birth." No wheel starts chosen (a saved answer excepted);
  // there is no date, and Continue stays off, until all three are picked.
  const [y, setY] = useState<number | null>(parsed?.y ?? null);
  const [m, setM] = useState<number | null>(parsed?.m ?? null);
  const [d, setD] = useState<number | null>(parsed?.d ?? null);
  const isoOf = (ny: number | null, nm: number | null, nd: number | null) =>
    ny && nm && nd ? `${ny}-${String(nm).padStart(2, '0')}-${String(nd).padStart(2, '0')}` : undefined;
  const iso = isoOf(y, m, d);
  const draft = { ...answers, B2: iso };
  const v = validateScreen(screen, draft, now);
  // Prototype 45: an age under 16 leads to a calm, final stop screen (no
  // form, nothing saved) whose only action returns to the wheels.
  const minAge = screen.validation?.ageRange?.min ?? 16;
  const age = iso ? ageOn(iso, now) : NaN;
  const under = !Number.isNaN(age) && age < minAge;
  const [stopped, setStopped] = useState(false);
  const goes = !!iso && (v.valid || under);
  const { told, next } = useWheelsAtRest(() => {
    if (!goes) return;
    if (under) setStopped(true);
    else onNext({ B2: iso });
  });
  // Large letters: the month, the longest of the three, gets more of the card.
  const large = useWindowDimensions().fontScale > 1;
  if (stopped) {
    const Card = tiles ? ForestCard : View;
    return (
      <Frame
        // FIXAGE2 R9: no top-bar Back; "Change my date of birth" is the same
        // action, so the stop screen shows five actions (training 6.2).
        onBack={null}
        onFinishLater={null}
        footer={<PrimaryButton wrap label="Change my date of birth" onPress={() => setStopped(false)} testID="consult-under-age-change" />}
        look={frameLook()}
        testID="consult-screen-UNDER_AGE"
      >
        <View style={{ paddingTop: tiles ? 0 : 96 }}>
          <Text style={[s.eyebrow, tiles && s.eyebrowB]}>{screen.eyebrow}</Text>
          {/* B_under16: the same words on a forest card. */}
          <Card style={{ marginTop: 16 }}>
            <Headline style={tiles && s.forestTitle}>{`TGP Fitness is for ages ${minAge} and up.`}</Headline>
            <Text style={[s.mutedSmall, tiles && s.onForestMuted, { marginTop: 12 }]}>If the date was entered by mistake, go back and change it.</Text>
          </Card>
          {props.escape?.(true)}
        </View>
      </Frame>
    );
  }
  const commit = (ny: number | null, nm: number | null, nd: number | null) => {
    const next = isoOf(ny, nm, nd);
    if (next) onAnswer('B2', next);
  };
  return (
    <BodyFrame
      told={told}
      props={props}
      header={header}
      footer={
        <PrimaryButton
          label="Continue"
          disabled={!goes}
          onPress={next}
          testID="consult-continue"
        />
      }
    >
      {/* Quiet Tiles: the three wheels sit in one cream card. */}
      <Wheels style={tiles && s.wheelCard} testID={tiles ? 'consult-card-dob' : undefined}>
        <View style={[s.wheelCol, { flex: large ? 2 : 1.6 }]}>
          <Wheel label="Birth month" values={MONTHS} value={m ? MONTHS[m - 1] : null} anchor={MONTHS[now.getMonth()]} onChange={(x) => { const nm = MONTHS.indexOf(x) + 1; setM(nm); commit(y, nm, d); }} testID="wheel-dob-month" />
        </View>
        <View style={[s.wheelCol, { flex: large ? 0.65 : 0.8 }]}>
          <Wheel label="Birth day" values={range(1, 31)} value={d} anchor={Math.min(28, now.getDate())} onChange={(x) => { setD(x); commit(y, m, x); }} testID="wheel-dob-day" />
        </View>
        <View style={s.wheelCol}>
          <Wheel label="Birth year" values={range(now.getFullYear() - 100, now.getFullYear() - 10)} value={y} anchor={now.getFullYear() - 30} onChange={(x) => { setY(x); commit(x, m, d); }} testID="wheel-dob-year" />
        </View>
      </Wheels>
      {iso && v.message && !under ? <InSight><Text style={s.errorNote} accessibilityLiveRegion="polite" testID="consult-validation">{v.message}</Text></InSight> : null}
      {props.escape?.(false)}
    </BodyFrame>
  );
}

/**
 * Why Continue waits, in one line under it. Once shown, the line keeps its room when it goes: Continue does not move
 * under a finger on its way to it.
 */
function FootHint({ text, waits, tiles, testID }: { text: string; waits: boolean; tiles: boolean; testID: string }) {
  return (
    <Text style={[s.mutedSmall, tiles && s.grey, { lineHeight: 18, textAlign: 'center', marginTop: -4, marginBottom: -layout.footerBottomGap, opacity: waits ? 1 : 0 }]} maxFontSizeMultiplier={1.3} accessibilityElementsHidden={!waits}
      importantForAccessibility={waits ? 'auto' : 'no-hide-descendants'} testID={testID}>{text}</Text>
  );
}

const SCREENING_ANSWERS = [
  { value: 'none', label: 'None of these apply to me' },
  { value: 'some', label: 'One or more apply' },
] as const;
const SCREENING_HINT = { none: '', some: 'Tick each one that applies.', open: 'Choose an answer under the list.' } as const;

/**
 * START-SHORT: the seven screening questions on one page, with one answer for all of them. "One or more apply" turns the
 * same list into boxes. Each question stays its own yes or no: until Continue only what was ticked is a yes and nothing
 * is a no, so a page that was left half way asks again. The two answers stand under the list and never move on by
 * themselves: "None" takes a tap of its own and then Continue.
 */
function ScreeningBody(props: BodyProps) {
  const { screen, answers, ctx, onAnswer, onAnswers, onNext, header } = props;
  const tiles = tilesOn(screen.id);
  const parts = screen.parts ?? [];
  const all = (value: (key: string) => AnswerValue | undefined): Answers => Object.fromEntries(parts.map((p) => [p.id, value(p.id)]));
  const ticked = parts.some((p) => answers[p.id] === 'yes');
  const [picks, setPicks] = useState(ticked);
  const answer = picks ? 'some' : parts.every((p) => answers[p.id] === 'no') ? 'none' : 'open';
  const goes = picks ? ticked : answer === 'none';
  const choose = (next: 'none' | 'some') => {
    if (next === answer) return;
    setPicks(next === 'some');
    // `null` takes an earlier "no" back at the server too, so a page that was left here never opens again as "None".
    onAnswers?.(all(() => (next === 'none' ? 'no' : null)));
  };
  const hint = SCREENING_HINT[answer];
  return (
    <BodyFrame
      props={props}
      header={header}
      footer={
        <>
          <PrimaryButton wrap label={screen.cta ?? 'Continue'} disabled={!goes} accessibilityHint={goes ? undefined : hint} testID="consult-continue"
            onPress={() => onNext(all((key) => (answers[key] === 'yes' ? 'yes' : 'no')))} />
          <FootHint text={hint || SCREENING_HINT.open} waits={!goes} tiles={tiles} testID="consult-screening-hint" />
        </>
      }
    >
      <InSight on={picks} style={s.screenCard} testID="consult-screening-list">
        {parts.map((p, i) => {
          const on = answers[p.id] === 'yes';
          const line = (mark: React.ReactNode) => <>{mark}<Text style={[s.body, s.screenText]}>{p.question}</Text></>;
          return (
            <View key={p.id} style={i ? s.screenRowNext : undefined}>
              {picks ? (
                <Pressable
                  onPress={() => { void HapticService.selection(); onAnswer(p.id, on ? undefined : 'yes'); }}
                  accessibilityRole="checkbox"
                  accessibilityLabel={p.question}
                  accessibilityState={{ checked: on }}
                  testID={`consult-tick-${p.id}`}
                  style={({ pressed }) => [s.screenRow, pressed && s.pressed]}
                >
                  {line(<View style={[s.box, s.screenBox, on && s.boxOn]}>{on ? <Ionicons name="checkmark" size={16} color={s.onTile.color} /> : null}</View>)}
                </Pressable>
              ) : (
                <View style={s.screenRow} accessible>{line(<Text style={s.screenNumber}>{i + 1}</Text>)}</View>
              )}
              {picks && on && p.detail?.textKey ? (
                <InSight style={s.screenNote}>
                  <LabeledInput
                    label={fillCopy(p.detail.textLabel ?? '', ctx)}
                    value={typeof answers[p.detail.textKey] === 'string' ? (answers[p.detail.textKey] as string) : ''}
                    onChange={(t) => onAnswer(p.detail!.textKey!, t)}
                    maxLength={p.detail.textMaxLength}
                    multiline
                    tiles={tiles}
                    testID={`consult-detail-text-${p.id}`}
                  />
                </InSight>
              ) : null}
            </View>
          );
        })}
      </InSight>
      <View accessibilityRole="radiogroup" style={{ gap: 12, marginTop: 8 }}>
        {SCREENING_ANSWERS.map((o) => (
          <OptionRow key={o.value} option={o} selected={answer === o.value} tiles={tiles} onPress={() => choose(o.value)} testID={`consult-screening-${o.value}`} />
        ))}
      </View>
    </BodyFrame>
  );
}

/** Shown under Continue while it waits for a height and a weight: one line from 360 wide on, so that at the largest letters the rows in the bands still stand over the foot (wheelPages.test.tsx). */
const MEASURE_HINT = 'Choose your height and weight.';

function MeasureBody(props: BodyProps) {
  const { answers, onAnswer, onNext, header } = props;
  const tiles = tilesOn(props.screen.id);
  const existing = answers.B3 as MeasureAnswer | undefined;
  // Feet, inches and pounds on every phone, whatever its region; a saved answer keeps its unit.
  const [unit, setUnit] = useState<'imperial' | 'metric'>(() => existing?.unit ?? 'imperial');
  // As on the birthday page, only what the client chose is saved: no wheel starts chosen, and Continue waits for both.
  const [heightCm, setHeightCm] = useState<number | null>(existing?.height_cm ?? null);
  const [weightLbs, setWeightLbs] = useState<number | null>(existing?.weight_lbs ?? null);
  const chosen = (height_cm: number | null, weight_lbs: number | null, u: MeasureAnswer['unit']): MeasureAnswer | null =>
    (height_cm && weight_lbs ? { height_cm, weight_lbs, unit: u } : null);
  const value = chosen(heightCm, weightLbs, unit);
  const { told, next } = useWheelsAtRest(() => { if (value) onNext({ B3: value }); });
  const commit = (patch: Partial<MeasureAnswer>) => {
    const next = chosen(patch.height_cm ?? heightCm, patch.weight_lbs ?? weightLbs, patch.unit ?? unit);
    if (next) onAnswer('B3', next);
  };
  const [asks] = useState(!value);
  const low = useWindowDimensions().height < 800;
  const within = (low: number, x: number | null, high: number) => (x === null ? null : Math.min(high, Math.max(low, Math.round(x))));
  return (
    <BodyFrame
      told={told}
      props={props}
      header={header}
      footer={
        <>
          <PrimaryButton label="Continue" disabled={!value} accessibilityHint={value ? undefined : MEASURE_HINT} onPress={next} testID="consult-continue" />
          {asks ? <FootHint text={MEASURE_HINT} waits={!value} tiles={tiles} testID="consult-measure-hint" /> : null}
        </>
      }
    >
      <UnitTabs unit={unit} tiles={tiles} onChange={(u) => { setUnit(u); commit({ unit: u }); }} />
      <Wheels low={low}>
        <View style={[s.wheelCol, tiles && s.wheelCard]} testID={tiles ? 'consult-card-height' : undefined}>
          <Text style={[s.eyebrow, tiles && s.wheelCardLabel]}>Height</Text>
          {unit === 'imperial' ? (
            <Wheel label="Height" values={range(48, 90)} anchor={66} value={within(48, heightCm && heightCm / 2.54, 90)} format={ftIn}
              onChange={(x) => { const cm = Math.round(x * 2.54 * 10) / 10; setHeightCm(cm); commit({ height_cm: cm }); }} testID="wheel-height" />
          ) : (
            <Wheel label="Height" values={range(122, 229)} anchor={168} value={within(122, heightCm, 229)} format={(x) => `${x} cm`}
              onChange={(x) => { setHeightCm(x); commit({ height_cm: x }); }} testID="wheel-height" />
          )}
        </View>
        <View style={[s.wheelCol, tiles && s.wheelCard]} testID={tiles ? 'consult-card-weight' : undefined}>
          <Text style={[s.eyebrow, tiles && s.wheelCardLabel]}>Weight</Text>
          {unit === 'imperial' ? (
            <Wheel label="Weight" values={range(70, 600)} anchor={172} value={within(70, weightLbs, 600)} format={(x) => `${x} lb`}
              onChange={(x) => { setWeightLbs(x); commit({ weight_lbs: x }); }} testID="wheel-weight" />
          ) : (
            <Wheel label="Weight" values={range(32, 272)} anchor={78} value={within(32, weightLbs && weightLbs * 0.453592, 272)} format={(x) => `${x} kg`}
              onChange={(x) => { const lb = Math.round(x / 0.453592); setWeightLbs(lb); commit({ weight_lbs: lb }); }} testID="wheel-weight" />
          )}
        </View>
      </Wheels>
    </BodyFrame>
  );
}

export function goalWeightNote(goalLbs: number, currentLbs: number, goal: unknown): string {
  if (goal !== 'muscle_gain' && goal !== 'performance' && goalLbs > currentLbs) {
    return "That's above your current weight. Is that right?";
  }
  if (currentLbs > 0 && Math.abs(goalLbs - currentLbs) / currentLbs > 0.3) {
    return "That's a long road. {Coach} will set milestones with you.";
  }
  return '';
}

function GoalWeightBody(props: BodyProps) {
  const { answers, onNext, onAnswer, header, screen, ctx } = props;
  const tiles = tilesOn(screen.id);
  const m = answers.B3 as MeasureAnswer | undefined;
  const current = m?.weight_lbs ?? 172;
  const unit = m?.unit ?? 'imperial';
  const [lbs, setLbs] = useState<number>(typeof answers.B4 === 'number' ? answers.B4 : Math.round(current));
  // fillCopy swaps in the coachless version (COACHLESS_COPY) for a client with no coach.
  const note = fillCopy(goalWeightNote(lbs, current, answers.G1), ctx);
  const kg = Math.round(lbs * 0.453592);
  const { told, next } = useWheelsAtRest(() => onNext({ B4: lbs }));
  return (
    <BodyFrame
      told={told}
      props={props}
      header={header}
      footer={
        <>
          <TextLink label={screen.skipLabel ?? 'Skip'} tone={tiles ? 'accent' : undefined} onPress={() => { onAnswer('B4', null); onNext({ B4: null }); }} testID="consult-skip" />
          <PrimaryButton label="Continue" onPress={next} testID="consult-continue" />
        </>
      }
    >
      <View style={{ alignItems: tiles ? 'stretch' : 'center' }}>
        <View style={tiles ? s.wheelCard : { width: 220 }} testID={tiles ? 'consult-card-goal' : undefined}>
          <Text style={[s.eyebrow, tiles && s.wheelCardLabel]}>Goal weight</Text>
          {unit === 'imperial' ? (
            <Wheel label="Goal weight" values={range(70, 600)} value={Math.min(600, Math.max(70, lbs))} format={(x) => `${x} lb`} onChange={(x) => { setLbs(x); onAnswer('B4', x); }} testID="wheel-goal" />
          ) : (
            <Wheel label="Goal weight" values={range(32, 272)} value={Math.min(272, Math.max(32, kg))} format={(x) => `${x} kg`} onChange={(x) => { const lb = Math.round(x / 0.453592); setLbs(lb); onAnswer('B4', lb); }} testID="wheel-goal" />
          )}
        </View>
      </View>
      <InSight on={note}>
        <Text style={s.softNote} accessibilityLiveRegion="polite" testID="goal-weight-note">{note}</Text>
      </InSight>
    </BodyFrame>
  );
}

// Opus C-3: no "Nothing has been sent" here; chapter saves may already have
// landed when the server moves to a newer agreement.
/** Shown next to a disabled P0 Continue (box 1 may be below the fold). */
export const CONSENT_TICK_HINT = 'Tick the box to continue.'; // HINT-1 (owner 185-W4)
const CONSENT_TICK_FIRST_HINT = 'Tick the first box above to continue.'; // with the optional second box: m#639's own words

const CONSENT_ERROR_COPY = {
  version_mismatch:
    'The agreement has been updated since this version of the app. Please update the app to read the current agreement before you continue.',
} as const;

/** Open the public Privacy Policy (same page the Trust Center links to). */
export function openPrivacyPolicy(): void {
  Linking.openURL(PRIVACY_POLICY_URL).catch(() => {
    Alert.alert(
      'Privacy Policy',
      `This phone could not open the link. You can read the Privacy Policy in any web browser at ${PRIVACY_POLICY_URL.replace(/^https:\/\//, '')}.`,
    );
  });
}

function ConsentBody(props: BodyProps) {
  const { answers, onNext, header, consent: state, ctx } = props;
  // Only a record of a version this build knows counts (Sol A-03): stale or
  // malformed records render the box unticked. An older agreement stays as it is.
  const already = isConsentAnswerCurrent(answers.P0) ? (answers.P0 as ConsentAnswer) : null;
  // STORE-E4 (owner #184-E5 / #184-E6 op 1): one box (PERM-W1; owner 62: a client with no coach sees and
  // records the coach-free row) and the PERM-W2 footer. Roman's AI is asked the first time the client
  // opens Roman ("Before Roman answers"), so this screen never sends an AI choice.
  // RENEWAL-BOX-M (owner #ALM-E168): the plan renewal offers are an optional second box. An agreement made on
  // an older app, and a server without the new versions, keep the one-box screen.
  const offersBox = already
    ? CONSULT_CONSENT_OFFERS_BOX_COPY_VERSIONS.includes(already.copy_version)
    : !state?.oneBoxOnly;
  const copy = offersBox ? offersBoxConsentScreenCopy(!!ctx?.coachless) : oneBoxConsentScreenCopy(!!ctx?.coachless);
  const [checked, setChecked] = useState(already !== null);
  // Starts from the saved choice: starting empty over a saved tick would take the yes back.
  const [offers, setOffers] = useState(already?.plan_renewal_offers === true);
  const error = state?.error ?? null;
  const consent = useMemo<ConsentAnswer>(
    () => ({
      agreed: true,
      copy_version: copy.version,
      agreed_at: new Date().toISOString(),
      text_sha256: copy.sha256,
    }),
    // agreed_at is taken when the box is ticked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [checked, copy.version],
  );
  const blocked = error === 'version_mismatch';
  const sharing = state?.coachSharing?.version ? (
    <CoachSharingNotice
      version={state.coachSharing.version}
      coachName={state.coachSharing.coachName}
      style={[s.mutedSmall, { marginBottom: 0 }]}
      testID="consent-coach-sharing"
    />
  ) : null;
  // SHOTS-134B 6: on a 360x800 phone the box sits below the fold, so a
  // disabled Continue says why. Not part of the agreement text or its hash.
  const hint = !checked && !blocked ? (
    <Text style={s.mutedSmall} accessibilityLiveRegion="polite" testID="consent-tick-hint">
      {offersBox ? CONSENT_TICK_FIRST_HINT : CONSENT_TICK_HINT}
    </Text>
  ) : null;
  return (
    <BodyFrame
      props={props}
      header={header}
      footer={
        <>
          {sharing || hint ? <FootLines>{sharing}{hint}</FootLines> : null}
          <PrimaryButton
            label={props.screen.cta ?? 'Continue'}
            disabled={!checked || blocked}
            accessibilityHint={checked ? undefined : offersBox ? 'Tick the first box to continue' : 'Tick the box to continue'}
            onPress={() =>
              onNext({ P0: { ...(already ?? consent), ...(offersBox ? { plan_renewal_offers: offers } : {}) } }, null)
            }
            testID="consult-continue"
          />
        </>
      }
    >
      {/* First on the page: Continue rests in the foot, and this is why. */}
      {error ? (
        <Text style={[s.errorNote, { marginTop: 0, marginBottom: 16 }]} accessibilityLiveRegion="polite" testID="consent-error">
          {CONSENT_ERROR_COPY[error]}
        </Text>
      ) : null}
      {copy.paragraphs.map((p) => (
        <View key={p} style={s.discloseCard}>
          <Text style={s.small}>{p}</Text>
        </View>
      ))}
      <Checkbox
        checked={checked}
        onToggle={() => setChecked((c) => !c)}
        label={copy.boxLabel}
        testID="consent-checkbox"
      />
      {offersBox ? (
        <Checkbox
          small
          checked={offers}
          onToggle={() => setOffers((o) => !o)}
          label={RENEWAL_OFFERS_CHECKBOX_LABEL}
          testID="consent-offers-checkbox"
        />
      ) : null}
      <Text style={[s.mutedSmall, { marginTop: 16 }]} testID="consent-footer">{copy.footer}</Text>
      {/* C-8 (operator 2026-10-01): the Privacy Policy, below the box.
          Not part of the agreement text or its hash; opening it sends nothing. */}
      <TextLink label="Privacy Policy" onPress={openPrivacyPolicy} testID="consent-privacy-link" role="link" />
    </BodyFrame>
  );
}
