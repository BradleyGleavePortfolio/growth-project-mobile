import { StyleSheet } from 'react-native';
import type { ThemeColors } from '../../../theme/ThemeProvider';
import { layout, lightTokens, radius } from '../../../theme/tokens';

/**
 * Summary, from the next step of the text size after 130 percent (135 on an iPhone) on: two buttons, three macro cards or
 * a label and its value no longer fit beside each other on a phone, so each takes a row of its own (`wholeRow`, `wraps`).
 */
export const LARGE_TEXT = 1.4;

/** The bar of "Before the call" (call-page), the one green for calories, protein, carbs and fat. */
const BAR = { track: lightTokens.data.trackLight, fill: lightTokens.data.moss };

/** The card of "Before the call": the page's own ground with a hairline edge. */
export const cardOf = (colors: ThemeColors) => ({
  backgroundColor: colors.background, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
});

export const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  // The top comes from ClientDetailScreen: useScreenInsets().top + 12, never a fixed 56 (B13 B28).
  container: { flex: 1, backgroundColor: colors.background },
  loadingContainer: {
    flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'column', paddingHorizontal: layout.gutter, marginBottom: 16, gap: 12,
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerButtons: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  headerCenter: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerLabels: { flex: 1, minWidth: 0 },
  avatar: {
    width: 44, height: 44, borderRadius: radius.chip, backgroundColor: colors.primaryDark,
    justifyContent: 'center', alignItems: 'center',
  },
  avatarText: {
    fontFamily: 'Inter_600SemiBold',
    color: colors.textOnPrimary,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 1,
  },
  clientName: {
    fontFamily: 'CormorantGaramond_400Regular',
    fontSize: 24,
    lineHeight: 29,
    letterSpacing: 0.5,
    fontWeight: '400',
    color: colors.textPrimary,
  },
  clientStatus: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11,
    lineHeight: 13,
    letterSpacing: 1.98,
    fontWeight: '500',
    textTransform: 'uppercase',
    color: colors.textMuted,
    marginTop: 4,
  },
  msgIconBtn: {
    width: layout.touchMin, height: layout.touchMin, borderRadius: radius.chip, backgroundColor: colors.primaryPale,
    justifyContent: 'center', alignItems: 'center',
  },
  textAction: { minHeight: layout.touchMin, minWidth: layout.touchMin, justifyContent: 'center', alignItems: 'center' },
  // A full 44 pt Back; -10 keeps the 24 pt arrow on the gutter line.
  backBtn: { minHeight: layout.touchMin, minWidth: layout.touchMin, justifyContent: 'center', alignItems: 'center', marginLeft: -10 },
  tabScroll: { flexGrow: 0, flexShrink: 0, marginBottom: 16 },
  tabRow: { paddingHorizontal: layout.gutter, gap: 8 },
  tab: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: radius.chip,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
  },
  tabActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: { fontFamily: 'Inter_500Medium', fontSize: 12, fontWeight: '500', color: colors.textSecondary, letterSpacing: 0.4 },
  tabTextActive: { color: colors.textOnPrimary },
  scrollContent: { paddingHorizontal: layout.gutter, paddingBottom: 100 },
  sectionTitle: {
    fontFamily: 'CormorantGaramond_500Medium',
    fontSize: 20,
    lineHeight: 24,
    letterSpacing: 0.4,
    fontWeight: '500',
    color: colors.textPrimary,
    marginBottom: 12,
    marginTop: 4,
  },
  wraps: { flexWrap: 'wrap', rowGap: 0 },
  wholeRow: { flexBasis: '100%' },
  // Calorie card
  calorieCard: {
    ...cardOf(colors), padding: 20, marginTop: 12, marginBottom: 12, alignItems: 'center',
  },
  calorieMain: { flexDirection: 'row', alignItems: 'baseline', gap: 4, marginBottom: 12 },
  calorieValue: {
    fontFamily: 'CormorantGaramond_400Regular',
    fontSize: 44,
    lineHeight: 53,
    letterSpacing: 0.4,
    fontWeight: '400',
    color: colors.textPrimary,
  },
  calorieTarget: { fontSize: 16, color: colors.textSecondary },
  caloriePctBg: { width: '100%', height: 6, borderRadius: radius.chip, backgroundColor: BAR.track },
  caloriePctFill: { height: '100%', borderRadius: radius.chip, backgroundColor: BAR.fill },
  caloriePctText: { fontSize: 12, color: colors.textMuted, marginTop: 6 },
  // Macro cards
  macroGrid: { flexDirection: 'row', gap: 10, marginBottom: 20 },
  macroCard: { flex: 1, ...cardOf(colors), padding: 14, alignItems: 'center', gap: 4 },
  macroCardValue: {
    fontFamily: 'CormorantGaramond_500Medium',
    fontSize: 22,
    lineHeight: 27,
    letterSpacing: 0.4,
    fontWeight: '500',
    color: colors.primary,
  },
  macroCardLabel: { fontFamily: 'Inter_400Regular', fontSize: 13, color: colors.textMuted },
  macroBarBg: { width: '100%', height: 6, borderRadius: radius.chip, backgroundColor: BAR.track, marginTop: 4 },
  macroBarFill: { height: '100%', borderRadius: radius.chip, backgroundColor: BAR.fill },
  macroCardTarget: { fontSize: 12, color: colors.textMuted },
  // Profile
  profileGrid: { ...cardOf(colors), padding: 16, gap: 12, marginBottom: 20 },
  profileRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 16 },
  profileLabel: { fontFamily: 'Inter_400Regular', fontSize: 14, color: colors.textSecondary },
  profileValue: { flexShrink: 1, fontFamily: 'Inter_500Medium', fontSize: 14, fontWeight: '500', color: colors.textPrimary, textAlign: 'right' },
  // Coach actions: outlined, in normal letters
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  actionPill: {
    flexGrow: 1,
    flexBasis: '40%',
    minHeight: layout.touchMin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: 'transparent',
  },
  actionPillText: {
    flexShrink: 1,
    textAlign: 'center',
    fontFamily: 'Inter_500Medium',
    fontSize: 14,
    fontWeight: '500',
    color: colors.primary,
  },
  // NUDGE-GATE-M: the chat's closed line under the actions, in Send nudge's place (as m#933's peek draws it).
  nudgeClosedLine: { marginBottom: 12, borderRadius: radius.button },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    backgroundColor: colors.success + '18',
    borderRadius: radius.card,
    marginBottom: 12,
  },
  successBannerText: { fontFamily: 'Inter_500Medium', fontSize: 13, fontWeight: '500', color: colors.success },
  nudgeModalOverlay: { flex: 1, backgroundColor: 'rgba(26,26,24,0.5)', justifyContent: 'center', alignItems: 'center' },
  nudgeModalContent: { width: '85%', flexShrink: 1, backgroundColor: colors.background, borderRadius: radius.card, padding: 24 },
  nudgeModalTitle: {
    fontFamily: 'CormorantGaramond_500Medium',
    fontSize: 22,
    lineHeight: 27,
    letterSpacing: 0.4,
    fontWeight: '500',
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: 6,
  },
  nudgeModalDesc: { fontFamily: 'Inter_400Regular', fontSize: 13, color: colors.textSecondary, textAlign: 'center', marginBottom: 16, lineHeight: 18 },
  nudgeBody: { flexGrow: 0, flexShrink: 1 },
  nudgeSentences: { gap: 8 },
  nudgeSentence: {
    minHeight: layout.touchMin, flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 12, paddingHorizontal: 14, borderRadius: radius.input, borderWidth: 1, borderColor: colors.border,
  },
  nudgeSentenceOn: { borderColor: colors.primary, backgroundColor: colors.primaryPale + '99' },
  nudgeSentenceText: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 21, color: colors.textPrimary },
  nudgeMark: { width: 22, height: 22, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center' }, // its place is kept, so no sentence breaks anew
  nudgeMarkOn: { backgroundColor: colors.primary },
  nudgeLink: { alignSelf: 'flex-start', minHeight: layout.touchMin, justifyContent: 'center', marginTop: 4 },
  nudgeLinkText: { fontFamily: 'Inter_500Medium', fontSize: 15, lineHeight: 21, color: colors.primary, textDecorationLine: 'underline' },
  nudgeInput: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.input,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: colors.textPrimary,
  },
  nudgeInputMulti: { minHeight: 90, maxHeight: 120, textAlignVertical: 'top' }, // long text scrolls inside the field
  nudgeErrorText: { color: colors.error, fontSize: 13, marginTop: 10, textAlign: 'center' },
  nudgeButtons: { flexDirection: 'row', gap: 12, marginTop: 12 },
  nudgeCancelBtn: { flex: 1, minHeight: 44, justifyContent: 'center', paddingVertical: 12, borderRadius: radius.button, backgroundColor: colors.surfaceElevated, alignItems: 'center' },
  nudgeCancelText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 15,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  nudgeSendBtn: { flex: 1, minHeight: 44, justifyContent: 'center', paddingVertical: 12, borderRadius: radius.button, backgroundColor: colors.primary, alignItems: 'center' },
  nudgeSendText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 15,
    fontWeight: '500',
    color: colors.textOnPrimary,
  },
  // Logs
  // A meal stands in the card of its day, under a line.
  logItem: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingVertical: 12 },
  logHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  logMeal: { fontFamily: 'Inter_400Regular', fontSize: 13, color: colors.textMuted },
  logCalories: { fontFamily: 'Inter_500Medium', fontSize: 14, fontWeight: '500', color: colors.textPrimary },
  logFood: { fontFamily: 'Inter_500Medium', fontSize: 16, fontWeight: '500', color: colors.textPrimary, marginBottom: 4 },
  logMacros: { fontFamily: 'Inter_400Regular', fontSize: 13, color: colors.textSecondary },
  // Workouts
  sessionCard: { backgroundColor: colors.surface, borderRadius: radius.card, padding: 16, marginBottom: 10 },
  sessionTop: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 10 },
  sessionName: {
    fontFamily: 'CormorantGaramond_500Medium',
    fontSize: 20,
    lineHeight: 24,
    letterSpacing: 0.4,
    fontWeight: '500',
    color: colors.textPrimary,
  },
  sessionDate: { fontFamily: 'Inter_400Regular', fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  completedBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  completedText: { fontFamily: 'Inter_500Medium', fontSize: 12, fontWeight: '500', color: colors.success },
  sessionStats: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  sessionStat: {
    flex: 1, backgroundColor: colors.background, borderRadius: radius.card, padding: 10, alignItems: 'center',
  },
  sessionStatValue: {
    fontFamily: 'CormorantGaramond_500Medium',
    fontSize: 20,
    lineHeight: 24,
    letterSpacing: 0.4,
    fontWeight: '500',
    color: colors.textPrimary,
  },
  sessionStatLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 10,
    fontWeight: '500',
    letterSpacing: 1.5,
    color: colors.textMuted,
    marginTop: 2,
    textTransform: 'uppercase',
  },
  sessionExercises: { fontFamily: 'Inter_400Regular', fontSize: 12, color: colors.textMuted },
  // Progress
  progressStatsRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  progressStat: { flex: 1, ...cardOf(colors), padding: 14, alignItems: 'center', gap: 4 },
  progressStatValue: {
    fontFamily: 'CormorantGaramond_400Regular',
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: 0.4,
    fontWeight: '400',
    color: colors.textPrimary,
  },
  progressStatLabel: { fontFamily: 'Inter_400Regular', fontSize: 13, color: colors.textMuted },
  weighIns: { ...cardOf(colors), paddingHorizontal: 16 },
  weighIn: { paddingVertical: 14 },
  weighInLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  weighInTop: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 },
  weighInDay: { fontFamily: 'Inter_400Regular', fontSize: 14, color: colors.textSecondary },
  // Empty
  emptyCard: { ...cardOf(colors), padding: 32, alignItems: 'center', gap: 8 },
  emptyText: { color: colors.textMuted, fontSize: 14, textAlign: 'center' },
  foodReviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    marginBottom: 8,
  },
  foodReviewChips: { flexDirection: 'row', gap: 6 },
  foodReviewChip: {
    minWidth: layout.touchMin,
    minHeight: layout.touchMin,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: radius.chip,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  foodReviewChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  foodReviewChipText: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
  foodReviewChipTextActive: { color: colors.textOnPrimary },
  foodReviewDayCard: { ...cardOf(colors), padding: 16, marginBottom: 12 },
  foodReviewDayHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  foodReviewDayDate: { fontSize: 13, fontWeight: '600', color: colors.textPrimary },
  foodReviewDayTotal: { fontSize: 12, fontWeight: '600', color: colors.primary },
  });

export type ClientDetailStyles = ReturnType<typeof makeStyles>;
