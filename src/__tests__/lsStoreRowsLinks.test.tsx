/** LS attack: no address from outside, however it is written, reaches one of the pages that lost its door. */
import { getStateFromPath } from '@react-navigation/native';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
jest.mock('../screenshots', () => ({ isScreenshotMode: () => false }));

// RootNavigator transitively imports the full navigator tree, which pulls in
// native-only modules (expo-video etc.) that fail to load under Jest. We only
// need the exported `linking` config, so stub the heaviest leaves to inert
// components / mocks — mirrors rootNavigatorAcceptLink.test.tsx.
jest.mock('expo-video', () => ({
  useVideoPlayer: () => ({ play: jest.fn(), pause: jest.fn() }),
  VideoView: () => null,
}));
jest.mock('../navigation/AuthNavigator', () => () => null);
jest.mock('../navigation/ClientNavigator', () => () => null);
jest.mock('../navigation/CoachNavigator', () => () => null);
jest.mock('../navigation/OnboardingNavigator', () => () => null);

// Note: this import deliberately follows the jest.mock() calls above. Jest
// hoists the mocks above all imports at runtime, so the import order here is
// intentional and safe. We do not add an `import/first` disable directive
// because `eslint-plugin-import` is not configured in this repo (.eslintrc.js),
// and an unknown-rule disable comment makes `eslint --quiet` exit non-zero.
import { linking } from '../navigation/RootNavigator';


import { incomingLinkPath, resolveAppLink } from '../navigation/incomingLinks';
import { CLIENT_PUSH_ROUTES, COACH_PUSH_ROUTES } from '../services/pushTapRouter';

const HIDDEN = ['Recipes', 'RecipeDetail', 'PrepGuide', 'CoachGuidelines', 'ImportData'];
const WORDS = ['recipes', 'Recipes', 'recipe', 'recipes/1', 'recipes/', 'prep', 'prep-guide', 'prepguide', 'PrepGuide', 'guidelines', 'coach-guidelines', 'CoachGuidelines', 'coach/guidelines', 'coach/my-guidelines',
  'import', 'import-data', 'ImportData', 'coach/import', 'settings/import', 'coach/settings/import', 'More/Recipes', 'MoreTab/Recipes', 'MoreTab/PrepGuide', 'WorkoutTab/CoachGuidelines', 'SettingsStack/ImportData',
  'client/library', 'home/recipes', '%52ecipes', 'community/../recipes', 'plan/recipes'];
const names = (state: unknown): string[] => ((state as { routes?: Array<{ name: string; state?: unknown; params?: { screen?: string } }> })?.routes ?? [])
  .flatMap((r) => [r.name, ...(r.params?.screen ? [r.params.screen] : []), ...names(r.state)]);

it.each(WORDS)('%s from outside opens none of the pages, signed in or not', (word) => {
  for (const url of [`tgp://${word}`, `tgp:///${word}`, `com.growthproject.app://${word}`, `https://app.trygrowthproject.com/${word}`]) {
    const path = incomingLinkPath(url);
    for (const role of ['student', 'coach'] as const) {
      const at = path === null ? null : resolveAppLink(path, role);
      expect([at?.root, at?.screen].filter((n) => HIDDEN.includes(n as string))).toEqual([]);
    }
    for (const read of [linking.getStateFromPath ?? getStateFromPath, getStateFromPath]) {
      let state: unknown;
      try { state = read(word, linking.config as never); } catch { state = undefined; }
      expect(names(state).filter((n) => HIDDEN.includes(n))).toEqual([]);
    }
  }
});

it('no push target names one of the pages, whatever the switches say', () => {
  const { featureFlags } = require('../config/featureFlags');
  for (const on of [false, true]) {
    for (const key of Object.keys(featureFlags)) if (typeof featureFlags[key] === 'boolean') jest.replaceProperty(featureFlags, key, on);
    const targets = [...Object.values(CLIENT_PUSH_ROUTES), ...Object.values(COACH_PUSH_ROUTES)].map((f) => f()).flatMap((t) => (t ? [t.root, t.screen, ...(t.beneath ?? [])] : []));
    expect(targets.length).toBeGreaterThan(20);
    expect(targets.filter((n) => HIDDEN.includes(n as string))).toEqual([]);
  }
  jest.restoreAllMocks();
});

it('no source names one of the routes in any other shape than the known ones', () => {
  const src = join(__dirname, '..');
  const files = (readdirSync(src, { recursive: true, encoding: 'utf8' }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/__tests__|\.test\.|screenshots/.test(f));
  const hits = files.flatMap((f) => readFileSync(join(src, f), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l) && /['"`](Recipes|PrepGuide|CoachGuidelines|ImportData)['"`]/.test(l)).map(() => f));
  const count: Record<string, number> = {};
  for (const f of hits) count[f] = (count[f] ?? 0) + 1;
  expect(count).toEqual({
    'navigation/ClientNavigator.tsx': 4, 'navigation/CoachNavigator.tsx': 1, 'entitlements/dunning/DunningLockoutProvider.tsx': 1,
    'screens/client/learn/LearnScreen.tsx': 1, 'screens/client/MoreScreen.tsx': 4, 'screens/client/RecipesScreen.tsx': 1, 'screens/client/PrepGuideScreen.tsx': 1,
    'screens/client/kitchen/KitchenScreen.tsx': 2, 'screens/client/kitchen/kitchen.ts': 1, 'screens/coach/SettingsScreen.tsx': 1,
  });
});
