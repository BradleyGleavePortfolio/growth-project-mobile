/**
 * TESTS-STEADY-2-M: a test that waits a fixed few milliseconds and then looks is red on a slow machine though the page is right. The
 * query library tells a page of an answer by a timer of its own, and a page may ask again because of what it was told. `drawn` and
 * `allAnswered` of src/testSupport/answers.ts wait for that and count no time; `findBy` and `waitFor` wait for what the case looks at.
 *
 * The case names every test file with the real query library and a wait of at most 50 ms, also one that plays the date or a clock of its
 * own for some cases: the other waits there are real (TESTS-STEADY-3-M). LEFT are the files that had one on 12-27 and 12-28, with those of
 * the pull requests that were open then: a file is taken off when it is mended, and none is added.
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '../..');

const filesOf = (at: string): string[] => fs.readdirSync(path.join(ROOT, at), { withFileTypes: true })
  .flatMap((d) => (d.isDirectory() ? filesOf(`${at}/${d.name}`) : [`${at}/${d.name}`]));
/** `new Promise((done) => setTimeout(done, 5))`, in any spelling of it; the length is a number, a name, or left out. */
const SLEEP = /new Promise(?:<[^>]*>)?\(\s*\(?(\w+)\)?\s*=>\s*\{?\s*setTimeout\(\s*\1\s*(?:,\s*(\w+)\s*)?\)/g;
/** What a played server does: an answer that comes late is no wait of the test, these tests need more of them. */
const PLAYED = /(?:\bjest\.fn|\.mock\w+)\(/g;
/** Where the bracket that is open at `from` closes; one inside a string does not count. 0: it never does. */
const closes = (text: string, from: number) => {
  let open = 1;
  for (const part of text.slice(from).matchAll(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|\\.|[()]/g)) {
    if (part[0] === '(') open += 1;
    if (part[0] === ')') open -= 1;
    if (!open) return from + part.index + 1;
  }
  return 0;
};
/** The text without those calls. Only the call goes, up to its own bracket: a wait behind it on the same line is the test's. */
const ownPart = (text: string) => {
  let [own, at] = ['', 0];
  for (const call of text.matchAll(PLAYED)) {
    const end = call.index < at ? 0 : closes(text, call.index + call[0].length); // one inside a call that is gone already
    if (end) [own, at] = [own + text.slice(at, call.index), end];
  }
  return own + text.slice(at);
};
const short = (ms?: string) => ms !== undefined && Number(ms.replace(/_/g, '')) <= 50;
const waitsShort = (text: string) => [...text.matchAll(SLEEP)].some(([, , ms = '0']) => {
  if (/^\d/.test(ms)) return short(ms);
  // The helper that is told how long, `const wait = (ms = 20) => ...`: its usual length, and each `wait(5)`.
  const [, helper, usual] = new RegExp(`(\\w+) = (?:async )?\\(${ms}(?:: number)?(?: = (\\w+))?\\)`).exec(text) ?? [];
  return short(usual) || [...text.matchAll(new RegExp(`\\b${helper}\\((\\d\\w*)\\)`, 'g'))].some((call) => short(call[1]));
});

/** In a pull request that is open (#1064, #1361): these may stand on LEFT with the wait or without it. */
const EITHER = /\/(CSLLayers|lineWalk\.nav)\.test\.tsx$/;

it('no new test file waits a fixed few milliseconds for an answer', () => {
  const tests = filesOf('src').filter((file) => /\.test\.[jt]sx?$/.test(file) && !__filename.endsWith(file));
  const found = tests.filter((file) => {
    const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
    return /queryClient\b/i.test(text) && !/jest\.mock\(\s*['"]@tanstack\/react-query/.test(text) && waitsShort(ownPart(text));
  });
  expect({ 'wait with src/testSupport/answers.ts': found.filter((file) => !LEFT.includes(file)) }).toEqual({ 'wait with src/testSupport/answers.ts': [] });
  expect({ 'mended, take it off LEFT': LEFT.filter((file) => tests.includes(file) && !found.includes(file) && !EITHER.test(file)) }).toEqual({ 'mended, take it off LEFT': [] });
  expect(tests.length).toBeGreaterThan(1000); // it did look
});

it('a late answer of a played server is no wait of the test, and a wait behind that call is one', () => {
  const wait = 'await act(async () => { await new Promise((done) => setTimeout(done, 5)); });';
  const late = '() => new Promise((done) => setTimeout(done, 5))';
  const lines = [`mockGet.mockImplementation(${late});`, `const mockGet = jest.fn(\n  ${late},\n);`,
    `mockGet.mockResolvedValue('here'); ${wait}`, `mockGet.mockRejectedValue(new Error('no signal :(')); ${wait}`];
  expect(lines.map((line) => waitsShort(ownPart(line)))).toEqual([false, false, true, true]);
});

const LEFT = `
src/__tests__/ageRecordTwoPeople.test.tsx
src/__tests__/blockMyCoach.test.tsx
src/__tests__/boardSettingsLostAnswer.test.tsx
src/__tests__/clientDayM.home.test.tsx
src/__tests__/clientDayM.train.test.tsx
src/__tests__/coachFirstDay.test.tsx
src/__tests__/crisisTextM.table.test.tsx
src/__tests__/crisisTextSpaceM.table.test.tsx
src/__tests__/fr917r4MonthCover.screen.test.tsx
src/__tests__/hapticsByRole.test.tsx
src/__tests__/keyboardPages.test.tsx
src/__tests__/leaderboardSettingsLostAnswer.test.tsx
src/__tests__/ls917r4MonthPagingRetry.screen.test.tsx
src/__tests__/memberContentAccess.composers.test.tsx
src/__tests__/nameAskGoesOn.test.tsx
src/__tests__/profileCache.signInSetup.test.tsx
src/__tests__/profileOpenedAgain.test.tsx
src/__tests__/profileSaveTwoPeople.test.tsx
src/__tests__/reportAnyM.phoneHold.test.tsx
src/__tests__/ringsReopenedNoSignal.home.test.tsx
src/__tests__/ringsTodayM.home.test.tsx
src/__tests__/rootNavigatorAgeGate16.test.tsx
src/__tests__/rootNavigatorConsultationColdBoot.test.tsx
src/__tests__/rootNavigatorForegroundBanner.test.tsx
src/__tests__/rootNavigatorNameAsk.test.tsx
src/__tests__/savedKeyLifetimes.test.ts
src/__tests__/sendOnce.table.test.tsx
src/__tests__/signedInStaysIn.test.tsx
src/__tests__/walkMendsM.waitingLine.test.tsx
src/components/coachless/__tests__/JoinCoachBanner.test.tsx
src/components/community/__tests__/VoiceNotesSection.test.tsx
src/components/community/__tests__/learnRowHidden.test.tsx
src/components/community/public/__tests__/FIX1072.joinedList.test.tsx
src/components/community/space-chat/__tests__/CHATLOOKPeople.test.tsx
src/components/community/space-chat/__tests__/LO1076R3.B1AndroidCaretOrder.btest.test.tsx
src/components/community/space-chat/__tests__/LO1076R4.AtBeforeTag.followup.test.tsx
src/components/community/space-chat/__tests__/LS1076R1.B1PinnedCaret.btest.test.tsx
src/components/community/space-chat/__tests__/LS1076R3R.B1PhoneOrder.btest.test.tsx
src/components/community/space-chat/__tests__/MENTIONS.caret.test.tsx
src/components/community/space-chat/__tests__/MENTIONS.composer.test.tsx
src/components/community/space-chat/__tests__/MENTIONS.keystroke.test.tsx
src/components/community/space-chat/__tests__/MENTIONS.names.test.tsx
src/components/community/space-chat/__tests__/MENTIONS.screen.test.tsx
src/components/community/space-chat/__tests__/SCM4PhotoSend.test.tsx
src/components/community/space-chat/one-to-one/__tests__/OneToOneChat.test.tsx
src/components/home/__tests__/ProfileNotice.answered.test.tsx
src/components/log/__tests__/FoodDayView.photo.test.tsx
src/components/tutorial/__tests__/tutorialCards.test.tsx
src/components/workout/__tests__/FIXWRD1.tellClosedChat.test.tsx
src/hooks/__tests__/schedulingSaves.test.tsx
src/hooks/__tests__/useAIBudget.test.tsx
src/hooks/__tests__/useVoiceOutbox.accountFence.test.tsx
src/hooks/__tests__/useVoiceOutbox.transport.test.tsx
src/hooks/__tests__/useVoiceOutboxDriver.test.ts
src/hooks/useWearableConnections.disconnect.test.tsx
src/hooks/useWearableConnections.sessionEpoch.test.tsx
src/hooks/useWearableSamples.test.tsx
src/lib/__tests__/romanQuiet.test.tsx
src/navigation/__tests__/bookDoor.test.tsx
src/navigation/__tests__/coachRowChatPushM.test.tsx
src/navigation/__tests__/lineWalk.nav.test.tsx
src/navigation/__tests__/trainOneStart.nav.test.tsx
src/screens/auth/__tests__/AuthFailuresFixRound6.test.tsx
src/screens/auth/__tests__/LS1084.loginCoachAgreement.btest.test.tsx
src/screens/auth/__tests__/LoginCoachAttemptRecovery.test.tsx
src/screens/auth/__tests__/LoginGoogleCoachBoxFix1084.test.tsx
src/screens/auth/__tests__/LoginGoogleCoachBoxLO1084.test.tsx
src/screens/auth/__tests__/LoginGoogleDirect.test.tsx
src/screens/auth/__tests__/LoginGoogleGate.test.tsx
src/screens/auth/__tests__/LoginGoogleRoleStepFollowup.test.tsx
src/screens/auth/__tests__/LoginRoleChoiceGate.test.tsx
src/screens/auth/__tests__/LoginRoleGateFixRound5.test.tsx
src/screens/auth/__tests__/ProviderFailuresFixRound7.test.tsx
src/screens/auth/__tests__/RoleSelectionPaidCode.test.tsx
src/screens/auth/__tests__/RoleSelectionRetry.test.tsx
src/screens/auth/__tests__/RoleSelectionWheelEnds.test.tsx
src/screens/auth/__tests__/roleSelectionContract.test.tsx
src/screens/client/__tests__/EditProfile.birthDay.test.tsx
src/screens/client/__tests__/EditProfile.refusedOnPhone.test.tsx
src/screens/client/__tests__/EditProfile.signUpAnswers.test.tsx
src/screens/client/__tests__/EditProfile.styleC.test.tsx
src/screens/client/__tests__/EditProfile.thenProfile.test.tsx
src/screens/client/__tests__/EditProfileScreen.test.tsx
src/screens/client/__tests__/FoodDayPlanKeep.switchOn.test.tsx
src/screens/client/__tests__/GroceryOfflineKeep.test.tsx
src/screens/client/__tests__/KitchenListsHoldStill954.test.tsx
src/screens/client/__tests__/KitchenRefine201.test.tsx
src/screens/client/__tests__/LO954R2.btest.test.tsx
src/screens/client/__tests__/LogScreen.foodDayOne.ls1328.btest.test.tsx
src/screens/client/__tests__/LogScreen.planReturn.switchOn.test.tsx
src/screens/client/__tests__/LsMealPlanPageFresh.offlineRefresh.btest.test.tsx
src/screens/client/__tests__/MealPlanOfflineJoin.macrosHeldTarget.test.tsx
src/screens/client/__tests__/MealPlanOfflineJoin.noLogHeld.test.tsx
src/screens/client/__tests__/MealPlanPageFresh.foodTabWrites.test.tsx
src/screens/client/__tests__/MealPlanPageFresh.noMarkHeld.test.tsx
src/screens/client/__tests__/MealPlanPageFresh.noSignalRefresh.lo.test.tsx
src/screens/client/__tests__/MessagesInboxScreen.test.tsx
src/screens/client/__tests__/RecipesAllergyLine.LO1267.btest.test.tsx
src/screens/client/__tests__/RecipesLibrary.phone.test.tsx
src/screens/client/__tests__/RingsHomeScreen.today.test.tsx
src/screens/client/__tests__/SWEEP_KITCHEN.B1.groceryKeepsList.btest.test.tsx
src/screens/client/__tests__/ShopSwitch.test.tsx
src/screens/client/__tests__/coachChatWhite.test.tsx
src/screens/client/__tests__/groceryTwoPeople.test.tsx
src/screens/client/__tests__/mealPlanLocalDay.test.tsx
src/screens/client/active-workout/line/__tests__/lineDone.screen.test.tsx
src/screens/client/copilot/__tests__/copilotFixRound5.test.tsx
src/screens/client/foodweek/__tests__/FIXKWM2.returnReads.test.tsx
src/screens/client/foodweek/__tests__/LSKWM2.returnSpinner.btest.test.tsx
src/screens/client/habits/__tests__/HabitsRing.lo1234.btest.test.tsx
src/screens/client/habits/__tests__/ringNight.ls1234.test.tsx
src/screens/client/kitchen/__tests__/Kitchen.test.tsx
src/screens/client/learn/__tests__/learnDoor.test.tsx
src/screens/client/mealplan/__tests__/lsPlanSwapsM2.offlineRefocus.btest.test.tsx
src/screens/client/progress/__tests__/weighInFix.next.test.tsx
src/screens/client/wearables/__tests__/weighInNow.test.tsx
src/screens/coach/__tests__/ClientMessagesScreen.spaceRows.test.tsx
src/screens/coach/__tests__/builderOrderOnPhone.test.tsx
src/screens/coach/__tests__/calendarFirstStepsWhen.test.tsx
src/screens/coach/__tests__/checkInDraftM.list.test.tsx
src/screens/coach/__tests__/clientMessagesStyleC.test.tsx
src/screens/coach/__tests__/draftsAnswersM.test.tsx
src/screens/coach/__tests__/round989.draftsHead.test.tsx
src/screens/coach/__tests__/workoutBuilderAnyLine.test.tsx
src/screens/coach/__tests__/workoutBuilderOnPhone.test.tsx
src/screens/coach/client-detail/__tests__/SummaryTab.foodLimits.test.tsx
src/screens/coach/client-detail/__tests__/checkInDraftM.timeline.test.tsx
src/screens/coach/client-detail/__tests__/skippedSeen.test.tsx
src/screens/coach/client-detail/__tests__/wearableInsightLost.test.tsx
src/screens/coach/meals/__tests__/foodLimits.pages.test.tsx
src/screens/coach/meals/__tests__/useFoodBank.test.tsx
src/screens/coach/programs/__tests__/programPageStyleC.test.tsx
src/screens/coach/programs/__tests__/programsLibraryNames.test.tsx
src/screens/coach/programs/__tests__/programsLibraryStyleC.test.tsx
src/screens/coach/several/__tests__/severalGivePhone.test.tsx
src/screens/coach/several/__tests__/severalGiveUntil.test.tsx
src/screens/coach/several/__tests__/severalPhone.test.tsx
src/screens/community/__tests__/CELLayout.btestLO1318.test.tsx
src/screens/community/__tests__/CELLayout.btestLS1.test.tsx
src/screens/community/__tests__/CHATREACTIONSSpace.test.tsx
src/screens/community/__tests__/COMMUNITYCM.back.test.tsx
src/screens/community/__tests__/COMMUNITYCM.unsent.test.tsx
src/screens/community/__tests__/CSLLayers.test.tsx
src/screens/community/__tests__/CSSMSpaceSettings.test.tsx
src/screens/community/__tests__/ClientCommunityHome.test.tsx
src/screens/community/__tests__/CommunitySpaceChatScreen.test.tsx
src/screens/community/__tests__/CommunityVoiceComposerScreen.accountFence.test.tsx
src/screens/community/__tests__/CommunityVoiceNoteDetail.test.tsx
src/screens/community/__tests__/D10CCoachHome.test.tsx
src/screens/community/__tests__/DMLISTBACKM.back.test.tsx
src/screens/community/__tests__/FIX945R4SpaceStates.test.tsx
src/screens/community/__tests__/FIXDFH1.firstRender.test.tsx
src/screens/community/__tests__/LOCHM1.staysTrue.btest.test.tsx
src/screens/community/__tests__/LSCCH1.activityNumber.btest.test.tsx
src/screens/community/__tests__/LSCCH2.wheel.btest.test.tsx
src/screens/community/__tests__/LSDFH1.coldFirstRender.btest.test.tsx
src/screens/community/__tests__/MemberCommunitySearch.test.tsx
src/screens/community/__tests__/SCM4PhotoRows.test.tsx
src/screens/community/__tests__/SCM4PlusWhere.test.tsx
src/screens/community/__tests__/SpaceRepliesOffChat.test.tsx
src/screens/community/__tests__/clientDayM.oneChat.test.tsx
src/screens/community/__tests__/communityPagesStyleC.test.tsx
src/screens/community/__tests__/directChatTwoPeople.test.tsx
src/screens/community/__tests__/formerCoachHome.test.tsx
src/screens/community/__tests__/formerCoachReach.test.tsx
src/screens/community/__tests__/loDfh1.firstRender.btest.test.tsx
src/screens/community/__tests__/refine985r3.list.test.tsx
src/screens/community/coach-dm/__tests__/coachDm.test.tsx
src/screens/community/coach-dm/__tests__/coachDmCrisisLine.test.tsx
src/screens/consultation/__tests__/consultationPrivacy.test.tsx
src/screens/messaging/__tests__/ContactView.test.tsx
src/screens/roman/__tests__/RomanHeldCard.test.tsx
src/screenshots/__tests__/screenshotCoachHome.test.tsx
src/services/__tests__/authActions.healthDrainFinally.test.ts
src/services/__tests__/authActions.healthQueue.sol119e.test.ts
src/services/__tests__/authActions.storageOutage.sol119g.test.ts
src/services/__tests__/lateAnswers.lists.test.tsx
src/services/__tests__/mealPlanRefresh.test.tsx
src/services/__tests__/sweepMealPlans.B3.planPageDay.test.tsx
src/store/__tests__/clientStore.dayLogCache.test.tsx
`.trim().split('\n');
