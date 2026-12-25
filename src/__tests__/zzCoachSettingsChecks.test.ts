/** Scratch, never merged: the type check and the linter of the changed files inside one targeted run. */
import { execSync } from 'child_process';

const run = (command: string) => {
  try {
    return execSync(command, { encoding: 'utf8', stdio: 'pipe', maxBuffer: 1e8 });
  } catch (e) {
    const { stdout, stderr } = e as { stdout: string; stderr: string };
    throw new Error(`${stdout}\n${stderr}`.slice(0, 200000));
  }
};
jest.setTimeout(900000);
it('types', () => {
  let out = '';
  try { run('npx tsc --noEmit'); } catch (e) { out = (e as Error).message; }
  const own = out.split('\n').filter((l) => /error TS/.test(l) && !l.startsWith('breaks/'));
  expect(own).toEqual([]);
  if (out && !/error TS/.test(out)) throw new Error(out);
});
it('routes', () => { console.info(run('node scripts/route-contract/check.js').slice(-600)); });
it('lint', () => {
  console.info(run(`npx eslint src/__tests__/memberContentAccess.test.tsx src/__tests__/screenAreaCensus.test.ts src/components/BiometricUnlockSetting.tsx src/components/ai/__tests__/coachAiConsent152.test.tsx src/navigation/__tests__/coachSettingsMoneyRow.test.tsx src/navigation/__tests__/imessageDmRoutes.test.tsx src/navigation/__tests__/newWorkoutFromSettings.test.tsx src/navigation/__tests__/romanConversationsReachable.test.ts src/screens/coach/SettingsScreen.tsx src/screens/coach/__tests__/LO1092.nameRowFit.btest.test.tsx src/screens/coach/__tests__/SettingsScreen.coachSettings131.test.tsx src/screens/coach/__tests__/SettingsScreen.nameFallback.test.tsx src/screens/coach/__tests__/TeamProfile132.test.tsx src/screens/coach/__tests__/coachBookingOptions.test.tsx src/screens/coach/__tests__/coachDay1Hunt05.test.tsx src/screens/coach/__tests__/coachPagesFixM.test.tsx src/screens/coach/__tests__/coachSettingsLook133.test.ts src/screens/coach/__tests__/coachSettingsStyleC.phone.test.tsx src/screens/coach/__tests__/coachSettingsStyleC.test.tsx src/screens/coach/__tests__/coachSettingsTruthfulness.test.tsx src/screens/coach/__tests__/coachTabsV2Entries.test.tsx src/screens/coach/settings/AICreditsRow.tsx src/screens/coach/settings/BillingSection.tsx src/screens/coach/settings/BioSheet.tsx src/screens/coach/settings/BookingOptionsEntry.tsx src/screens/coach/settings/ChangePasswordSheet.tsx src/screens/coach/settings/CoachMasthead.tsx src/screens/coach/settings/CoachRomanSwitch.tsx src/screens/coach/settings/DangerZone.tsx src/screens/coach/settings/ProfileSection.tsx src/screens/coach/settings/SettingsRow.tsx src/screens/coach/settings/SettingsSheet.tsx src/screens/coach/settings/SettingsToggles.tsx src/screens/coach/settings/useCoachBio.ts src/services/api.ts src/ui/layout/StyleCPage.tsx src/ui/layout/StyleCYouPage.tsx `));
});
