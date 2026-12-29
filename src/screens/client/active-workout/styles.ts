import { StyleSheet } from 'react-native';
import type { ThemeColors } from '../../../theme/ThemeProvider';
import { layout, lightTokens as sc, radius, schemeCardOutline } from '../../../theme/tokens';

// REDO-LIVE-133 (owner 17:07, decision 133-4): every corner comes from the
// semantic radius tokens; the page margin is layout.gutter (24). The live
// workout takes its insets and Finish button from src/ui (Screen, PrimaryButton)
// and its green top bar from WorkoutBar (workouts/workoutStyleC.tsx). topBar / topCenter / topTitle / finishBtn /
// content are kept for WorkoutHistoryEditScreen, which shares these styles.

export const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.gutter,
    paddingTop: 56,
    paddingBottom: 12,
    backgroundColor: colors.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: sc.border,
  },
  topCenter: { alignItems: 'center', flex: 1, paddingHorizontal: 8 },
  topTitle: { fontFamily: 'Inter_500Medium', fontSize: 16, fontWeight: '500', color: colors.textPrimary },
  // The workout's clock on the green bar (WORKOUT-C-2-M), its last figure on the page's gutter: the bar's row ends 7 from the edge.
  timerText: { fontFamily: 'Inter_500Medium', fontVariant: ['tabular-nums'], fontSize: 17, lineHeight: 22, fontWeight: '500', color: sc.textOnAccent, letterSpacing: 0.3, marginRight: layout.gutter - 7 },
  finishBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  finishBtnText: { fontFamily: 'Inter_500Medium', color: colors.textOnPrimary, fontSize: 14, fontWeight: '500' },
  // Live workout hero: overline, serif name (Headline), set count, hairline progress.
  screenContent: { paddingHorizontal: 0, paddingTop: 8 },
  hero: {
    marginHorizontal: layout.gutter,
    paddingTop: 8,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: sc.border,
  },
  // C1 v2 header: "BLOCK B OF D" left, "5 / 16 sets" right; they stack when the line is full.
  heroLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 12 },
  heroBlock: { fontFamily: 'Inter_600SemiBold', fontSize: 13, lineHeight: 18, fontWeight: '600', letterSpacing: 1.6, textTransform: 'uppercase', color: sc.textMuted },
  heroMeta: { fontFamily: 'Inter_400Regular', fontVariant: ['tabular-nums'], fontSize: 15, lineHeight: 20, color: sc.textMuted },
  progressBar: {
    height: 4,
    marginTop: 12,
    borderRadius: radius.chip,
    backgroundColor: sc.border,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.chip,
    backgroundColor: colors.primary,
  },
  listOverline: { marginHorizontal: layout.gutter, marginTop: 28, marginBottom: 0 },
  emptyList: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: sc.textMuted, marginHorizontal: layout.gutter, marginTop: 8 },
  readback: { marginHorizontal: layout.gutter - 16, marginTop: 12 },
  content: { paddingVertical: 16, paddingBottom: 100 },
  exerciseCard: {
    marginHorizontal: layout.gutter,
    backgroundColor: colors.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: sc.border,
    paddingVertical: 20,
  },
  exerciseHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 8,
  },
  exerciseHeaderText: { flex: 1, gap: 2 },
  exerciseName: { fontFamily: 'Inter_500Medium', fontSize: 17, lineHeight: 24, fontWeight: '500', color: colors.textPrimary },
  exerciseSummary: { fontFamily: 'Inter_400Regular', fontVariant: ['tabular-nums'], fontSize: 13, lineHeight: 18, color: sc.textMuted },
  coachNote: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginTop: 4, marginBottom: 4 },
  exerciseTools: { flexDirection: 'row', alignItems: 'center', gap: 4, marginVertical: 4 },
  exerciseRestTools: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 8 },
  toolButton: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  toolButtonDisabled: { opacity: 0.4 },
  previousSet: { width: 68, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  previousSetLabel: { fontFamily: 'Inter_400Regular', fontSize: 13, color: sc.textMuted },
  previousSetValue: { fontFamily: 'Inter_500Medium', fontVariant: ['tabular-nums'], fontSize: 13, color: colors.textSecondary },
  previousSetText: { fontFamily: 'Inter_400Regular', fontSize: 13, color: colors.textSecondary },
  notesInput: {
    fontFamily: 'Inter_400Regular',
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    lineHeight: 20,
    color: colors.textPrimary,
    backgroundColor: colors.background,
    borderRadius: radius.input,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: sc.border,
    textAlignVertical: 'top',
    marginTop: 8,
  },
  notesSection: { marginHorizontal: layout.gutter, paddingTop: 24, paddingBottom: 8 },
  setHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
    gap: 4,
    paddingRight: 72, // Reserve the trailing Previous cell without changing ExerciseCard.
  },
  setHeaderText: { fontFamily: 'Inter_500Medium', fontSize: 13, fontWeight: '500', letterSpacing: 0.3, color: sc.textMuted, textAlign: 'center' },
  setRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
    marginBottom: 4,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: sc.border,
  },
  // A done set reads as a soft forest tint with rounded ends, no hairline under it.
  setRowCompleted: { backgroundColor: colors.primaryPale, borderRadius: radius.input, borderBottomColor: colors.primaryPale },
  setText: { fontFamily: 'Inter_600SemiBold', fontVariant: ['tabular-nums'], fontSize: 14, fontWeight: '600', color: colors.textSecondary, textAlign: 'center' },
  setInput: {
    backgroundColor: colors.background,
    borderRadius: radius.input,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: sc.border,
    paddingVertical: 12,
    paddingHorizontal: 4,
    minWidth: 44,
    minHeight: 44,
    fontFamily: 'Inter_600SemiBold',
    fontVariant: ['tabular-nums'],
    fontSize: 15,
    fontWeight: '600',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  // The completion mark is a circle, as in the clientfile-workouts reference.
  checkBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.chip,
    backgroundColor: colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: sc.border,
  },
  checkBtnDone: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  // C1 v2 set as a text row: "Set 2  155 lb × 6", then the done control. The
  // numbers are borderless fields; when the line is full (320 pt, 130% text)
  // the done control drops under the numbers, right-aligned, never cut.
  setLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 8,
    minHeight: 56,
    paddingVertical: 4,
    paddingLeft: 12,
    paddingRight: 6,
    marginHorizontal: -12,
    marginBottom: 2,
    borderRadius: radius.input,
    borderLeftWidth: 4,
    borderLeftColor: 'transparent',
  },
  // The next set is lifted: a white row with a hairline edge and a forest bar on the left.
  setLineNext: {
    backgroundColor: sc.bgSurface, borderWidth: StyleSheet.hairlineWidth, ...schemeCardOutline, borderLeftWidth: 4, borderLeftColor: colors.primary,
  },
  // At the largest text of a phone the numbers go under "Set 2" and part between them, rather than out of the card.
  setLineMain: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', flexShrink: 1, columnGap: 4 },
  setLineLabel: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20, fontWeight: '500', color: sc.textMuted, minWidth: 36, marginRight: 6 },
  setLineValue: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', flexShrink: 1 },
  setLineInput: {
    minHeight: 44,
    paddingVertical: 8,
    paddingHorizontal: 2,
    fontFamily: 'Inter_600SemiBold',
    fontVariant: ['tabular-nums'],
    fontSize: 18,
    fontWeight: '600',
    color: colors.textPrimary,
    backgroundColor: 'transparent',
  },
  // 40 and 28 wide (44 tall): with 44 and 32 the next set's row was 1 pt too
  // wide for the card on a 360 pt phone at 100% text (FR-917R3B renders).
  setLineWeight: { minWidth: 40, textAlign: 'right' },
  setLineReps: { minWidth: 28, textAlign: 'left' },
  // The next set's numbers carry a dashed line: "tap the numbers".
  setLineInputNext: { borderBottomWidth: 1, borderStyle: 'dashed', borderBottomColor: sc.textMuted },
  setLineUnit: { fontFamily: 'Inter_600SemiBold', fontSize: 18, lineHeight: 24, fontWeight: '600', color: colors.textPrimary, marginHorizontal: 2, flexShrink: 0 },
  setLineText: { fontFamily: 'Inter_600SemiBold', fontVariant: ['tabular-nums'], fontSize: 18, lineHeight: 24, fontWeight: '600', color: colors.textPrimary, paddingVertical: 10 },
  // A set still to do (not next) reads quieter than a done one.
  setLineTextQuiet: { color: sc.textMuted },
  // Never a flexGrow or a flexBasis here: this button stands in HapticPressable's column, where both are heights. An iPhone
  // measures the row twice, the second time with its height known, and there the button grew to the height of the whole
  // card, so "Previous" and the bin hung half out of it (a browser gives such a column no free height, so no web picture
  // showed it). Where the text is too large for one line, the numbers go under the word.
  // LOGGER-PREVIOUS-M: the room on the left is a margin, so it is no part of the button.
  previousLine: { flexDirection: 'row', flexWrap: 'wrap', alignContent: 'center', alignItems: 'center', gap: 6, minHeight: 44, marginLeft: 40 },
  // Words that do not fit on one line: a row that wraps takes the whole room, a column is as wide as its longer line.
  previousTwoLines: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'flex-start', justifyContent: 'center' },
  // From the left, not stretched: the button ends with its words, so a finger on the empty rest changes nothing. The line
  // itself takes no finger (box-none): it lies over the reach of "As planned" above it.
  previousOwnLine: { flexBasis: '100%', alignItems: 'flex-start', pointerEvents: 'box-none' },
  previousBesideBin: { flexGrow: 1, flexShrink: 1, alignItems: 'flex-start' },
  // SET-EDIT-M: under an open set, "Previous" (when shown) on the left and the
  // remove control on the right, on one line.
  setLineTools: { flexBasis: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  // LOGGER-PREVIOUS-M: the same on a shut set where the pill stands under the numbers, over "Previous".
  // SET-PILL-GAP-M: while that line shows, 6 pt between the row's lines (the C1 v2
  // drawings' in-row value): under the done control, so a tap just below it
  // cannot land on the bin drawn under it, and between the numbers and a pill
  // that wraps under them.
  setLineOpen: { rowGap: 6 },
  // Before "Previous" for a finger: long words on a narrow phone lie under the 6 points of reach below the pill.
  setLineDone: { zIndex: 1 },
  // C1 v2 "As planned": an outlined pill, filled forest on the next set to do.
  asPlannedBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 8,
    marginLeft: 'auto',
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: sc.textMuted,
    backgroundColor: 'transparent',
  },
  asPlannedBtnNext: { backgroundColor: sc.accent, borderColor: sc.accent },
  asPlannedText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, lineHeight: 20, fontWeight: '600' },
  addSetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    minHeight: 44,
    paddingRight: 8,
    marginTop: 4,
  },
  addSetText: { fontFamily: 'Inter_500Medium', fontSize: 14, fontWeight: '500', color: colors.primary },
  // A quiet hairline row, not a dashed box: the page keeps one filled action (Finish).
  addExerciseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: layout.gutter,
    minHeight: layout.rowMinHeight,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: sc.border,
  },
  addExerciseText: { fontFamily: 'Inter_500Medium', fontSize: 15, fontWeight: '500', color: colors.primary },

  // Modal
  modalContainer: { flex: 1, backgroundColor: colors.background },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.gutter,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: sc.border,
  },
  modalClose: { width: layout.touchMin, height: layout.touchMin, justifyContent: 'center' },
  modalTitle: { fontFamily: 'Inter_500Medium', fontSize: 17, fontWeight: '500', color: colors.textPrimary },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    marginHorizontal: layout.gutter,
    marginTop: 16,
    marginBottom: 12,
    borderRadius: radius.input,
    paddingHorizontal: 14,
    minHeight: 48,
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: sc.border,
  },
  searchInput: { fontFamily: 'Inter_400Regular', flex: 1, fontSize: 16, color: colors.textPrimary },
  // A scroll view shrinks by default, by its share of the content: next to the long list this row was 0 to 2 points high.
  muscleFilter: { flexGrow: 0, flexShrink: 0, maxHeight: 44, marginBottom: 8 },
  muscleFilterContent: { paddingHorizontal: layout.gutter, gap: 8, alignItems: 'center' },
  // Pill chips; the chosen one is outlined in forest, never filled (one filled action per screen).
  muscleChip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: radius.chip,
    backgroundColor: colors.background,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: sc.border,
  },
  muscleChipActive: { borderColor: colors.primary, borderWidth: 1 },
  muscleChipText: { fontFamily: 'Inter_500Medium', fontSize: 13, fontWeight: '500', color: colors.textSecondary },
  muscleChipTextActive: { color: colors.primary },
  exerciseList: { paddingHorizontal: layout.gutter, paddingBottom: 40 },

  // Exercise list item with image
  exerciseListItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: sc.border,
  },
  exerciseListInfo: {
    flex: 1,
    gap: 4,
  },
  exerciseListName: { fontFamily: 'Inter_500Medium', fontSize: 15, fontWeight: '500', color: colors.textPrimary },
  exerciseListEquipment: { fontFamily: 'Inter_400Regular', fontSize: 13, color: sc.textMuted },

  // Empty state
  emptyState: {
    alignItems: 'center',
    paddingTop: 48,
    paddingBottom: 24,
    gap: 8,
  },
  emptyStateText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 16,
    fontWeight: '500',
    color: colors.textPrimary,
    marginTop: 8,
  },
  emptyStateSubtext: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    color: sc.textMuted,
    textAlign: 'center',
    paddingHorizontal: 32,
  },

  });

export type ActiveWorkoutStyles = ReturnType<typeof makeStyles>;
