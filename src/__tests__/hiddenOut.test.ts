/**
 * HIDDEN-OUT-M: nothing hidden or asleep is in a store build (App Review Guidelines 2.5.19, Google Play's "hidden,
 * dormant, or undocumented features"). A build holds the files that App.tsx reaches by import, so this walks them.
 */
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..', '..');
const ENDS = ['', '.tsx', '.ts', '.js', '.jsx', '.ios.tsx', '.android.tsx', '.ios.ts', '.android.ts', '.native.ts', '.native.tsx', '/index.ts', '/index.tsx'];
const file = (at: string) => ENDS.map((end) => at + end).filter((at_) => fs.existsSync(at_) && fs.statSync(at_).isFile());
/** The code of a file, without its comment lines. */
const code = (at: string) => fs.readFileSync(at, 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '');

const inBuild = (() => {
  const seen = new Set<string>();
  const next = ['App.tsx', 'index.ts'].map((name) => path.join(ROOT, name)).filter((at) => fs.existsSync(at));
  while (next.length) {
    const at = next.pop() as string;
    if (seen.has(at)) continue;
    seen.add(at);
    if (!/\.[jt]sx?$/.test(at)) continue;
    for (const [, spec] of code(at).matchAll(/(?:from\s+|import\s*\(\s*|require\(\s*|import\s+)['"](\.[^'"]+)['"]/g)) {
      next.push(...file(path.resolve(path.dirname(at), spec)));
    }
  }
  return new Set([...seen].map((at) => path.relative(ROOT, at).split(path.sep).join('/')));
})();

it('the walk finds the pages of the build (control)', () => {
  expect(inBuild.size).toBeGreaterThan(1200);
  for (const page of ['coach/SettingsScreen', 'coach/command-center/CommandCenterScreen', 'client/wearables/ConnectionsScreen', 'client/HomeScreen']) {
    expect([page, inBuild.has(`src/screens/${page}.tsx`)]).toEqual([page, true]);
  }
});

it.each([
  ['the pages of the second product (Both pillars)', /^src\/(screens\/coach\/(cross-pillar\/|BothPillarsScreen)|components\/coach\/UniversalClientSearch)/],
  ['the old coach Home', /^src\/(screens\/coach\/CoachHomeScreen|components\/coach\/StripeSetupBanner)/],
  ['the old coach subscription page', /^src\/screens\/coach\/CoachBillingScreen/],
  ['the admin room', /^src\/screens\/coach\/AdminControlRoomScreen/],
  ['the private community hub', /^src\/screens\/client\/PrivateCommunityHubScreen/],
  ['old pages no row opens', /^src\/screens\/(coach\/ClientRiskDetailScreen|client\/(PreferencesScreen|ClientUpcomingSessionsScreen|CoachGuidelinesScreen))/],
  ['the list of trackers a server names', /^src\/(hooks\/useConnectableCloudProviders|screens\/client\/wearables\/cloudCopy)/],
])('%s: not in the build', (_what, files) => {
  expect([...inBuild].filter((at) => files.test(at))).toEqual([]);
});

it('no file of the build names the second product', () => {
  const says = /both ?pillars|cross-pillar|git-merge-outline/i;
  expect([...inBuild].filter((at) => /\.tsx$/.test(at) && says.test(code(path.join(ROOT, at))))).toEqual([]);
});
