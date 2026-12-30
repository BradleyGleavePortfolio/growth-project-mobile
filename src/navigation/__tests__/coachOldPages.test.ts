/**
 * COACH-OLD-PAGES-M: the coach has one community page. The page of before the spaces and its list of cohorts are gone,
 * and nothing in the app names them, so no door, notice, link or test can bring one back. COACH-OLD-ROSTER-M: nor the
 * old list of a space's members, which is Who has access now. Their names are put together here, so this file is not
 * itself a hit.
 */
import * as fs from 'fs';
import * as path from 'path';

const SRC = path.resolve(__dirname, '..', '..');
const files = (fs.readdirSync(SRC, { recursive: true }) as string[]).filter((f) => /\.(tsx?|md)$/.test(f)).sort();
const naming = (word: RegExp, among = files) => among.filter((f) => word.test(fs.readFileSync(path.join(SRC, f), 'utf8')));
const inTheApp = files.filter((f) => /\.tsx?$/.test(f) && !/__tests__|testSupport|\.test\.tsx?$/.test(f));

it('the search reads the app', () => {
  expect(inTheApp.length).toBeGreaterThan(500);
  expect(naming(/\bCoachSpacesHomeScreen\b/, inTheApp)).toContain('navigation/CoachCommunityNavigator.tsx');
});

it.each(['Home', 'Cohorts', 'CohortDetail'])('no file under src names the old page CoachCommunity%s + Screen', (page) => {
  expect(naming(new RegExp(`CoachCommunity${page}Screen`))).toEqual([]);
});

it.each([
  ['CoachCommunityCohorts', 'the Home'],
  ['CoachSpaceMembers', 'Who has access'],
])('the old route %s is known to the notices alone, which send it to %s', (route) => {
  expect(naming(new RegExp(`\\b${route}\\b`), inTheApp)).toEqual(['services/pushTapRouter.ts']);
});
