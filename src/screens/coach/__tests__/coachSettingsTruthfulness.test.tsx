import * as fs from 'fs';
import * as path from 'path';

const settingsSource = fs.readFileSync(path.join(__dirname, '../SettingsScreen.tsx'), 'utf8');

describe('coach Settings truthfulness', () => {
  it('does not offer the Meal Templates route from Settings in v1', () => {
    expect(settingsSource).not.toContain('accessibilityLabel="Open meal templates"');
    expect(settingsSource).not.toContain("screen: 'CoachMealTemplates'");
    expect(settingsSource).toContain('New workout plan');
  });

  it('removes only the orphan meal-template route, retaining adjacent coach routes', () => {
    const navigator = fs.readFileSync(path.join(__dirname, '../../../navigation/CoachNavigator.tsx'), 'utf8');
    expect(navigator.includes('CoachMealTemplates')).toBe(false);
    for (const route of ['CoachMacrosReview', 'ClientConsultation', 'CoachWorkoutBuilder', 'BulkInvite', 'InviteCodes']) {
      expect(navigator.includes(`name="${route}"`)).toBe(true);
    }
  });

  it('keeps the meal-template API and the client meal-plan hooks', () => {
    const hooks = fs.readFileSync(path.join(__dirname, '../../../hooks/useMealTemplates.ts'), 'utf8');
    const api = fs.readFileSync(path.join(__dirname, '../../../api/mealTemplatesApi.ts'), 'utf8');
    expect(api).toContain('export const mealTemplatesApi');
    expect(hooks).toContain('export function useMealTemplates()');
    expect(hooks).toContain('export function useMealPlanToday(');
  });

  // COACH-SETTINGS-C-M: the save moved from the page to settings/useCoachBio.ts and to PATCH /coach/card.
  it('caches and confirms a bio only after the API accepts it', () => {
    const hook = fs.readFileSync(path.join(__dirname, '../settings/useCoachBio.ts'), 'utf8');
    const saveBody = hook.match(/const save = async \(\) => \{([\s\S]*?)\n {2}\};/)?.[1] ?? '';
    const [accepted, failureBranch] = saveBody.slice(saveBody.indexOf('try {')).split('} catch (err) {');
    const at = ['await coachApi.saveCard(', 'close();', 'successTap();', 'keepCopy(userId, kept)'].map((step) => accepted.indexOf(step));
    expect(at[0]).toBeGreaterThanOrEqual(0);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(failureBranch).toContain('setError(errorStatus(err) === undefined ? NO_ANSWER : REFUSED)');
    expect(failureBranch).not.toMatch(/close\(\)|successTap|keepCopy/);
    expect(hook).toContain("const NO_ANSWER = 'The bio was not saved. Check the connection and try again.';");
  });
});
