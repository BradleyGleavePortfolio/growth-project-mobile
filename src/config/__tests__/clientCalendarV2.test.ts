import * as fs from 'fs';
import * as path from 'path';

const key = 'EXPO_PUBLIC_FF_CLIENT_CALENDAR_V2';
const saved = process.env[key];
afterEach(() => {
  if (saved === undefined) delete process.env[key];
  else process.env[key] = saved;
  jest.resetModules();
});
it.each([undefined, '', 'false', '0'])('calendar V2 defaults off with %s', (value) => {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
  jest.resetModules();
  expect(require('../featureFlags').featureFlags.clientCalendarV2).toBe(false);
});
it('only explicit opt-in enables the new screen', () => {
  process.env[key] = 'true';
  jest.resetModules();
  expect(require('../featureFlags').featureFlags.clientCalendarV2).toBe(true);
});
it('every store profile built from production enables V2 (ALL-ON-M); legacy root remains the flag-off branch', () => {
  const root = path.resolve(__dirname, '../..');
  const eas = JSON.parse(fs.readFileSync(path.join(root, '../eas.json'), 'utf8')) as { build: Record<string, { extends?: string; env?: Record<string, string> }> };
  const store = (name?: string): boolean => name === 'production' || (!!name && store(eas.build[name].extends));
  const envOf = (name?: string): Record<string, string> => (name ? { ...envOf(eas.build[name].extends), ...(eas.build[name].env ?? {}) } : {});
  expect(Object.keys(eas.build).map((name) => `${store(name) ? 'store' : 'other'}:${envOf(name)[key]}`).sort()).toEqual(['other:undefined', 'other:undefined', 'store:true', 'store:true', 'store:true', 'store:true']);
  const nav = fs.readFileSync(path.join(root, 'navigation/ClientNavigator.tsx'), 'utf8');
  expect(nav).toContain('featureFlags.clientCalendarV2 ? CalendarWeekScreen : ProtectedCalendarHomeScreen');
  expect(nav).toContain("initialTab={route.params?.initialTab}");
  // COACHLESS-CAL: booking keeps main's gate, so a coachless Book tap meets the existing coach lock.
  expect(nav).toContain('const ProtectedCalendarBookScreen = withProtectedScreen(CalendarBookScreen);');
  expect(nav).toContain('name="CalendarBook" component={ProtectedCalendarBookScreen}');
});
