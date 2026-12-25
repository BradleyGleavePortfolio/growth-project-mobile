/**
 * Ask-first Roman drafts from the coach Home (spec #688 6295886580): a win's congratulations and a reach-out to
 * an at-risk client. Nothing is asked of Roman until the coach says so, and nothing reaches the client until the
 * coach taps Send: POST /ai/gateway/invoke (`draft.coach_message`) files a pending draft (approval required),
 * PATCH /ai/gateway/drafts/:id approves it; "Not now" on a written draft rejects it, so none waits. The sheet
 * cannot be closed while Roman writes or the draft sends. HomeSheet is the Home's one sheet (LO B1).
 */
import React, { useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../../components/HapticPressable';
import api from '../../../services/api';
import { coachAiExecutionApi } from '../../../api/coachAiExecutionApi';
import AiRefusalNotice from '../../../components/ai/AiRefusalNotice';
import { useOpenSupport } from '../../../components/ai/useOpenSupport';
import { describeAiBuilderError, noCreditsCopy } from '../../../components/coach/ai-builder/aiBuilderCopy';
import { isEffectivelyOnline, useNetworkStatus } from '../../../hooks/useNetworkStatus';
import type { AiRefusal } from '../../../lib/ai/aiRefusal';
import { askFault, sendAnswer, type SendAnswer } from '../../../lib/ai/draftAnswer';
import { useTheme } from '../../../theme/ThemeProvider';
import { forestPop, layout, neutral, radius, typography } from '../../../theme/tokens';
import { useScreenInsets } from '../../../ui';
import { QuietLoading } from '../../../ui/states/QuietStates';
import type { AtRiskEntry } from '../../../services/commandCenterApi';
import { firstWord, type HomeWinDraft } from './homeDay';
import { RomanMark } from './RomanMark';
import { KeepTail } from './KeepTail';
import { SEMI, styleA } from './HomeParts';
import type { LineParts } from './planEndedData';

export interface DraftAsk {
  clientName: string;
  /** What the draft is for, in the coach's words: shown on the ask step. */
  about: string;
  /** `about` in pieces, for the K3 context chip: its package moves to the next line whole (KeepTail). */
  aboutParts?: LineParts;
  request: HomeWinDraft;
  /** The client whose ended plan builds Roman's request on the server (b#1130); the answer reads as invoke's. */
  churnedClientId?: string;
  /** That route answered 404 (b#1141: the pair is blocked, or the plan is no longer ended): the list re-reads without it. */
  onGone?: () => void;
  /** RENEWAL3 K3a/K3b: Roman's deep head (mark, "Roman", the title, the context chip) over the sheet. Plan-ended asks only. */
  look?: 'roman';
}

/** ROMAN-REFUSED-M: what stands in place of a draft. `again`: the same ask may do better, so Try again stands under it. */
export interface NoDraft { words: string; again: boolean; refusal?: AiRefusal }
interface Draft { draftId: string; reply: string; /** what became of the Send before, when it was not sent for sure */ last?: SendAnswer }
type Step =
  | { kind: 'ask' }
  | { kind: 'writing' }
  | ({ kind: 'ready' | 'sending' } & Draft)
  | { kind: 'sent' }
  | ({ kind: 'failed'; /** a refused Send leaves its draft waiting */ draftId?: string } & NoDraft);

export const CANNOT = "Roman can't write this right now. Nothing was sent.";
export const MAYBE_SENT = 'Roman may have sent this already. Tap Send to check. It never goes out twice.';

/** Why Roman gave no draft, in the words both sheets say (Home's and the check-in's). */
export function noDraft(err: unknown): NoDraft {
  const fault = askFault(err);
  if (fault.kind === 'refusal') return { words: '', again: false, refusal: fault.refusal };
  if (fault.kind === 'credits') return { words: noCreditsCopy(fault.resetsAt), again: false };
  if (fault.kind === 'cannot') return { words: CANNOT, again: false };
  if (fault.kind === 'busy') return { words: describeAiBuilderError('rate_limited'), again: true };
  return { words: "Roman couldn't write this. Nothing was sent. Try again in a moment.", again: true };
}

/** A refusal inside a sheet of Roman's: only the coach's own switch is asked again from here, and Support opens on the page
 * under the sheet, so the sheet goes first. */
export function RefusedInSheet({ refusal, onAgain, onLeave }: { refusal: AiRefusal; onAgain: () => void; onLeave: () => void }) {
  const support = useOpenSupport();
  return (
    <AiRefusalNotice
      refusal={refusal} audience="coach" surface="draft" compact testID="draft-refusal"
      onRetry={refusal.kind === 'coach_consent_required' ? onAgain : undefined}
      onContactSupport={support ? () => { onLeave(); support(); } : undefined}
    />
  );
}

interface InvokeAnswer { enabled?: boolean; provider?: string; reply?: string; approval?: { required?: boolean; draft_id?: string | null } }

/** CHECKIN-DRAFT-M (b#1234): a reply to one check-in; the server writes everything Roman reads from it. */
export type CheckInDraftAsk = { capability: 'draft.coach_message'; subject_user_id: string; message: ''; check_in_id: string };

/** Roman's written draft, or null when Roman is off or filed nothing: then nothing can be sent. */
export async function askRomanToDraft(request: HomeWinDraft | CheckInDraftAsk, churnedClientId?: string): Promise<{ draftId: string; reply: string } | null> {
  const res = churnedClientId
    ? await api.post<InvokeAnswer>(`/v1/coach/churned-clients/${encodeURIComponent(churnedClientId)}/draft`, {})
    : await api.post<InvokeAnswer>('/ai/gateway/invoke', request);
  const a = res.data ?? {};
  const draftId = a.approval?.draft_id;
  if (a.enabled === false || a.provider === 'stub' || a.approval?.required !== true || typeof draftId !== 'string' || !draftId) return null;
  if (typeof a.reply !== 'string' || !a.reply.trim()) return null;
  return { draftId, reply: a.reply.trim() };
}

/** A reach-out request for one at-risk client, with the server's reason (Roman's request, never shown). */
export function reachOutAsk(r: AtRiskEntry): DraftAsk {
  return {
    clientName: r.display_name,
    about: `A short check-in for ${firstWord(r.display_name)}. ${r.top_factor}.`,
    request: {
      capability: 'draft.coach_message',
      subject_user_id: r.user_id,
      message: `Write a short, warm check-in from the coach to this client. For you only, never say it to them: ${r.top_factor}. Ask one easy question. No emojis.`,
    },
  };
}

export interface ListRow { id: string; title: string; line?: string; label: string; onPick: () => void; /** a quiet done mark, e.g. Reached out today */ mark?: string }
export interface SheetList { title: string; rows: ListRow[] }
type S = ReturnType<typeof makeStyles>;

/** The coach Home's one sheet: a list (wins, Reach-outs) or one ask-first draft. iOS presents no Modal while another
 * closes (CoachlessHomeSlot PLAN_SHEET_DELAY_MS), so a row's draft opens in this sheet and closes back to its list. */
export function HomeSheet({ list, ask, onCloseList, onCloseAsk, onSent }: { list: SheetList | null; ask: DraftAsk | null; onCloseList: () => void; onCloseAsk: () => void; onSent: () => void }) {
  const theme = useTheme();
  const s = useMemo(() => makeStyles(theme), [theme]);
  const { bottom } = useScreenInsets();
  const close = useRef(onCloseList); // the scrim and Back close what the sheet shows
  if (!ask && !list) return null;
  if (!ask) close.current = onCloseList;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={() => close.current()}>
      <View style={s.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close.current()} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={[s.sheet, ask?.look === 'roman' && s.sheetRoman, ask?.look === 'roman' && s.whiteBody, { paddingBottom: bottom + 16 }]} testID={ask ? 'home-draft-sheet' : 'home-list-sheet'}>
          {ask?.look === 'roman' ? null : <View style={s.grab} />}
          {ask ? <DraftSteps ask={ask} s={s} close={close} onClose={onCloseAsk} onSent={onSent} /> : list ? (
            <>
              <Text style={s.title} accessibilityRole="header">{list.title}</Text>
              <ScrollView bounces={false}>
                {list.rows.map((r) => (
                  <Pressable key={r.id} style={s.row} onPress={r.onPick} accessibilityRole="button" accessibilityLabel={r.label} testID={`home-list-${r.id}`}>
                    <View style={s.rowText}>
                      <Text style={s.rowTitle}>{r.title}</Text>
                      {r.line ? <Text style={s.muted} numberOfLines={2}>{r.line}</Text> : null}
                      {r.mark ? (
                        <View style={s.mark} testID={`home-list-mark-${r.id}`}>
                          <Ionicons name="checkmark-circle" size={16} color={theme.colors.primary} />
                          <Text style={s.markText}>{r.mark}</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={s.chev}>›</Text>
                  </Pressable>
                ))}
              </ScrollView>
              <Pressable style={s.secondary} onPress={onCloseList} accessibilityRole="button" accessibilityLabel="Done" testID="home-list-close">
                <Text style={s.secondaryText}>Done</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

/** The head over the page. On a short phone with large text it scrolls with the page (as CheckInDraftSheet), so what is
 * pinned under it stays on the glass. */
function HeadAndPage({ head, children }: { head: React.ReactElement | null; children: React.ReactNode }) {
  const { height, fontScale } = useWindowDimensions();
  const scrolls = head !== null && height / fontScale < 450;
  return (
    <>
      {scrolls ? null : head}
      <ScrollView bounces={false} style={scrolls && { marginHorizontal: -ROMAN_GUTTER }} contentContainerStyle={scrolls && { paddingHorizontal: ROMAN_GUTTER }}>{scrolls ? head : null}{children}</ScrollView>
    </>
  );
}

/** Mounted fresh for each ask, so a new ask never shows the last one's step. `onSent`: the lists behind read again, after
 * a Send that went and after one that may have gone. */
function DraftSteps({ ask, s, close: closeRef, onClose, onSent }: { ask: DraftAsk; s: S; close: React.RefObject<() => void>; onClose: () => void; onSent: () => void }) {
  const [step, setStep] = useState<Step>({ kind: 'ask' });
  const first = firstWord(ask.clientName);
  const roman = ask.look === 'roman';
  const online = isEffectivelyOnline(useNetworkStatus());
  const busy = useRef(false); // one ask or one Send at a time, also for two taps in one moment

  const write = async () => {
    if (busy.current) return;
    busy.current = true;
    setStep({ kind: 'writing' });
    try {
      const d = await askRomanToDraft(ask.request, ask.churnedClientId);
      setStep(d ? { kind: 'ready', ...d } : { kind: 'failed', words: CANNOT, again: true });
    } catch (err) {
      setStep({ kind: 'failed', ...noDraft(err) });
      if (ask.churnedClientId && (err as { response?: { status?: number } })?.response?.status === 404) ask.onGone?.();
    } finally {
      busy.current = false;
    }
  };
  const send = async ({ draftId, reply, last }: Draft) => {
    if (busy.current || !online) return;
    busy.current = true;
    setStep({ kind: 'sending', draftId, reply, last });
    let answer: SendAnswer = 'sent';
    try {
      await coachAiExecutionApi.approveDraft(draftId);
    } catch (err) {
      answer = sendAnswer(err, last === 'unknown');
    }
    busy.current = false;
    if (answer === 'sent') {
      setStep({ kind: 'sent' });
      onSent();
    } else setStep(answer === 'refused' ? { kind: 'failed', words: CANNOT, again: false, draftId } : { kind: 'ready', draftId, reply, last: answer });
  };
  const maybe = step.kind === 'ready' && step.last === 'unknown';
  // A written draft the coach turns down is rejected, so nothing waits to be sent. One that may be with the client already:
  // the lists behind read again once the server has answered.
  const close = () => {
    if (step.kind === 'writing' || step.kind === 'sending') return;
    const pending = step.kind === 'ready' || step.kind === 'failed' ? step.draftId : undefined;
    if (pending) void coachAiExecutionApi.rejectDraft(pending).catch(() => undefined).then(() => { if (maybe) onSent(); });
    onClose();
  };
  closeRef.current = close;

  const draft = step.kind === 'ready' || step.kind === 'sending' ? step : undefined;
  // Under a draft it stands right over Send, where the tap was, however long the draft is.
  const line = step.kind !== 'ready' ? null
    : maybe ? (online ? MAYBE_SENT : `You’re offline. ${MAYBE_SENT}`)
    : !online ? 'You’re offline. Connect before sending.'
    : step.last ? `Not sent to ${first}. Try again.` : null;
  const title = step.kind === 'sent' ? `Sent to ${first}` : draft ? `Roman's draft for ${first}` : `Ask Roman to write to ${first}?`;
  return (
    <>
      <HeadAndPage head={ask.look === 'roman' ? (
        <View style={s.head} testID="home-draft-head">
          <View style={[s.grab, s.grabOnDeep]} testID="home-draft-grab" />
          <View style={s.headMark}>
            <RomanMark size={32} r={17} gap={2} />
            <Text style={s.headName} accessibilityElementsHidden importantForAccessibility="no">{'Roman'.toUpperCase()}</Text>
          </View>
          <Text style={[s.title, s.titleOnDeep]} accessibilityRole="header">{title}</Text>
          {step.kind === 'ask' ? <Text style={[s.muted, s.mutedOnDeep]}>You read it before it goes. Nothing is sent until you tap Send.</Text> : null}
          {step.kind !== 'sent' ? (
            <View
              style={s.about} testID="home-draft-about"
              // The chip's words are pieces (KeepTail): it reads as one line, as P1 and the rows read their own label.
              accessible={!!ask.aboutParts} accessibilityLabel={ask.aboutParts ? ask.about : undefined}
            >
              <Ionicons name="refresh" size={16} color={styleA.onDeep} />
              {ask.aboutParts ? <KeepTail parts={ask.aboutParts} style={s.aboutText} box={s.aboutBox} testID="home-draft-about-line" /> : <Text style={s.aboutText}>{ask.about}</Text>}
            </View>
          ) : null}
        </View>
      ) : null}>
        {ask.look === 'roman' ? null : <Text style={s.title} accessibilityRole="header">{title}</Text>}
        {step.kind === 'ask' && ask.look !== 'roman' ? <Text style={s.body}>{ask.about}</Text> : null}
        {step.kind === 'ask' && ask.look !== 'roman' ? <Text style={s.muted}>You read it before it goes. Nothing is sent until you tap Send.</Text> : null}
        {step.kind === 'writing' ? <QuietLoading label="Roman is writing" /> : null}
        {draft ? <View style={[s.draft, roman && s.draftBoxRoman]} testID="home-draft-box"><Text style={[s.body, roman && s.draftRoman]} testID="home-draft-text">{draft.reply}</Text></View> : null}
        {step.kind === 'failed' && step.refusal ? <RefusedInSheet refusal={step.refusal} onAgain={() => void write()} onLeave={close} /> : null}
        {step.kind === 'failed' && step.words ? <Text style={s.error} accessibilityLiveRegion="polite">{step.words}</Text> : null}
      </HeadAndPage>
      <View style={[s.actions, roman && s.actionsRoman, roman && (step.kind === 'ask' || step.kind === 'sent') && s.actionsBare]} testID="home-draft-actions">
        {step.kind === 'ask' || (step.kind === 'failed' && step.again) ? (
          <HapticPressable intent="light" style={[s.primary, roman && s.primaryRoman]} onPress={write} accessibilityRole="button" accessibilityLabel={step.kind === 'failed' ? 'Try again' : 'Ask Roman'} testID="home-draft-ask">
            <Text style={[s.primaryText, roman && s.primaryTextRoman]}>{step.kind === 'failed' ? 'Try again' : 'Ask Roman'}</Text>
          </HapticPressable>
        ) : null}
        {line ? <Text style={[s.error, s.overSend]} maxFontSizeMultiplier={2} accessibilityLiveRegion="polite">{line}</Text> : null}
        {draft ? (
          <HapticPressable intent="medium" style={[s.primary, roman && s.primaryRoman, !online && s.primaryOff]} disabled={step.kind === 'sending' || !online} onPress={() => send(draft)} accessibilityRole="button" accessibilityLabel={`Send to ${first}`} accessibilityState={{ disabled: step.kind === 'sending' || !online }} testID="home-draft-send">
            <Text style={[s.primaryText, roman && s.primaryTextRoman, !online && s.primaryTextOff]}>{step.kind === 'sending' ? 'Sending' : 'Send'}</Text>
          </HapticPressable>
        ) : null}
        {step.kind !== 'writing' && step.kind !== 'sending' ? (
          <Pressable style={[s.secondary, roman && s.secondaryRoman]} onPress={close} accessibilityRole="button" accessibilityLabel={step.kind === 'sent' ? 'Done' : 'Not now'} testID="home-draft-close">
            <Text style={[s.secondaryText, roman && s.secondaryTextRoman]}>{step.kind === 'sent' ? 'Done' : 'Not now'}</Text>
          </Pressable>
        ) : null}
      </View>
    </>
  );
}

/** RENEWAL3 K3's sheet gutter (r2b.py `.dhead`, r2a.py `.ask`): 22 on iPhone, 18 on Android. */
const ROMAN_GUTTER = Platform.OS === 'android' ? 18 : 22;

const makeStyles = ({ colors, semanticColors: sem, colorScheme }: ReturnType<typeof useTheme>) =>
  StyleSheet.create({
    scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: sem.overlay },
    sheet: { maxHeight: '85%', paddingTop: 8, paddingHorizontal: layout.gutter, backgroundColor: colors.background, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
    grab: { width: 40, height: 5, borderRadius: radius.chip, backgroundColor: sem.border, alignSelf: 'center', marginBottom: 12 },
    // RENEWAL3 K3a/K3b (r2b.py `.dhead`, r2a.py `.at`, `.am`, `.ctx`, `.dtx`): the deep head runs edge to edge over the
    // sheet's top, with K3's own metrics (LS B1).
    sheetRoman: { paddingTop: 0, paddingHorizontal: ROMAN_GUTTER, overflow: 'hidden' },
    head: { marginHorizontal: -ROMAN_GUTTER, paddingHorizontal: ROMAN_GUTTER, paddingTop: 8, paddingBottom: 16, marginBottom: 16, backgroundColor: forestPop.deep },
    // K3's on-deep tones are Style A's (r2b.py:66-69 `.dhead`): the grab is the deep line, the title white, the chip on the
    // tile ground with on-deep text (FX5-859, LO B2).
    grabOnDeep: { backgroundColor: styleA.line },
    headMark: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
    headName: { ...typography.caption, fontFamily: 'Inter_600SemiBold', letterSpacing: 1.8, color: forestPop.gold },
    titleOnDeep: { color: neutral[0] },
    mutedOnDeep: { ...typography.body, fontSize: 14.5, lineHeight: 21, marginTop: 0, color: forestPop.onDeepMuted },
    about: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, marginTop: 12, minHeight: 30, paddingVertical: 6, paddingHorizontal: 12, borderRadius: radius.chip, backgroundColor: styleA.deep2 },
    aboutText: { ...typography.bodySmall, fontFamily: 'Inter_500Medium', fontSize: 13, lineHeight: 18, color: styleA.onDeep, flexShrink: 1 },
    draftRoman: { fontSize: 15.5, lineHeight: 23, ...(colorScheme === 'light' ? { color: styleA.ink } : {}) },
    // RENEWAL3 K3a/K3b (r2b.py `.ask`, `.draft`): the sheet's body and Roman's draft box are white (#FFFFFF) under the deep head
    // in light mode (Sol m#866 B1); dark mode keeps the theme's own surfaces. The box has K3b's own edge and padding
    // (r2a.py:108 `.draft`: 1 #DCE3DB, 12/14/6) and sits right under the head's 16 (r2b.py:176) (FX5-859, LO B3, LS B2).
    whiteBody: colorScheme === 'light' ? { backgroundColor: neutral[0] } : {},
    draftBoxRoman: {
      marginTop: 0, paddingTop: 12, paddingHorizontal: 14, paddingBottom: 6, borderWidth: 1,
      ...(colorScheme === 'light' ? { backgroundColor: neutral[0], borderColor: styleA.cardLine } : {}),
    },
    // K3's buttons (r2a.py:79-81 `.btn`, `.sec2`; :115 `.sbtns`): 48 and 44 tall, 600 15/20, 6 apart; with nothing above
    // them (ask, sent) they sit right under the head's 16 (r2b.py:170). Wins and reach-outs keep main's sheet.
    actionsRoman: { gap: 6 },
    actionsBare: { marginTop: 0 },
    primaryRoman: { minHeight: 48 },
    primaryTextRoman: { fontFamily: SEMI, fontSize: 15, lineHeight: 20, color: neutral[0] },
    secondaryRoman: { minHeight: 44 },
    secondaryTextRoman: { fontFamily: SEMI, fontSize: 15, lineHeight: 20 },
    aboutBox: { flexShrink: 1 },
    title: { fontFamily: 'Inter_600SemiBold', fontSize: 20, lineHeight: 26, color: colors.textPrimary, marginBottom: 8 },
    body: { ...typography.body, color: colors.textPrimary },
    muted: { ...typography.bodySmall, color: colors.textMuted, marginTop: 6 },
    error: { ...typography.bodySmall, color: colors.error, marginTop: 10 },
    overSend: { marginTop: 0, marginBottom: 8 },
    draft: { marginTop: 4, padding: 14, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: sem.border, backgroundColor: sem.bgSurface },
    actions: { gap: 4, marginTop: 16 },
    primary: { minHeight: 52, borderRadius: radius.button, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
    primaryText: { ...typography.bodyMd, fontSize: 17, color: sem.textOnAccent },
    primaryOff: { backgroundColor: sem.disabledBg },
    primaryTextOff: { color: sem.textOnDisabled },
    secondary: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
    secondaryText: { ...typography.bodyMd, color: colors.textPrimary },
    row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: sem.border },
    rowText: { flex: 1, minWidth: 0 },
    rowTitle: { ...typography.bodyMd, color: colors.textPrimary },
    chev: { fontSize: 24, color: colors.textMuted, paddingLeft: 8 },
    mark: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
    markText: { ...typography.bodySmall, color: colors.textMuted, flexShrink: 1 },
  });
