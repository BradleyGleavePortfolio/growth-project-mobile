/**
 * v3-4 — the COACH-ONLY Wearable Prompts page has one route: ClientWearablePrompts in the Clients tab, behind
 * `featureFlags.communityWearablePrompts` (clientWearablePromptsRoute.test.ts). The second route in
 * CoachCommunityNavigator had no way in and left with HIDDEN-OUT-M. A static read, like the other flag pins.
 */
import * as fs from 'fs';
import * as path from 'path';

const read = (...at: string[]) => fs.readFileSync(path.join(__dirname, '..', '..', ...at), 'utf8');

it('the Community tab registers no second route to the page', () => {
  expect(read('navigation', 'CoachCommunityNavigator.tsx')).not.toMatch(/WearablePrompts(Screen|")/);
});

it('defaults the EXPO_PUBLIC_FF_COMMUNITY_WEARABLE_PROMPTS flag to OFF', () => {
  expect(read('config', 'featureFlags.ts')).toMatch(
    /communityWearablePrompts:\s*readFlag\([\s\S]*?'EXPO_PUBLIC_FF_COMMUNITY_WEARABLE_PROMPTS'[\s\S]*?,\s*false\s*\)/,
  );
});
