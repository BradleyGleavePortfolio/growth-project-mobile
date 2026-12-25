/**
 * Habits & check-in styles (REDO-HABITS-CAL-COMM-133). Bone page, hairline
 * rows, serif names and numbers, one forest action. Corners come from the
 * radius tokens (owner 17:07, decision 133-4); no literal radius here.
 */
import { StyleSheet } from 'react-native';
import { gold, layout, radius, typography, type SemanticTokens } from '../../../theme/tokens';

export const makeStyles = (sc: SemanticTokens) =>
  StyleSheet.create({
  header: { marginTop: 8, marginBottom: 20, gap: 6 },
  tabRow: {
    flexDirection: 'row',
    gap: 24,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: sc.border,
    marginBottom: 8,
  },
  tab: { minHeight: layout.touchMin, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: sc.accent },
  tabLabel: { ...typography.bodySmall, color: sc.textMuted },
  tabLabelActive: { ...typography.bodySmall, fontFamily: 'Inter_500Medium', fontWeight: '500', color: sc.textPrimary },
  pressed: { opacity: 0.6 },
  narrative: { ...typography.h2, color: sc.textPrimary, marginBottom: 6 },
  // ── Habit rows ──
  habitRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
    minHeight: layout.rowMinHeight,
    paddingVertical: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: sc.border,
  },
  checkCircle: {
    width: 28,
    height: 28,
    marginTop: 2,
    borderRadius: radius.chip,
    borderWidth: 1,
    borderColor: sc.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircleDone: { borderColor: sc.accent },
  habitInfo: { flex: 1, gap: 4 },
  habitName: { ...typography.h3, color: sc.textPrimary },
  habitNameDone: { color: sc.textMuted, textDecorationLine: 'line-through' },
  habitTarget: { ...typography.bodySmall, color: sc.textMuted, fontVariant: ['tabular-nums'] },
  weekDots: { flexDirection: 'row', gap: 14, marginTop: 10 },
  weekDotCol: { alignItems: 'center', gap: 6 },
  weekDotLabel: { ...typography.caption, letterSpacing: 0.6, color: sc.textMuted },
  weekDotLabelToday: { color: sc.textPrimary },
  weekDot: { width: 8, height: 8, borderRadius: radius.chip, borderWidth: 1, borderColor: sc.border },
  weekDotDone: { backgroundColor: sc.accent, borderColor: sc.accent },
  weekDotToday: { borderColor: sc.accent },
  addLink: { marginTop: 12 },
  // ── Check-in ──
  note: { ...typography.bodySmall, color: sc.textMuted },
  // C8 C_sent: the forest tick beside its line, over a gold hairline (gold only ever as the rule).
  saved: { borderBottomWidth: 1, borderBottomColor: gold[300], paddingBottom: 16, marginBottom: 20 },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52 },
  savedMark: { width: 44, height: 44, borderRadius: radius.chip, backgroundColor: sc.accent, alignItems: 'center', justifyContent: 'center' },
  savedText: { ...typography.body, flex: 1, color: sc.textPrimary },
  // The line that says the coach has looked: a card of its own, clear of the first question.
  reviewed: { marginBottom: 20, borderRadius: radius.card, overflow: 'hidden' },
  // C8 C_checkin: each question over its answers, 24 pt apart, no lines between them.
  section: { marginBottom: 24, gap: 10 },
  prompt: { ...typography.h4, color: sc.textPrimary },
  ratingRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  // A white answer that fills forest when chosen (radius 12, 44 pt).
  ratingBtn: {
    minHeight: layout.touchMin,
    minWidth: layout.touchMin,
    maxWidth: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 11, // the five moods share one line on a 390 pt phone
    paddingVertical: 10,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: sc.border,
    backgroundColor: sc.bgSurface,
  },
  ratingBtnEven: { flex: 1, paddingHorizontal: 0 },
  ratingBtnActive: { backgroundColor: sc.accent, borderColor: sc.accent },
  ratingLabel: { ...typography.body, fontSize: 15, lineHeight: 22, letterSpacing: 0, textTransform: 'none', color: sc.textPrimary, textAlign: 'center' },
  ratingLabelActive: { color: sc.textOnAccent },
  // The hours box: the two step buttons and the hours between them, in one white field.
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 56,
    paddingHorizontal: 6,
    paddingVertical: 5,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: sc.border,
    backgroundColor: sc.bgSurface,
  },
  stepperBtn: {
    width: layout.touchMin,
    height: layout.touchMin,
    borderRadius: radius.chip,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: {
    ...typography.h4,
    color: sc.textPrimary,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    textAlign: 'center',
  },
  notesInput: {
    ...typography.body,
    color: sc.textPrimary,
    backgroundColor: sc.bgSurface,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: sc.border,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    minHeight: 104,
    textAlignVertical: 'top',
  },
  // ── Add habit sheet ──
  modalOverlay: { flex: 1, backgroundColor: sc.overlay, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: sc.bgPrimary,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingHorizontal: layout.gutter,
    paddingTop: 10,
    maxHeight: '85%',
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: radius.chip, backgroundColor: sc.border, marginBottom: 14 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  closeBtn: { width: layout.touchMin, height: layout.touchMin, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  sheetFields: { flexGrow: 0, flexShrink: 1 },
  fieldLabel: { ...typography.h4, color: sc.textPrimary, marginTop: 20, marginBottom: 10 },
  fieldInput: {
    ...typography.body,
    color: sc.textPrimary,
    backgroundColor: sc.bgSurface,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: sc.border,
    paddingHorizontal: 16,
    minHeight: 56,
  },
  targetRow: { flexDirection: 'row', gap: 12 },
  targetStacked: { flexDirection: 'column', gap: 0 },
  targetField: { flex: 1 },
  sheetSave: { marginTop: 24 },
  });

export type HabitsStyles = ReturnType<typeof makeStyles>;
