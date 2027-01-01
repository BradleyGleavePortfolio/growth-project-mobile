/**
 * Smoke tests for the screenshot harness. The full simulator flow is
 * impossible to exercise in jest, but these checks catch the most common
 * breakages: a missing fixture for an endpoint a target screen hits, a
 * route slug that does not match a registered screen, a mode flag that
 * leaks state between tests.
 */
import * as fs from 'fs';
import * as path from 'path';
import { isScreenshotMode } from '../mode';
import { SCREENSHOT_TARGETS, SCREENSHOT_SIZES, SCREENSHOT_CAPTIONS, screenshotState, screenshotTarget } from '../screens';
import { DEMO_USER, DEMO_FOOD_LOGS, DEMO_RECIPES } from '../fixtures';

describe('screenshot mode flag', () => {
  const orig = process.env.EXPO_PUBLIC_SCREENSHOT_MODE;
  afterEach(() => {
    if (orig === undefined) delete process.env.EXPO_PUBLIC_SCREENSHOT_MODE;
    else process.env.EXPO_PUBLIC_SCREENSHOT_MODE = orig;
  });

  it('is off by default', () => {
    delete process.env.EXPO_PUBLIC_SCREENSHOT_MODE;
    expect(isScreenshotMode()).toBe(false);
  });

  it('treats "0" and "false" as off', () => {
    process.env.EXPO_PUBLIC_SCREENSHOT_MODE = '0';
    expect(isScreenshotMode()).toBe(false);
    process.env.EXPO_PUBLIC_SCREENSHOT_MODE = 'false';
    expect(isScreenshotMode()).toBe(false);
  });

  it('treats "1" / "true" / any other non-empty string as on', () => {
    process.env.EXPO_PUBLIC_SCREENSHOT_MODE = '1';
    expect(isScreenshotMode()).toBe(true);
    process.env.EXPO_PUBLIC_SCREENSHOT_MODE = 'true';
    expect(isScreenshotMode()).toBe(true);
    process.env.EXPO_PUBLIC_SCREENSHOT_MODE = 'yes';
    expect(isScreenshotMode()).toBe(true);
  });
});

describe('screenshot targets', () => {
  it('every entry has a unique slug and a non-empty route', () => {
    const slugs = new Set<string>();
    for (const t of SCREENSHOT_TARGETS) {
      expect(t.slug).toMatch(/^\d{2}-[a-z0-9-]+$/);
      expect(slugs.has(t.slug)).toBe(false);
      slugs.add(t.slug);
      expect(t.route).toBeTruthy();
    }
  });

  it('routes match the shipping navigator for each audience', () => {
    // We do not import ClientNavigator (it pulls react-native-screens) — we
    // grep its source instead so the test stays JS-only and fast.
    for (const t of SCREENSHOT_TARGETS) {
      const src = fs.readFileSync(
        path.resolve(__dirname, '../../navigation', t.tab === 'Templates' ? 'ProgramsStackNavigator.tsx' : t.audience === 'coach' ? 'CoachNavigator.tsx' : 'ClientNavigator.tsx'), 'utf8',
      );
      const re = new RegExp(`name=["']${t.route}["']`);
      expect(src).toMatch(re);
      expect(screenshotTarget(`tgp://screenshot/${t.slug}`)).toBe(t);
      expect(screenshotTarget(`http://localhost:8081/screenshot/${t.slug}`)).toBe(t);
      expect(screenshotState(t).routes[0].name).toBe(t.tab ?? t.route);
    }
  });

  it('has the ten listing frames (all that Apple takes), the sizes of both stores, and the captions only as data', () => {
    expect(SCREENSHOT_TARGETS.map((t) => t.route)).toEqual(
      ['HomeMain', 'RomanChat', 'ActiveWorkout', 'FoodDay', 'Messages', 'CommandCenter', 'GroceryList', 'RecipeDetail', 'CoachBook', 'ProgramEditor'],
    );
    expect(SCREENSHOT_SIZES.map(({ store, width, height }) => [store, width, height])).toEqual(
      [['apple', 1320, 2868], ['apple', 1206, 2622], ['google', 1080, 1920]]);
    // The page is drawn at a whole number of points, as on a phone.
    for (const { width, height, scale } of SCREENSHOT_SIZES) expect([width / scale, height / scale].every(Number.isInteger)).toBe(true);
    expect(SCREENSHOT_CAPTIONS.map((c) => c.slug)).toEqual(SCREENSHOT_TARGETS.map((t) => t.slug));
    // The first six are the owner's choice (#162-3); the other four wait for it.
    expect(SCREENSHOT_CAPTIONS.map((c) => c.id)).toEqual([1, 3, 5, 7, 9, 11, null, null, null, null]);
    expect(SCREENSHOT_CAPTIONS.every((c) => !('b' in c))).toBe(true);
    expect(screenshotState(SCREENSHOT_TARGETS[2], { exercises: '[]' }).routes[0]).toEqual({
      name: 'WorkoutTab', state: { index: 0, routes: [{ name: 'ActiveWorkout', params: { exercises: '[]' } }] },
    });
    // The program stands over the list it was opened from, so the page has its way back.
    expect(screenshotState(SCREENSHOT_TARGETS[9]).routes[0]).toEqual({ name: 'Templates', state: { index: 1, routes: [{ name: 'ProgramsLibrary' }, { name: 'ProgramEditor' }] } });
  });
});

describe('demo fixtures', () => {
  it('demo user has macro targets so HomeScreen renders ring/grid', () => {
    expect(DEMO_USER.profile?.calorie_target).toBeGreaterThan(0);
    expect(DEMO_USER.profile?.protein_target).toBeGreaterThan(0);
    expect(DEMO_USER.profile?.carbs_target).toBeGreaterThan(0);
    expect(DEMO_USER.profile?.fat_target).toBeGreaterThan(0);
  });

  it('food logs cover three meal types', () => {
    const types = new Set(DEMO_FOOD_LOGS.map((l) => l.meal_type));
    expect(types.size).toBeGreaterThanOrEqual(3);
  });

  it('recipes have non-zero protein/calories', () => {
    for (const r of DEMO_RECIPES) {
      expect(r.calories).toBeGreaterThan(0);
      expect(r.protein).toBeGreaterThan(0);
    }
  });
});
