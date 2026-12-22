/**
 * CLIENT-NAME-2-M: a screen that reads the client's coach (GET /v1/clients/me/coach) reads the name through
 * src/utils/userName.ts, so an email address the server saved as a name is never drawn. A new reader that does not
 * fails here. LISTED holds the readers whose name goes through another file, with that file or the change that has it.
 */
import * as fs from 'fs';
import * as path from 'path';

const SRC = path.resolve(__dirname, '..');
const READS = /clients\/me\/coach['"`]/;
const HELPER = /utils\/userName['"]/;
const LISTED: Record<string, string> = {
  'api/schedulingApi.ts': 'the bookable coach list; the calendar screens read the name (calendarUi)',
  'components/PackageSelectionSheet.tsx': 'm#1087 holds it; its 1:1 line is oneToOneCoachingLabel',
  'components/roman/RomanCrisisActions.tsx': 'its label is messageCoachLabel (HomeHeaderActions), which reads the helper',
  'components/purchase/PlanActiveMoment.tsx': 'm#1097',
  'screens/client/ClientMacrosScreen.tsx': 'm#1095',
  'screens/client/ClientPackagesScreen.tsx': 'm#1097',
  'screens/client/MessagesInboxScreen.tsx': 'm#1095',
  'screens/client/ProfileScreen.tsx': 'm#1095',
  'screens/client/PurchaseUnpackScreen.tsx': 'm#1097',
  'screens/client/YouScreen.tsx': 'm#1095',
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
const readers = sources(SRC).filter((f) => READS.test(fs.readFileSync(f, 'utf8')));

it('every screen that reads the coach reads the name through the shared helper', () => {
  const raw = readers.filter((f) => !HELPER.test(fs.readFileSync(f, 'utf8'))).map(rel);
  expect(raw.filter((f) => !(f in LISTED))).toEqual([]);
});

it('the list names only files that still read the coach', () => {
  expect(Object.keys(LISTED).filter((f) => !readers.map(rel).includes(f))).toEqual([]);
});
