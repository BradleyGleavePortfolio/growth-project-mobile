/**
 * IOS-SIMULATOR-WALK-M: the walk on a drawn iPhone is started by hand, holds no secret, talks to no live server, and
 * leaves the store build as it is. The walk itself runs on a Mac (.github/workflows/ios-simulator-walk.yml); what it
 * rests on is held here, before a machine is spent on it.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const yaml = require('js-yaml'); // jest's own dependency, as in prRunSupersede.test.js
const { loadEas, resolveProfile } = require('../eas-profile');
const { hosts, openHosts, storeProfile, walkEnv } = require('../ios-walk/setup');
const { TROUBLE, flowOf, roadsOf } = require('../ios-walk/roads');
const { report } = require('../ios-walk/report');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const text = read('.github/workflows/ios-simulator-walk.yml');
const doc = yaml.safeLoad(text);
const steps = Object.values(doc.jobs).flatMap((job) => job.steps);
const roads = ['client', 'coach'].flatMap((who) => roadsOf(who));

describe('the workflow', () => {
  it('is started by hand only, with the phone, the walk and the text size', () => {
    expect(Object.keys(doc.on)).toEqual(['workflow_dispatch']);
    const options = Object.entries(doc.on.workflow_dispatch.inputs).map(([k, v]) => [k, v.options]);
    expect(Object.fromEntries(options)).toEqual({
      phone: ['large', 'small', 'both'], walk: ['all', 'client', 'coach'], text: ['normal', 'large'],
    });
  });

  it('reads the code and nothing else: no secret, no token, no write', () => {
    expect(doc.permissions).toEqual({ contents: 'read' });
    expect(text).not.toMatch(/secrets\s*[.[]|github\.token|GITHUB_TOKEN|inherit/);
    for (const job of Object.values(doc.jobs)) expect(job.permissions).toBeUndefined();
    expect(steps.find((s) => /checkout@/.test(s.uses)).with['persist-credentials']).toBe(false);
  });

  it('pins every action to a commit, stops after 90 minutes and never stops another run', () => {
    for (const { uses } of steps.filter((s) => s.uses)) expect(uses).toMatch(/^[\w-]+\/[\w-]+(\/[\w-]+)?@[0-9a-f]{40}$/);
    for (const job of Object.values(doc.jobs)) expect(job['timeout-minutes']).toBe(90);
    expect(doc.concurrency['cancel-in-progress']).toBe(false);
    expect(doc.concurrency.group).toBe('ios-simulator-walk-${{ github.run_id }}');
  });

  it('starts nothing at Apple, Expo or the live server', () => {
    expect(text).not.toMatch(/\beas\b (build|submit|update)|altool|notarytool|DEVELOPMENT_TEAM=\w/);
    for (const host of hosts()) expect(text).not.toContain(host);
  });

  it('puts what the person picked into the walk by name, never into a shell line', () => {
    for (const s of steps.filter((step) => step.run)) expect(s.run).not.toMatch(/\$\{\{\s*(github\.event\.)?inputs/);
  });
});

describe('the switches of the walk', () => {
  const store = resolveProfile(loadEas(ROOT), storeProfile()).env;
  const walk = walkEnv();

  it('are those of the store build, and differ by the named ones only', () => {
    const changed = Object.keys(walk).filter((key) => walk[key] !== store[key]).sort();
    expect(changed).toEqual([
      'EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_CRISP_WEBSITE_ID', 'EXPO_PUBLIC_POSTHOG_API_KEY', 'EXPO_PUBLIC_POSTHOG_KEY',
      'EXPO_PUBLIC_SCREENSHOT_CLOCK', 'EXPO_PUBLIC_SCREENSHOT_MODE', 'EXPO_PUBLIC_SENTRY_DSN',
      'EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY', 'EXPO_PUBLIC_SUPABASE_ANON_KEY', 'EXPO_PUBLIC_SUPABASE_URL', 'NODE_ENV',
    ]);
    for (const key of Object.keys(store)) expect(walk).toHaveProperty(key);
    expect(Object.keys(store).filter((k) => k.startsWith('EXPO_PUBLIC_FF_')).length).toBeGreaterThan(50);
  });

  it('name no live host, and leave the payment, error, count and support keys empty', () => {
    const values = Object.values(walk).join('\n');
    for (const host of hosts()) expect(values).not.toContain(host);
    for (const key of ['API_URL', 'SUPABASE_URL']) expect(new URL(walk[`EXPO_PUBLIC_${key}`]).hostname).toBe('stand-in.invalid');
    for (const key of ['STRIPE_PUBLISHABLE_KEY', 'SENTRY_DSN', 'POSTHOG_KEY', 'POSTHOG_API_KEY', 'CRISP_WEBSITE_ID']) {
      expect(walk[`EXPO_PUBLIC_${key}`]).toBe('');
    }
  });

  it('leave the build profile unnamed, so the bundler never takes the walk for a store build', () => {
    expect(walk).not.toHaveProperty('EAS_BUILD_PROFILE');
    expect(walk.NODE_ENV).toBe('development');
  });
});

describe('the bundle', () => {
  const kept = { ...process.env };
  afterEach(() => { process.env = { ...kept }; jest.resetModules(); });
  const bundled = (env, platform) => {
    process.env = { ...kept, ...env };
    if (!env.EAS_BUILD_PROFILE) delete process.env.EAS_BUILD_PROFILE;
    jest.resetModules();
    jest.doMock('@sentry/react-native/metro', () => ({ getSentryExpoConfig: () => ({ resolver: {} }) }));
    const { resolver } = require('../../metro.config.js');
    const context = { originModulePath: path.join(ROOT, 'App.tsx'), resolveRequest: () => 'the real file' };
    return resolver.resolveRequest(context, './src/screenshots', platform);
  };
  const stub = { type: 'sourceFile', filePath: path.join(ROOT, 'src/screenshots/index.stub.ts') };

  it.each([[{ NODE_ENV: 'production' }], [{ NODE_ENV: 'development', EAS_BUILD_PROFILE: 'production' }]])(
    'a store build (%j) still has the empty file in place of the stand-in, the walk switches set or not', (env) => {
      expect(bundled(env, 'ios')).toEqual(stub);
      expect(bundled({ ...walkEnv(), ...env }, 'ios')).toEqual(stub);
    });

  it('the walk has the stand-in, and the empty file does nothing', () => {
    expect(bundled(walkEnv(), 'ios')).toBe('the real file');
    expect(read('src/screenshots/index.stub.ts')).not.toMatch(/import|require/);
  });
});

describe('the fence', () => {
  it('names every host env.ts names, the api, the page host and the payment hosts', () => {
    const named = [...read('src/config/env.ts').matchAll(/'https:\/\/([^/']+)/g)].map((m) => m[1]);
    expect(named.length).toBeGreaterThan(1);
    expect(hosts()).toEqual(expect.arrayContaining([...named, 'api.trygrowthproject.com', 'api.stripe.com', 'm.stripe.com']));
  });

  it('lets a run start only when each of them ends on this machine', async () => {
    const here = async () => [{ address: '127.0.0.1' }, { address: '::1' }];
    expect(await openHosts(here)).toEqual([]);
    const one = async (host) => (host === 'api.stripe.com' ? [{ address: '127.0.0.1' }, { address: '203.0.113.7' }] : here());
    expect(await openHosts(one)).toEqual(['api.stripe.com']);
    // A name that does not resolve at all cannot be reached either, but nobody put it on this machine: the fence is not up.
    expect(await openHosts(async () => { throw new Error('ENOTFOUND'); })).toEqual(hosts());
  });
});

describe('the roads', () => {
  const source = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).map((entry) => {
    const file = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return entry.name === '__tests__' ? '' : source(file);
    return /\.tsx?$/.test(entry.name) ? read(file) : '';
  }).join('\n');
  const navigators = source('src/navigation');
  const app = source('src');

  it('walk only pages the shipping navigators have', () => {
    expect(roads.length).toBeGreaterThan(0);
    for (const { page, route } of roads.flatMap((road) => road.steps)) {
      expect([page, new RegExp(`name=["']${route}["']`).test(navigators)]).toEqual([page, true]);
    }
  });

  const button = (id, code = app) => {
    const said = (name) => code.includes(`"${name}"`) || code.includes(`'${name}'`);
    // The foot of a page is named after the page: `${testID}-footer`.
    const foot = [...code.matchAll(/`\$\{testID\}(-[a-z-]+)`/g)].some((m) => id.endsWith(m[1]) && said(id.slice(0, -m[1].length)));
    // A button of a list has its number at the end, set-done-0-1 is `set-done-${...}` in the code, or its name: those are named here.
    const begins = { 'file-card-food': 'file-card-', 'you-row-Settings': 'you-row-', 'line-weight': 'line-', 'line-weight-field': 'line-' }[id] ?? id.match(/^(.*?-)\d+(-\d+)*$/)?.[1];
    return said(id) || foot || (begins !== undefined && code.includes(`\`${begins}\${`));
  };

  it('press only buttons the app has', () => {
    const ids = [...JSON.stringify(roads).matchAll(/"id":"([^"]+)"/g)].map((m) => m[1]);
    for (const id of new Set(ids)) expect([id, button(id)]).toEqual([id, true]);
  });

  it.each([['plan-assign'], ['plan-next-day'], ['assign-submit'], ['food-day-add'], ['set-done-0-0', 'set-done-'], ['file-card-food', 'file-card-']])(
    'miss %s once the app calls it otherwise, though other names begin like it', (id, name = id) => {
      expect(button(id, app.replaceAll(name, 'other-name-'))).toBe(false);
    });

  const all = roads.flatMap((road) => road.steps);

  it('are red when a search finds nothing: after its pushes each one waits for the thing it looked for', () => {
    const searches = all.flatMap(({ page, do: commands }) => commands.flatMap((command, i) => (
      command.repeat?.while ? [{ page, what: command.repeat.while.notVisible, after: commands.slice(i + 1) }] : [])));
    expect(searches.length).toBeGreaterThan(10);
    for (const { page, what, after } of searches) {
      expect([page, after]).toEqual([page, expect.arrayContaining([{ extendedWaitUntil: { visible: what, timeout: 60000 } }])]);
    }
  });

  it('lift the Food card of a file clear of the pinned "Message Riley" before they press it', () => {
    const { do: commands } = all.find(({ page }) => page === 'client-food');
    const press = commands.findIndex(({ tapOn }) => tapOn?.id === 'file-card-food');
    expect(commands.slice(0, press)).toContainEqual({ extendedWaitUntil: { visible: { id: 'file-card-food', above: { id: 'file-footer' } }, timeout: 60000 } });
  });

  it('find the water row of Food by its spoken name too, open Settings by its own row, and end the workout on a Train that is done', () => {
    const ends = all.find(({ page }) => page === '04-food-end').do.flatMap(({ scrollUntilVisible: s }) => (s ? [s.element.text] : []));
    expect(ends.some((words) => new RegExp(`^${words}$`).test("Water, 67 of 100 ounces. Show today's water"))).toBe(true);
    const settings = all.find(({ page }) => page === 'tour-settings').do;
    expect(settings.filter(({ tapOn }) => tapOn).at(-1)).toEqual({ tapOn: { id: 'you-row-Settings' } });
    expect(all.find(({ page }) => page === 'workout-sent').do.at(-1).extendedWaitUntil.visible).toEqual({ id: 'train-see' });
  });

  it('answer the ask for notifications on Home before they look for its tip, which waits for that', () => {
    const home = all.find(({ page }) => page === 'tour-home').do;
    const asked = home.findIndex(({ tapOn }) => tapOn?.optional && new RegExp(`^${tapOn.text}$`).test('Not now'));
    const tip = home.findIndex(({ extendedWaitUntil: w }) => w?.visible.includes('Ask me about your plan any time'));
    expect(asked).toBeGreaterThan(0);
    expect(tip).toBe(asked + 1);
  });

  it('end the tour on Home, by its name and by the button that only Home has', () => {
    const end = all.find(({ page }) => page === 'tour-end');
    expect(end.route).toBe('HomeMain');
    expect(end.do.at(-1).extendedWaitUntil?.visible).toContain('Message Sam');
  });

  it('take the ten pages of the stand-in: the words that must be there, a picture, the end, a picture', () => {
    const pages = roads.filter((road) => /^\d\d-/.test(road.name));
    expect(pages.map((road) => road.open)).toEqual([
      '01-home', '02-roman', '03-workout', '04-food', '05-messages', '07-shopping', '08-recipe', '06-coach-overview', '09-book', '10-program']);
    for (const road of pages) expect(road.steps).toHaveLength(2);
    expect(JSON.stringify(pages[0].steps)).toContain('8,412');
  });

  it('go where a client and a coach go: food, a workout, messages, Roman, the calendar, every tip; a client, food and a workout for that client', () => {
    const names = (who) => roadsOf(who).map((road) => road.name).filter((name) => !/^\d\d-/.test(name));
    expect(names('client')).toEqual(['food', 'workout', 'messages', 'tour', 'roman', 'calendar']);
    expect(names('coach')).toEqual(['coach-gives-food', 'coach-gives-workout', 'coach-client', 'coach-messages', 'coach-calendar']);
    const tips = [...read('src/tour/tourTips.ts').matchAll(/^  (\w+): \(/gm)].map((m) => m[1]).filter((id) => id !== 'community'); // the stand-in has no space
    expect(tips).toHaveLength(5);
    const tour = roads.find((road) => road.name === 'tour').steps.map((step) => step.page);
    expect(tour).toEqual(expect.arrayContaining(tips.map((id) => `tour-${id}`)));
  });

  it('look on every page for the words that say something failed, read from the web pictures own list', () => {
    expect(read('scripts/capture-screenshots-web.js')).toContain(TROUBLE);
    const { flow, names } = flowOf(roads[0], 0, 'http://127.0.0.1:1');
    expect(flow.match(/"assertNotVisible"/g)).toHaveLength(names.length);
    expect(flow).toContain('/open/01-home');
  });

  it('call it trouble when a page says the phone is offline, or that a thing is not available right now', () => {
    const lines = ['src/components/OfflineBanner.tsx', 'src/screens/client/calendar/calendarWeekCopy.ts', 'src/components/roman/romanVoice.ts']
      .flatMap((file) => [...read(file).matchAll(/'([^'\n]*(?:You are offline|not available right now)[^'\n]*)'/g)].map((m) => m[1]));
    expect(lines.length).toBeGreaterThan(3);
    for (const line of lines) expect([line, new RegExp(TROUBLE, 'i').test(line)]).toEqual([line, true]);
  });
});

describe('what comes back', () => {
  const step = (page, found, at) => ({ road: 'food', page, route: 'FoodDay', phone: 'large', walk: 'client', found, seconds: 2, picture: `${at}.png` });
  const run = (over = {}) => ({
    steps: [step('food-day', true, 1), step('food-search', true, 2)], videos: ['client-large.mp4'],
    log: 'x [stand-in] sign-in kept: no\ny [screenshot mock] no route for GET /a\n[screenshot mock] no route for GET /a\n'
      + 'z [stand-in] sign-in kept: yes\n[screenshot mock] no route for POST /b',
    ...over,
  });
  const write = (given) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'walk-')); return { dir, faults: report(dir, given) }; };

  it('is green when every step was found, and lists each missing answer once', () => {
    const { dir, faults } = write(run());
    expect(faults).toEqual([]);
    expect(fs.readFileSync(path.join(dir, 'missing.txt'), 'utf8')).toBe('GET /a\nPOST /b\n');
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'walk.json'), 'utf8')).steps).toHaveLength(2);
    expect(fs.readFileSync(path.join(dir, 'index.html'), 'utf8')).toContain('client-large.mp4');
  });

  it('is red and names the page when a step was not found, and keeps the pictures so far', () => {
    const { dir, faults } = write(run({ steps: [step('food-day', true, 1), step('food-search', false, 2)] }));
    expect(faults).toEqual(['food: "food-search" (FoodDay) did not come up on the large phone']);
    expect(fs.readFileSync(path.join(dir, 'index.html'), 'utf8')).toContain('1.png');
  });

  it('says at the top of the page what it is not, and shows no time that reads like the speed of the app', () => {
    const page = fs.readFileSync(path.join(write(run()).dir, 'index.html'), 'utf8');
    const top = page.slice(0, page.indexOf('<table'));
    for (const words of ['made up', 'the camera', 'notices', 'Sign in with Apple', 'Apple Health', 'paying', 'speed', 'the live server',
      'Not walked: signing in and up, Money, Community']) expect(top).toContain(words);
    expect(page).not.toMatch(/\d s</);
  });

  it('says it when a road stopped once and went through the second time', () => {
    const { dir, faults } = write(run({ steps: [step('food-day', true, 1), { ...step('food-search', true, 2), stoppedOnce: true }] }));
    expect(faults).toEqual([]);
    const line = 'food: "food-search" did not come up on the large phone at first; the second time it did';
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'walk.json'), 'utf8')).secondTime).toEqual([line]);
    expect(fs.readFileSync(path.join(dir, 'index.html'), 'utf8')).toContain('the second time it did');
    expect(write(run({ steps: [{ ...step('food-search', false, 2), stoppedOnce: true }] })).faults).toHaveLength(1);
  });

  it.each([
    ['a sign-in that a restart forgets', { log: '[stand-in] sign-in kept: no\n[stand-in] sign-in kept: no' }, /sign-in/],
    ['no line of the app at all', { log: '' }, /sign-in/],
    ['no video', { videos: [] }, /video/],
    ['no step', { steps: [] }, /no step/],
  ])('is red with %s', (_what, over, words) => {
    expect(write(run(over)).faults.join('\n')).toMatch(words);
  });
});
