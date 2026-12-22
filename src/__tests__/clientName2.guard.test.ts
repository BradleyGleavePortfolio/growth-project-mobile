/**
 * CLIENT-NAME-2-M: a file that reads the client's coach (GET /v1/clients/me/coach, GET /scheduling/my-coaches), the
 * blocked people (GET /users/blocks) or the Leaderboard (GET /me/leaderboard) reads the name through
 * src/utils/userName.ts, or src/api/memberName.ts on the Leaderboard, so an email address the server saved as a name is
 * never drawn. A new reader that does not fails here. LISTED holds the readers whose name goes through another file,
 * with that file or the change that has it.
 */
import * as fs from 'fs';
import * as path from 'path';

const SRC = path.resolve(__dirname, '..');
const HELPER = /utils\/userName['"]/;
/** What a file reads, and the helper it reads the name through. */
const WATCHED: Array<[RegExp, RegExp]> = [
  [/clients\/me\/coach['"`]/, HELPER],
  [/scheduling\/my-coaches['"`]/, HELPER],
  [/users\/blocks['"`]/, HELPER],
  [/me\/leaderboard['"`]/, /api\/memberName['"]/],
];
const LISTED: Record<string, string> = {
  'api/messagesApi.ts': 'the blocked list; blockedUsersStore.ts reads the name',
  'api/schedulingApi.ts': 'the bookable coach list; the calendar screens read the name (calendarUi)',
  'components/roman/RomanCrisisActions.tsx': 'its label is messageCoachLabel (HomeHeaderActions), which reads the helper',
  'components/purchase/PlanActiveMoment.tsx': 'm#1097',
  'screens/client/ClientPackagesScreen.tsx': 'm#1097',
  'screens/client/PurchaseUnpackScreen.tsx': 'm#1097',
  'screens/client/kitchen/KitchenScreen.tsx': 'kitchen.ts coachFirst',
  'screens/client/mealplan/PlanMealScreen.tsx': 'planMeal.ts firstName',
};

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : sources(full);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [full] : [];
  });
}
const rel = (f: string) => path.relative(SRC, f).split(path.sep).join('/');
const text = new Map(sources(SRC).map((f) => [f, fs.readFileSync(f, 'utf8')]));
const readers = [...text.keys()].filter((f) => WATCHED.some(([reads]) => reads.test(text.get(f)!)));

it('every file that reads one of these names reads it through the shared helper', () => {
  const raw = readers.filter((f) => WATCHED.some(([reads, helper]) => reads.test(text.get(f)!) && !helper.test(text.get(f)!))).map(rel);
  expect(raw.filter((f) => !(f in LISTED))).toEqual([]);
});

it('every watched read has a reader, and the list names only files that still read one', () => {
  expect(WATCHED.filter(([reads]) => !readers.some((f) => reads.test(text.get(f)!)))).toEqual([]);
  expect(Object.keys(LISTED).filter((f) => !readers.map(rel).includes(f))).toEqual([]);
});
