/**
 * HIDDEN-OUT-M: nothing hidden or asleep is in a store build (App Review Guidelines 2.5.19, Google Play's "hidden,
 * dormant, or undocumented features"). The files of a build: storeBuild.ts.
 */
import { codeOf, inBuild } from '../testSupport/storeBuild';

it('the walk finds the pages of the build (control)', () => {
  expect(inBuild.size).toBeGreaterThan(1200);
  for (const page of ['coach/SettingsScreen', 'coach/command-center/CommandCenterScreen', 'client/wearables/ConnectionsScreen', 'client/HomeScreen']) {
    expect([page, inBuild.has(`src/screens/${page}.tsx`)]).toEqual([page, true]);
  }
});

it('recipes are on: each of their pages is in the build', () => {
  const pages = ['RecipesScreen', 'RecipeDetailScreen', 'PrepGuideScreen', 'GroceryListScreen', 'kitchen/KitchenScreen', 'kitchen/KitchenMenu', 'mealplan/PlanMealScreen'];
  expect(pages.filter((page) => !inBuild.has(`src/screens/client/${page}.tsx`))).toEqual([]);
});

it.each([
  ['the pages of the second product (Both pillars)', /^src\/(screens\/coach\/(cross-pillar\/|BothPillarsScreen)|components\/coach\/UniversalClientSearch)/],
  ['the old coach Home', /^src\/(screens\/coach\/CoachHomeScreen|components\/coach\/StripeSetupBanner)/],
  ['the old coach subscription page', /^src\/screens\/coach\/CoachBillingScreen/],
  ['the admin room', /^src\/screens\/coach\/AdminControlRoomScreen/],
  ['the private community hub', /^src\/screens\/client\/PrivateCommunityHubScreen/],
  ['old pages no row opens', /^src\/screens\/(coach\/ClientRiskDetailScreen|client\/(PreferencesScreen|ClientUpcomingSessionsScreen|CoachGuidelinesScreen))/],
  ['the first onboarding, whose pages nothing mounts', /^src\/(navigation\/OnboardingNavigator|screens\/onboarding\/)/],
  ['the fitness against finances insight on Home', /^src\/(components\/home\/HolisticInsightsTile|hooks\/useHolisticInsights|api\/holisticInsightsApi)/],
  ['the list of trackers a server names', /^src\/(hooks\/useConnectableCloudProviders|screens\/client\/wearables\/cloudCopy)/],
])('%s: not in the build', (_what, files) => {
  expect([...inBuild].filter((at) => files.test(at))).toEqual([]);
});

it('no file of the build names the second product', () => {
  const says = /both ?pillars|cross-pillar|git-merge-outline/i;
  expect([...inBuild].filter((at) => /\.tsx$/.test(at) && says.test(codeOf(at)))).toEqual([]);
});
