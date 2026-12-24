// LS attack: breaks the app in many places, each held by another suite. Test only, throwaway branch.
const fs = require('fs');
const B = [
  ['01 coachTabsV2', 'src/navigation/CoachNavigator.tsx', "backBehavior={tabsV2 ? 'history' : undefined}", "backBehavior={tabsV2 ? 'firstRoute' : undefined}"],
  ['02 chatCommunityM', 'src/navigation/CoachNavigator.tsx', "navigation.dispatch({ ...StackActions.popToTop(), target: community.key });", "void StackActions;"],
  ['03 coachRowChatPushM', 'src/screens/coach/MessagesScreen.tsx', "typeof id === 'string' && UUID.test(id) ?", "typeof id === 'number' && UUID.test(id) ?"],
  ['04 workoutPagesBack', 'src/screens/client/workouts/workoutStyleC.tsx', "<StyleCBackRow onBack={onBack} />", "<StyleCBackRow onBack={() => undefined} />"],
  ['05 trainOpensYouStack131', 'src/screens/client/WorkoutScreen.tsx', "...(params ? { params } : {}), initial: false });", "...(params ? { params } : {}) });"],
  ['06 pushTapStack', 'src/services/pushTapRouter.ts', "Deliverables: () => ({ root: 'MoreTab', screen: 'Deliverables', initial: false }),", "Deliverables: () => ({ root: 'MoreTab', screen: 'Deliverables' }),"],
  ['07 D10CCoachHome', 'src/screens/community/CoachSpacesHomeScreen.tsx', "{count > 99 ? '99+' : count}", "{count > 999 ? '99+' : count}"],
  ['08 coachDm', 'src/screens/community/coach-dm/CoachDmEntryRow.tsx', "n >= COACH_DM_LIMIT ? null", "n > COACH_DM_LIMIT ? null"],
  ['09 workoutBuilderAnyLine', 'src/storage/autosaveMirror.ts', "await inTurn(() => AsyncStorage.setItem(autosaveMirrorKey(entry.planId), text));", "await inTurn(async () => { void text; });"],
  ['10 sentReplyInView', 'src/screens/community/CommunityThreadScreen.tsx', "const MOMENT = 1000;", "const MOMENT = 10;"],
  ['11 programsLibraryNames', 'src/screens/coach/programs/ProgramsLibraryScreen.tsx', "numberOfLines={3}", "numberOfLines={1}"],
  ['12 C5 S2, one byte', 'src/screens/client/ActiveWorkoutScreen.tsx', "            duration_minutes: durationMinutes,\n", "            duration_minutes: durationMinutes + (featureFlags.clientTrainV2 ? 1 : 0),\n"],
  ['13 save for later O1, the day', 'src/screens/client/ActiveWorkoutScreen.tsx', "date: workoutSaveDay(sessionStartMsRef.current, logDay),", "date: workoutSaveDay(sessionStartMsRef.current - 86_400_000, logDay),"],
  ['14 save for later L5, the clock', 'src/screens/client/ActiveWorkoutScreen.tsx', "{ ...payload, savedForLaterAtMs: Date.now() }", "{ ...payload }"],
  ['15 a warning gone (console)', 'src/utils/fastingAlert.ts', "console.warn('fastingAlert: failed to cancel scheduled notification', err);", "void err;"],
  ['16 a warning gone (logger)', 'src/screens/coach/ed/FirstPaymentWowHost.tsx', "logger.warn('ed3', 'markFirstPaymentSeen failed', { error: err });", "void err;"],
  ['17 new console lines', 'src/navigation/CoachNavigator.tsx', "function SettingsStackNavigator({ initialRouteName }: { initialRouteName?: keyof SettingsStackParamList }) {", "console.error('LS-ATTACK new error line'); console.warn('LS-ATTACK new warn line');\nfunction SettingsStackNavigator({ initialRouteName }: { initialRouteName?: keyof SettingsStackParamList }) {"],
  ['18 C5 S1, saved before Send', 'src/config/featureFlags.ts', null, null],
];
for (const [name, file, from, to] of B) {
  if (from === null) continue;
  const text = fs.readFileSync(file, 'utf8');
  const n = text.split(from).length - 1;
  if (n !== 1) { console.log(`BREAK NOT APPLIED ${name}: ${n} places`); process.exitCode = 3; continue; }
  fs.writeFileSync(file, text.replace(from, () => to));
  console.log(`broken: ${name}`);
}
// declaredDependencies and memberContentAccess: a new file of the app
fs.writeFileSync('src/screens/community/LsAttackNote.tsx', `import React from 'react';
import leftPad from 'ls-attack-not-declared';
import { ComposerInput } from '../../components/community';
import { usePosts } from '../../hooks/useCommunity';
const again = require('react-native-mmkv');
export default function LsAttackNote() {
  const posts = usePosts('ws-1');
  return <ComposerInput placeholder={String(leftPad) + String(posts) + String(again)} maxLength={10} onSubmit={async () => undefined} />;
}
`);
console.log('broken: 19 declaredDependencies (undeclared package, second unguarded mmkv), 20 memberContentAccess (new composer and list)');
