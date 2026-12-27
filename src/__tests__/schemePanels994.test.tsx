/**
 * The scheme's panels and success messages (203-D40 option 1, owner #203-E91: "into the scheme").
 *
 * On the light theme no panel and no success message is filled or outlined in a pale green. Every panel is the one
 * shared cream card (colors.cream with a 3 pt colors.forest left edge); every success message is the one shared forest
 * bar (colors.forest with lightTokens.textOnAccent words and icon). This file holds:
 *   1. the two shared definitions and the family tokens, which keep their values (their other readers are not panels);
 *   2. the members: the shared pieces mounted as the app mounts them, and one row per member for what its style reads;
 *   3. a census of every pale green family name and value under src/ outside tests: a use that is not in the table
 *      below, with its role, fails here, so a new pale green panel cannot arrive unseen;
 *   4. the text and ground pairs measured on the white page (WHITE-PAGE-M), each against its ratio on the sand page before it.
 */

import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';

import { Colors } from '../constants/colors';
import {
  brand, colors, darkTokens, forestPop, gold, lightTokens, neutral, schemeBar, schemeCard, schemeCardOutline, semantic,
} from '../theme/tokens';
import { CoachNote } from '../screens/client/learn/CourseParts';
import CompletionToast from '../components/community/CompletionToast';
import AutosaveStatusPill from '../components/workout/AutosaveStatusPill';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const SRC = path.resolve(__dirname, '..');
const read = (relative: string): string => fs.readFileSync(path.join(SRC, relative), 'utf8');

const PAGE = '#FFFDF8';
const CREAM = '#F1E8D5';
const FOREST = '#2C4A36';
const LIGHT_WORDS = '#FBF7F0';
// The pale green family, by value.
const SAGE = '#E0EBE4';
const SAGE_LINE = '#C9D8CD';
const PALE = '#D6E4DA';
const FAMILY_VALUES = [SAGE, SAGE_LINE, PALE];

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

