import { spawnSync } from 'child_process';
jest.setTimeout(600000);
it('lint', () => {
  const run = spawnSync('npx', ['eslint', 'src/navigation/CoachNavigator.tsx', 'src/navigation/__tests__/aiDraftEditsKept.test.tsx', 'src/__tests__/draftFound.test.tsx', 'src/components/coach/useDraftLook.ts',
    'src/screens/coach/AIWorkoutDraftScreen.tsx', 'src/screens/coach/PendingAiDraftsScreen.tsx', 'src/screens/coach/useDraftAnswers.ts', 'src/screens/coach/__tests__/draftsAnswersM.test.tsx'], { encoding: 'utf8' });
  throw new Error(`LINT ${run.status}\n${`${run.stdout}${run.stderr}`.split('\n').map((l) => `  ● ${l}`).join('\n')}`);
});