type Node = { props: Record<string, unknown>; parent: Node | null };
const flat = (node: Node): Record<string, unknown> =>
  (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>;

/** The nearest ancestor (or the node itself) that paints a fill. */
function filled(node: Node): Record<string, unknown> {
  for (let at: Node | null = node; at; at = at.parent) {
    const style = flat(at);
    if (typeof style.backgroundColor === 'string') return style;
  }
  throw new Error('no filled ancestor');
}

type Tree = { props: Record<string, unknown>; children?: ReadonlyArray<unknown> };

/** Every node of a rendered tree that the test picks. */
function all(node: Tree, pick: (at: Tree) => boolean, out: Tree[] = []): Tree[] {
  if (pick(node)) out.push(node);
  for (const child of node.children ?? []) {
    if (typeof child === 'object' && child !== null) all(child as Tree, pick, out);
  }
  return out;
}

function holdsNoFamilyValue(style: Record<string, unknown>): void {
  for (const value of Object.values(style)) {
    if (typeof value === 'string') expect(FAMILY_VALUES).not.toContain(value.toUpperCase());
  }
}

describe('the shared definitions (203-D40 option 1)', () => {
  it('the cream card is cream with a 3 pt forest left edge, from existing tokens', () => {
    expect(schemeCard).toEqual({ backgroundColor: CREAM, borderLeftWidth: 3, borderLeftColor: FOREST });
    expect(schemeCard.backgroundColor).toBe(colors.cream);
    expect(schemeCard.borderLeftColor).toBe(colors.forest);
  });

  it("a panel's own outline is the theme's border colour on the other three sides, never the left", () => {
    expect(schemeCardOutline).toEqual({
      borderTopColor: lightTokens.border, borderRightColor: lightTokens.border, borderBottomColor: lightTokens.border,
    });
  });

  it('the forest bar is forest with the light words token', () => {
    expect(schemeBar).toEqual({ fill: FOREST, text: LIGHT_WORDS, border: FOREST });
    expect(schemeBar.fill).toBe(colors.forest);
    expect(schemeBar.text).toBe(lightTokens.textOnAccent);
  });

  it('the pale green family keeps its values: its other readers are state tints, chips, discs, tracks and hairlines', () => {
    expect(semantic.success.bg).toBe(SAGE);
    expect(lightTokens.surface.sage).toBe(SAGE);
    expect(lightTokens.surface.sageLine).toBe(SAGE_LINE);
    expect(forestPop.sage).toBe(SAGE);
    expect(forestPop.sageLine).toBe(SAGE_LINE);
    expect(brand[50]).toBe(PALE);
    expect(Colors.primaryPale).toBe(PALE);
    expect(Colors.feedbackSuccessBg).toBe(SAGE);
    expect(semantic.success.fg).toBe('#1C3023');
    expect(semantic.success.border).toBe('#6E9479');
    expect(semantic.success.icon).toBe('#2C4A36');
  });

  it('the dark theme is unchanged', () => {
    expect(darkTokens.surface.sage).toBe('#17211A');
    expect(darkTokens.surface.sageLine).toBe('#2A3A2F');
  });
});

describe('members mounted as the app mounts them', () => {
  // CourseWeekScreen and CourseLessonScreen both mount this one piece (rows below hold the two mounts).
  it("the coach's note is the cream card with its outline in the border colour", async () => {
    const view = await render(<CoachNote from="From Sam" text="Take the stairs this week." testID="note" />);
    const style = flat(view.getByTestId('note') as unknown as Node);
    expect(style).toMatchObject(schemeCard);
    expect(style).toMatchObject(schemeCardOutline);
    expect(style.borderColor).toBeUndefined();
    expect(style.borderWidth).toBe(StyleSheet.hairlineWidth);
    holdsNoFamilyValue(style);
  });

  it('the completion toast is the forest bar with light words', async () => {
    const view = await render(<CompletionToast state={{ message: 'Cohort created.', key: 1 }} testID="toast" />);
    const style = flat((await view.findByTestId('toast')) as unknown as Node);
    expect(style.backgroundColor).toBe(schemeBar.fill);
    expect(style.borderColor).toBe(schemeBar.border);
    expect(flat(view.getByText('Cohort created.') as unknown as Node).color).toBe(schemeBar.text);
    holdsNoFamilyValue(style);
    expect(contrast(schemeBar.text, schemeBar.fill)).toBeGreaterThanOrEqual(9.18);
  });

  it("the autosave pill's saved state is the forest bar with light words and icon", async () => {
    const view = await render(<AutosaveStatusPill status="saved" lastSavedAt={Date.now()} testID="pill" />);
    const words = view.getByText(/Saved/) as unknown as Node;
    expect(flat(words).color).toBe(schemeBar.text);
    const pill = filled(words);
    expect(pill.backgroundColor).toBe(schemeBar.fill);
    expect(pill.borderColor).toBe(schemeBar.border);
    holdsNoFamilyValue(pill);
    // Every word and icon colour drawn inside the pill is the light words token: nothing keeps the success green.
    const drawn = all(view.container as unknown as Tree, () => true)
      .map((node) => node.props.color ?? (StyleSheet.flatten(node.props.style as never) as { color?: unknown } | undefined)?.color)
      .filter((value): value is string => typeof value === 'string');
    expect(drawn.length).toBeGreaterThan(0);
    for (const value of drawn) expect(value).toBe(schemeBar.text);
  });

  // The other states are not success messages: they read the tokens they read on main.
  it.each([
    ['saving', {}, /Saving/, (): string => lightTokens.textMuted, (): string => lightTokens.bgSurface],
    ['syncing', {}, /Syncing latest version/, (): string => semantic.info.fg, (): string => semantic.info.bg],
    ['offline', {}, /Offline — saved on device, will sync/, (): string => semantic.warning.fg, (): string => semantic.warning.bg],
    ['offline', { mirrorDegraded: true }, /Unable to save on this device/, (): string => semantic.warning.fg, (): string => semantic.warning.bg],
    ['offline', { refused: true }, /Not saved — no edit access/, (): string => semantic.warning.fg, (): string => semantic.warning.bg],
    ['conflict', {}, /Edited elsewhere — tap to refresh/, (): string => semantic.warning.fg, (): string => semantic.warning.bg],
  ] as const)('the pill in %s %j is unchanged', async (status, extra, label, fg, bg) => {
    const view = await render(<AutosaveStatusPill status={status} lastSavedAt={null} onPress={() => undefined} {...extra} />);
    const words = view.getByText(label) as unknown as Node;
    expect(flat(words).color).toBe(fg());
    expect(filled(words).backgroundColor).toBe(bg());
    expect(filled(words).backgroundColor).not.toBe(schemeBar.fill);
  });
});

// One row per member: the file, the text its style holds at the member, and what must not be there any more.
// "holds" is the member's own line as the app draws it; the census below proves no family name is left in the file
// beyond the uses its row names.
const MEMBERS: ReadonlyArray<readonly [string, string, string, string]> = [
  ['the coach note on a course week and lesson', 'screens/client/learn/CourseParts.tsx', '[styles.note, schemeCardOutline, schemeCard]', 'PANEL'],
  ['a course week mounts that note', 'screens/client/learn/CourseWeekScreen.tsx', '<CoachNote', 'PANEL'],
  ['a course lesson mounts that note', 'screens/client/learn/CourseLessonScreen.tsx', '<CoachNote', 'PANEL'],
  ['the coach note on Train and on the assignment page', 'screens/client/train/CoachNoteCard.tsx', '[s.card, schemeCard]} testID="train-coach-note"', 'PANEL'],
  ['the "coach changed this" row on Train', 'screens/client/train/TrainToday.tsx', 'changed && [s.changed, schemeCard]', 'PANEL'],
  ['the "coach changed this" row on the assignment page', 'screens/client/WorkoutAssignmentDetailScreen.tsx', 'changed && [styles.changed, schemeCard]', 'PANEL'],
  ['the macros note', 'screens/client/ClientMacrosScreen.tsx', '[styles.note, schemeCard]} testID="macros-note"', 'PANEL'],
  ['the Learn guidelines card', 'screens/client/learn/LearnScreen.tsx', 'card: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, ...schemeCardOutline, ...schemeCard,', 'PANEL'],
  ['the You coach card', 'screens/client/YouScreen.tsx', 'card: { ...schemeCard, borderRadius: radius.card, padding: 20 }', 'PANEL'],
  ['the week summary', 'screens/client/progress/WeekInReviewScreen.tsx', '[s.summary, schemeCard,', 'PANEL'],
  ['the training tile', 'screens/client/progress/ProgressV2.tsx', '[tile, schemeCard]} testID="progress-training"', 'PANEL'],
  ['the meal builder first card', 'screens/coach/meals/mealUi.tsx', '[s.card, schemeCard]', 'PANEL'],
  ['the meal plan note card', 'screens/coach/meals/DayPlanBuilderScreen.tsx', '[ms.card, styles.noteCard, schemeCard]', 'PANEL'],
  ['the history edit exercise card', 'screens/client/WorkoutHistoryEditScreen.tsx', 'borderWidth: 1, borderBottomWidth: 1, ...schemeCardOutline, ...schemeCard,', 'PANEL'],
  ['the card of a workout with no exercise', 'screens/coach/CoachWorkoutBuilderScreen.tsx', '[styles.card, schemeCardOutline, schemeCard]', 'PANEL'],
  ['the Direct messages entry row', 'screens/community/coach-dm/CoachDmEntryRow.tsx', 'borderRadius: radius.lg, ...schemeCard }', 'PANEL'],
  // D10-BUILD-COMMUNITY (R5): the Studio band behind Direct messages, a selected kind or visibility card and a picked package row.
  ['the Direct messages band on the S v2 Home', 'screens/community/coach-dm/CoachDmEntryRow.tsx', 'style={band ? [styles.card, styles.band] : styles.card}', 'PANEL'],
  // COACH-SPACE-ACCESS-M: the total line on Pick packages and a space's current choice on Who has access.
  ['the current choice on Who has access', 'screens/community/CoachSpaceAccessScreen.tsx', 'style={[s.choice, schemeCard]}', 'PANEL'],
  ['the card of the exercise in progress', 'screens/client/active-workout/ExerciseCard.tsx', 'borderWidth: 1,\n    ...schemeCardOutline,\n    ...schemeCard,', 'PANEL'],
  // MERGEUP-994 (operator ruling, Almalfi): the two panels main added after this PR's base (m#986, m#989).
  ['the Since week 1 tile on an exercise\'s history', 'screens/client/workouts/exerciseHistoryStyleC.tsx', '[s.tile, schemeCard]} testID="exercise-history-since"', 'PANEL'],
  ["the client's check-in box on Roman's draft sheet", 'screens/coach/client-detail/CheckInDraftSheet.tsx', '...(light ? schemeCard : { backgroundColor: sem.bgSurface })', 'PANEL'],
  // MERGEUP-945 (operator ruling, Almalfi): part 4's coach-only band ("Only your coach posts here.") is a panel.
  ['the coach-only band in a space chat', 'screens/community/CommunitySpaceChatScreen.tsx', 'borderTopWidth: 1, ...schemeCardOutline, ...schemeCard,', 'PANEL'],
  // COACH-PUBLIC-SPACE-M: v4's second card ("Members see first names only.") is a panel (C6CHAT-S-V2 drew it on sage).
  ['the completion toast', 'components/community/CompletionToast.tsx', 'backgroundColor: schemeBar.fill,', 'SUCCESS MESSAGE'],
  ['the completion toast words', 'components/community/CompletionToast.tsx', '{ color: schemeBar.text }', 'SUCCESS MESSAGE'],
  ['the saved state of the autosave pill', 'components/workout/AutosaveStatusPill.tsx', "icon: 'checkmark-circle-outline',\n          fg: schemeBar.text,\n          bg: schemeBar.fill,\n          border: schemeBar.border,", 'SUCCESS MESSAGE'],
];

// The six screens that mount the toast, and the one that mounts the pill: none passes a colour of its own.
const TOAST_MOUNTS = [
  'screens/community/CoachCommunityCohortDetailScreen.tsx',
  'screens/community/CoachCommunityCohortsScreen.tsx',
  'screens/community/CoachCommunityEventsScreen.tsx',
  'screens/community/CoachCommunityInboxScreen.tsx',
  'screens/community/CoachCommunityModerationScreen.tsx',
  'screens/community/CommunityEventDetailScreen.tsx',
];

describe('every member reads the shared definition', () => {
  it.each(MEMBERS)('%s (%s)', (_what, file, holds) => {
    expect(read(file)).toContain(holds);
  });

  it.each(TOAST_MOUNTS)('%s mounts the toast with no colour of its own', (file) => {
    const mounts = read(file).match(/<CompletionToast[^>]*>/g) ?? [];
    expect(mounts.length).toBe(1);
    expect(mounts[0]).not.toMatch(/style|color|Color/);
  });

  it('the workout builder mounts the pill with no colour of its own', () => {
    const mounts = read('components/coach/workout-builder/BuilderTop.tsx').match(/<AutosaveStatusPill\b[^>]*>/g) ?? [];
    expect(mounts.length).toBe(1);
    expect(mounts[0]).not.toMatch(/style|color|Color/);
  });

  it('no member carries its own edge width or the family in its own line', () => {
    for (const [, file, holds] of MEMBERS) {
      expect(holds).not.toMatch(/sage|success\.bg|primaryPale|borderLeftWidth: 3/);
      expect(read(file)).not.toMatch(/borderLeftColor: (sc|t)\.data\.forest/);
    }
  });
});

// ─── The census ──────────────────────────────────────────────────────────────
// Every line under src/ outside tests that names the family, by token, alias or value. [file, lines, role].
// A member has no line here: it reads the shared definition. Roles left pale green are not panels (v1.1, #203-E56).
const FAMILY = new RegExp(
  [
    'success\\.bg', 'successBg', 'feedbackSuccessBg', '(^|[^A-Za-z])sage([^A-Za-z]|$)',
    '(^|[^A-Za-z])sageLine([^A-Za-z]|$)', 'brand\\[50\\]', 'primaryPale',
    ['e0', 'eb', 'e4'].join(''), ['c9', 'd8', 'cd'].join(''), ['d6', 'e4', 'da'].join(''),
    'rgba?\\(\\s*224[,\\s]+235[,\\s]+228', 'rgba?\\(\\s*201[,\\s]+216[,\\s]+205', 'rgba?\\(\\s*214[,\\s]+228[,\\s]+218',
  ].join('|'),
  'i',
);

const CENSUS: ReadonlyArray<readonly [string, number, string]> = [
  ['components/FoodImage.tsx', 1, 'image placeholder'],
  ['components/NotificationRow.tsx', 1, 'icon circle'],
  ['components/anticipation/CountdownTile.tsx', 1, 'not mounted by any screen'],
  ['components/coach/CoachAiSection.tsx', 3, 'button, button, and the "draft is ready" banner (could not place: the operator rules)'],
  ['components/coach/ai-budget/AIBudgetTutorialModal.tsx', 1, 'icon circle'],
  ['components/coach/workout-builder/StepperField.tsx', 1, 'hairline between the stepper lines'],
  ['components/coach/workout-builder/drawnPanel.ts', 2, '#203-E194, D104: the builder as drawn'],
  ['components/community/ComposerInput.tsx', 7, 'hairline on a white field, the Send disc (a control), comment'],
  ['components/community/DmCoachCard.tsx', 2, 'avatar tile letter (on the forest tile), comment'],
  ['components/community/DmRow.tsx', 4, 'hairline, avatar tile, comment'],
  ['components/community/MessageBubble.tsx', 4, 'hairline on a white bubble, comment'],
  ['components/community/SpaceTree.tsx', 1, 'chip'],
  ['components/community/ClassroomEmptyState.tsx', 2, 'icon tile, hairline on a white card'],
  ['components/community/LessonCard.tsx', 2, 'icon tile, hairline on a white card'],
  ['components/community/LessonReleaseLockBadge.tsx', 1, 'chip (a lesson that opens later)'],
  ['components/community/CommunityStates.tsx', 3, 'skeleton (the three still rows), hairline on a white card, icon tile (what did not load)'],
  ['components/community/ThreadHeader.tsx', 2, 'avatar tile, comment'],
  ['components/community/coach/PublicInviteSheet.tsx', 4, 'sheet grab, hairline on a white field (the link), skeleton, hairline (the rule above Reset link)'],
  ['components/community/space-chat/SpaceInfoSheet.tsx', 1, 'sheet grab (m#944, Space info)'],
  ['components/community/space-chat/SpaceMessageSheet.tsx', 1, 'sheet grab'],
  ['components/community/space-chat/SpaceChatPlus.tsx', 1, 'sheet grab (SC-M4, Add to your message)'],
  ['components/log/FoodDayView.tsx', 1, 'icon circle'],
  ['components/messaging/ConversationClosed.tsx', 2, 'hairline, comment'],
  ['components/messaging/MessageActionSheet.tsx', 2, 'sheet grab, comment'],
  ['components/renewal/HouseMasthead.tsx', 2, 'hairline on a white card'],
  ['components/roman/CompetencePill.tsx', 1, 'comment'],
  ['components/trust/SignoffStatusChip.tsx', 2, 'chip'],
  ['components/trust/TrustCueRow.tsx', 1, 'chip'],
  ['constants/colors.ts', 2, 'token'],
  ['constants/theme.ts', 1, 'secondary button'],
  ['screens/client/BrandedCheckoutWebViewScreen.tsx', 3, 'skeleton'],
  ['screens/client/CoachGuidelinesScreen.tsx', 2, 'remapped to the page colour: not a pale green on screen'],
  ['screens/client/HouseCoachConfirmScreen.tsx', 2, 'hairline, step dot'],
  ['screens/client/HouseCoachScreen.tsx', 4, 'hairline on a white card, step dot'],
  ['screens/client/HousePackageScreen.tsx', 1, 'hairline'],
  ['screens/client/PrepGuideScreen.tsx', 2, 'remapped to the page colour: not a pale green on screen'],
  ['screens/client/WorkoutHistoryEditScreen.tsx', 4, 'hairline on a white field'],
  ['screens/client/YouScreen.tsx', 2, 'hairline on a white card'],
  ['screens/client/active-workout/WorkoutSummaryC5.tsx', 1, 'icon tile'],
  ['screens/client/active-workout/styles.ts', 1, 'state tint (a completed set row)'],
  ['screens/client/habits/ring/HabitsRing.tsx', 5, 'hairline on a white card, state tint (a done habit tile)'],
  ['screens/client/wearables/components/FreshnessChip.tsx', 1, 'chip'],
  ['screens/client/wearables/healthStyleC.tsx', 1, 'icon tile (a device\'s letter)'],
  ['screens/client/wearables/recoveryTestColors.ts', 1, 'test colours, not drawn by the app'],
  ['screens/coach/CoachBillingScreen.tsx', 1, 'chip'],
  ['screens/coach/CoachHomeScreen.tsx', 5, 'icon circle, button'],
  ['screens/coach/CoachInvitesScreen.tsx', 1, 'icon circle (the send again, link and revoke signs of a row)'],
  ['screens/coach/InviteCodeRedeemersScreen.tsx', 1, "icon circle (a client's letters)"],
  ['screens/coach/InviteCodesScreen.tsx', 1, 'button'],
  ['screens/coach/brief/CoachBriefListScreen.tsx', 1, 'hairline'],
  ['screens/coach/calendar/DayPage.tsx', 1, 'hairline (the outline of an open field, no fill)'],
  ['screens/coach/calendar/MonthPage.tsx', 1, 'chip (the pill of a day with one or two sessions, sheet 42)'],
  ['screens/coach/calendar/RequestCard.tsx', 1, "icon circle (the round with the client's first letter)"],
  ['screens/coach/client-detail/WeeklySummaryTab.tsx', 1, 'chip'],
  ['screens/coach/client-detail/styles.ts', 4, 'button, progress track'],
  ['screens/coach/cross-pillar/CrossPillarClientDetailScreen.tsx', 1, 'state tint (the selected tab)'],
  ['screens/coach/cross-pillar/CrossPillarClientsListScreen.tsx', 1, 'state tint (the selected filter chip)'],
  ['screens/coach/lookup/ClientLookupScreen.tsx', 1, 'hairline (the edge of a white initials round)'],
  ['screens/coach/lookup/ClientPeekSheet.tsx', 4, 'hairline, comment'],
  ['screens/coach/payments/CoachPackageSubscribersScreen.tsx', 1, 'chip'],
  ['screens/coach/payments/CoachPackagesListScreen.tsx', 1, 'chip'],
  ['screens/coach/programs/CopyWeekSheet.tsx', 1, 'state tint (the chosen answer), as drawn on sheet 43'],
  ['screens/coach/programs/ProgramAssignScreen.tsx', 3, 'avatar tile, comment'],
  ['screens/coach/programs/ProgramEditorScreen.tsx', 1, 'the quiet line after a copy, as drawn on sheet 43 (approved 12-24)'],
  ['screens/coach/programs/ProgramsLibraryScreen.tsx', 1, 'icon tile (the disc of a saved workout)'],
  ['screens/coach/several/PeopleRows.tsx', 1, 'hairline (the edge of a white initials round)'],
  ['screens/coach/several/SelectClientsScreen.tsx', 1, 'hairline (the edge of a white initials round)'],
  ['screens/community/CoachEditLayoutScreen.tsx', 5, 'hairline (over the foot), sheet grab, skeleton, icon tile (the failed read)'],
  ['screens/community/CoachMoveSheet.tsx', 3, 'sheet grab, the one line on visibility as drawn (l3, order of 12-27), comment'],
