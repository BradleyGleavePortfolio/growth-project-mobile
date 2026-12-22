/**
 * STORE-CAPTURE-M: what the App Store frames say is true of one day. The demo data is read the way the screens read it
 * (the real api helpers over the screenshot mock, then the app's own rules), at the clock the capture sets and at others,
 * so no number in frames 01, 04 and 06 contradicts another one.
 *
 * STORE-CAPTURE-2-M: it is the same day in every time zone. The clocks below carry no zone, so they are the phone's own
 * clock wherever this runs, and the Food and Fasting cases run in four zones. The capture itself runs in UTC, where
 * FRAME_CLOCK is the moment it sets (captureDriver.test.ts holds the two together).
 */
import * as vm from 'vm';

const FRAME_CLOCK = '2026-05-02T17:00:00'; // scripts/capture-screenshots-web.js
const REAL_TIMERS = ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate',
  'nextTick', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'hrtime', 'performance'] as const;

// The SDK starts a cleanup interval each time it loads, which keeps Jest from exiting; no DSN is set, so nothing reports.
jest.mock('@sentry/react-native', () => ({
  init: jest.fn(), captureException: jest.fn(), captureMessage: jest.fn(), addBreadcrumb: jest.fn(), setUser: jest.fn(),
}));

const load = () => ({
  fixtures: require('../fixtures') as typeof import('../fixtures'),
  screens: require('../screens') as typeof import('../screens'),
  services: require('../../services/api') as typeof import('../../services/api'),
  meals: require('../../api/mealTemplatesApi') as typeof import('../../api/mealTemplatesApi'),
  entry: require('../../utils/log/dailyEntry') as typeof import('../../utils/log/dailyEntry'),
  day: require('../../utils/log/foodDay') as typeof import('../../utils/log/foodDay'),
  timeline: require('../../utils/log/foodTimeline') as typeof import('../../utils/log/foodTimeline'),
  tiles: require('../../components/home/rings/homeTiles') as typeof import('../../components/home/rings/homeTiles'),
  coachHome: require('../../screens/coach/home-v11/homeDay') as typeof import('../../screens/coach/home-v11/homeDay'),
  useCoachHome: require('../../screens/coach/home-v11/useCoachHomeV11') as typeof import('../../screens/coach/home-v11/useCoachHomeV11'),
  commandCenter: require('../../services/commandCenterApi') as typeof import('../../services/commandCenterApi'),
  needsYou: require('../../utils/coach/needsYou') as typeof import('../../utils/coach/needsYou'),
  roster: require('../../utils/coach/clientRoster') as typeof import('../../utils/coach/clientRoster'),
  coachStore: require('../../store/coachStore') as typeof import('../../store/coachStore'),
  date: require('../../utils/date') as typeof import('../../utils/date'),
});

/** The fixtures and the mock loaded fresh at `clock` (null: this moment), as the capture loads them at its own. */
function openAt(clock: string | null) {
  jest.resetModules();
  jest.useFakeTimers({ doNotFake: [...REAL_TIMERS], ...(clock ? { now: new Date(clock) } : {}) });
  (require('../mockAdapter') as typeof import('../mockAdapter')).installAxiosMockAdapter();
  return load();
}

const prevMode = process.env.EXPO_PUBLIC_SCREENSHOT_MODE;
beforeAll(() => { process.env.EXPO_PUBLIC_SCREENSHOT_MODE = '1'; });
afterEach(() => jest.useRealTimers());
afterAll(() => {
  if (prevMode === undefined) delete process.env.EXPO_PUBLIC_SCREENSHOT_MODE;
  else process.env.EXPO_PUBLIC_SCREENSHOT_MODE = prevMode;
});

async function foodDay() {
  const m = openAt(FRAME_CLOCK);
  const { data } = await m.services.logApi.getDaily('2026-05-02');
  const logs = (data.entries as Parameters<typeof m.entry.foodLogFromDailyEntry>[0][])
    .map((e) => m.entry.foodLogFromDailyEntry(e, '2026-05-02'));
  const plan = await m.meals.mealTemplatesApi.todayForClient('2026-05-02');
  const day = m.day.buildPlanDay(plan.data.assignments.map((a) => a.daily_meal_plan), logs);
  return { m, data, logs, day };
}

describe('04-food: the day the client logged', () => {
  it('has no extras: every food logged ticks off its own plan meal, as planned', async () => {
    const { logs, day } = await foodDay();
    expect(day.extras.map((l) => l.foodName)).toEqual([]);
    const done = day.slots.filter((s) => s.logs.length > 0);
    expect(done.map((s) => s.label)).toEqual(['Breakfast', 'Lunch', 'Snack']);
    expect(done.map((s) => s.status)).toEqual(['Logged as planned', 'Logged as planned', 'Logged as planned']);
    expect(done.flatMap((s) => s.logs.map((l) => l.id)).sort()).toEqual(logs.map((l) => l.id).sort());
    // The text the capture waits for (screens.ts).
    expect(done[0].name).toBe('Oats with berries');
  });

  it('shows nothing twice, and a done meal has the numbers of its log', async () => {
    const { day } = await foodDay();
    const names = [...day.slots.map((s) => s.name), ...day.extras.map((l) => l.foodName)];
    expect(names).toHaveLength(4);
    expect(new Set(names).size).toBe(names.length);
    for (const s of day.slots) {
      for (const l of s.logs) {
        expect([s.name, s.kcal, s.protein, s.carbs, s.fat]).toEqual([l.foodName, l.calories, l.protein, l.carbs, l.fat]);
      }
    }
  });

  it('logs nothing later than the clock in the picture, and dinner is what is up next', async () => {
    const { m, data, day } = await foodDay();
    for (const e of data.entries as { logged_at: string }[]) {
      expect(new Date(e.logged_at).getTime()).toBeLessThanOrEqual(new Date(FRAME_CLOCK).getTime());
    }
    expect(m.day.nextSlot(day)?.label).toBe('Dinner');
    const now = new Date(FRAME_CLOCK);
    const items = m.timeline.buildTimeline({ day, nowMin: now.getHours() * 60 + now.getMinutes() });
    expect(items.map((i) => (i.kind === 'slot' ? i.slot.label : i.kind))).toEqual(['Breakfast', 'Lunch', 'Snack', 'now', 'Dinner']);
  });
});

it('01-home: the last fast ended before breakfast, and no meal was logged inside a fast', async () => {
  const m = openAt(FRAME_CLOCK);
  const { data } = await m.services.fastingApi.getHistory(10);
  const rows = data as { start_time: string; end_time: string }[];
  expect(m.tiles.fastingTile(rows, Date.now())).toEqual(expect.objectContaining({ value: '12 h', prompt: false }));
  for (const l of m.fixtures.DEMO_FOOD_LOGS) {
    const at = Date.parse(l.logged_at);
    // A row with no end is a fast still running, so every later meal is inside it.
    expect(rows.filter((r) => at > Date.parse(r.start_time) && (!r.end_time || at < Date.parse(r.end_time)))).toEqual([]);
  }
});

// Jest gives a test file its own copy of process.env; only the real one moves the zone that Date and Intl read.
const realEnv = (vm.runInThisContext('process') as NodeJS.Process).env;

describe.each(['UTC', 'America/New_York', 'America/Los_Angeles', 'Asia/Tokyo'])('with the machine in %s', (zone) => {
  const prevZone = realEnv.TZ;
  beforeAll(() => { realEnv.TZ = zone; });
  afterAll(() => { if (prevZone === undefined) delete realEnv.TZ; else realEnv.TZ = prevZone; });

  it('04-food: the meals, the clock and dinner read the same', async () => {
    const { m, data, day } = await foodDay();
    expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone); // the zone did move
    const now = new Date();
    const items = m.timeline.buildTimeline({ day, nowMin: now.getHours() * 60 + now.getMinutes() });
    expect(items.map((i) => `${i.min == null ? '' : m.timeline.clockOf(i.min)} ${i.kind === 'slot' ? i.slot.label : i.kind}`.trim()))
      .toEqual(['8:12 am Breakfast', '1:04 pm Lunch', '4:30 pm Snack', '5:00 pm now', 'Dinner']);
    // Logged today, the day the picture names.
    for (const e of data.entries as { logged_at: string }[]) {
      expect(m.date.bucketDateLocal(new Date(e.logged_at))).toBe('2026-05-02');
    }
  });

  it('01-home: the last fast reads the same, and no meal was logged inside a fast', async () => {
    const m = openAt(FRAME_CLOCK);
    const { data } = await m.services.fastingApi.getHistory(10);
    const rows = data as { start_time: string; end_time: string }[];
    expect(m.tiles.fastingTile(rows, Date.now())).toEqual(expect.objectContaining({ value: '12 h', sub: 'Last fast. Window closes 8:00 pm.' }));
    const meals = m.fixtures.DEMO_FOOD_LOGS.map((l) => Date.parse(l.logged_at));
    expect(rows.filter((r) => meals.some((at) => at > Date.parse(r.start_time) && at < Date.parse(r.end_time)))).toEqual([]);
  });
});

it('01-home: the day\'s target is the client\'s own, 2,200 kcal and 165 g of protein', async () => {
  const m = openAt(FRAME_CLOCK);
  const { data: target } = await m.services.default.get('/me/macros/current');
  const p = m.fixtures.DEMO_USER.profile!;
  expect(target).toEqual({ calories_kcal: p.calorie_target, protein_g: p.protein_target, carbs_g: p.carbs_target, fats_g: p.fat_target });
  expect(target).toEqual({ calories_kcal: 2200, protein_g: 165, carbs_g: 230, fats_g: 70 });
});

it('01-home: two of the three habits are done today, and the water for one of them is in', async () => {
  const m = openAt(FRAME_CLOCK);
  const today = m.date.getTodayString();
  const { data: rows } = await m.services.habitsApi.getAll();
  const { data: logs } = await m.services.habitsApi.getLogs(today);
  expect(m.tiles.habitsTile(rows, logs, today)).toEqual(expect.objectContaining({ value: '2', small: 'of 3' }));
  // Each tick is one of today's own habits, the client's own.
  const ids = (rows as { id: string }[]).map((h) => h.id);
  for (const l of logs as { habit_id: string; user_id: string; date: string }[]) {
    expect(ids).toContain(l.habit_id);
    expect([l.user_id, l.date]).toEqual([m.fixtures.DEMO_USER.id, today]);
  }
  // Hydrate is one of them, so the day's water reaches its eight glasses (WaterTracker: whole glasses of 8 oz).
  const hydrate = m.fixtures.DEMO_HABITS.find((h) => h.name === 'Hydrate')!;
  expect((logs as { habit_id: string }[]).map((l) => l.habit_id)).toContain(hydrate.id);
  expect(Math.floor(m.fixtures.DEMO_DAILY_TOTAL_ML / 29.5735 / 8)).toBeGreaterThanOrEqual(hydrate.target_value!);
});

it('02-roman: the answer comes after the last meal it counts, and before the clock in the picture', () => {
  const { fixtures: f } = openAt(FRAME_CLOCK);
  const lastMeal = Math.max(...f.DEMO_FOOD_LOGS.map((l) => Date.parse(l.logged_at)));
  const [answer, question] = f.DEMO_ROMAN_MESSAGES;
  expect([question.role, answer.role]).toEqual(['user', 'roman']);
  expect(Date.parse(question.createdAt)).toBeGreaterThan(lastMeal);
  expect(Date.parse(answer.createdAt)).toBeGreaterThan(Date.parse(question.createdAt));
  expect(Date.parse(answer.createdAt)).toBeLessThanOrEqual(new Date(FRAME_CLOCK).getTime());
});

it('the demo words use one spelling, the American one, and write no date day first', () => {
  const { fixtures: f, screens } = openAt(FRAME_CLOCK);
  const words = JSON.stringify([Object.values(f).filter((v) => typeof v !== 'function'), f.demoCoachDay(), screens.SCREENSHOT_TARGETS]);
  expect(words.match(/\w*(?:dialled|travell|colour|favour|flavour|programme|centre|litre|organis|recognis|yoghurt)\w*/gi)).toBeNull();
  expect(words.match(/\b\d{1,2}(?:st|nd|rd|th)? (?:Jan|Feb|Mar|Apr|May|June?|July?|Aug|Sep|Oct|Nov|Dec)[a-z]*\b/g)).toBeNull();
});

it('06-coach-overview: the day comes only when the app asks for it, as on the server', async () => {
  const { services } = openAt(FRAME_CLOCK);
  const url = '/coach/command-center/overview';
  const { data: plain } = await services.default.get(url);
  expect(plain).not.toHaveProperty('home');
  const { data: asked } = await services.default.get(url, { params: { include: 'home' } });
  expect(asked).toEqual({ ...plain, home: expect.objectContaining({ wins: expect.any(Object), rings: expect.any(Object) }) });
});

it('06-coach-overview: the earnings add up, from the clients on the roster', async () => {
  const { services, fixtures: f } = openAt(FRAME_CLOCK);
  const { data: money } = await services.default.get('/v1/coach/money/summary', { params: { from: '2026-05-01', to: '2026-05-02' } });
  const t = money.totals;
  expect(t.net_cents).toBe(t.gross_cents - t.processing_cents - t.platform_fee_cents - t.head_coach_split_cents - t.refunded_cents);
  expect(t.net_cents).toBe(285000);
  const { clients } = f.demoCoachDay();
  expect([t.charge_count, money.recurring.paying_clients]).toEqual([clients.length, clients.length]);
  const { data: ltv } = await services.default.get('/coach/command-center/ltv-metrics');
  expect([ltv.active_client_count, ltv.mrr_cents]).toEqual([clients.length, money.recurring.mrr_cents]);
});

// The picture's own clock, a morning before the fast ends and before Monday's day has filled in, and this moment.
const CLOCKS: [string, string | null][] = [
  ['the clock in the picture', FRAME_CLOCK], ['early on a Monday', '2026-05-04T06:30:00'], ['this moment', null],
];

describe.each(CLOCKS)('at %s', (_name, clock) => {
  it('01-home: every fast is finished, so the Fasting tile shows the last one and never a running one', async () => {
    const m = openAt(clock);
    const { data } = await m.services.fastingApi.getHistory(10);
    const rows = data as import('../../components/home/rings/homeTiles').FastRow[];
    expect(rows.length).toBeGreaterThan(0);
    const now = Date.now();
    for (const r of rows) {
      expect(r.end_time).toEqual(expect.any(String));
      expect(Date.parse(r.start_time as string)).toBeLessThan(Date.parse(r.end_time as string));
      expect(Date.parse(r.end_time as string)).toBeLessThanOrEqual(now);
    }
    // A running fast reads "of N h" beside its time.
    expect(m.tiles.fastingTile(rows, now).small).toBe('');
  });

  it('06-coach-overview: the day has one win, Riley\'s, and it is the set the workout frame shows', async () => {
    const m = openAt(clock);
    const { home } = await m.coachHome.fetchOverviewWithHome();
    expect(home?.wins.count).toBe(1);
    expect(home?.wins.items).toHaveLength(1);
    const win = home!.wins.items[0];
    const [bench] = JSON.parse(m.fixtures.DEMO_WORKOUT_PARAMS.exercises) as { exerciseName: string; weightLbs: number; reps: number }[];
    expect(win).toEqual(expect.objectContaining({
      kind: 'lifting_best', client_id: m.fixtures.DEMO_USER.id, client_name: 'Riley Hartwell',
      exercise: bench.exerciseName, weight_lbs: bench.weightLbs, reps: bench.reps,
    }));
    expect(m.coachHome.winLine(win)).toBe('Riley set a best: Bench press, 135 lb for 8');
    // The server counts this week's wins only, Monday to now.
    const now = new Date();
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
    expect(Date.parse(win.at)).toBeGreaterThanOrEqual(monday.getTime());
    expect(Date.parse(win.at)).toBeLessThanOrEqual(now.getTime());
  });

  it('06-coach-overview: the three rings follow the server\'s rules (coach-home-day.ts)', async () => {
    const m = openAt(clock);
    const { overview, home } = await m.coachHome.fetchOverviewWithHome();
    const { data: risk } = await m.commandCenter.commandCenterApi.getAtRisk();
    const rings = home?.rings;
    if (!rings) throw new Error('the coach Home has no rings');
    for (const r of m.coachHome.ringSpecs(rings)) {
      expect(r.of).toBeGreaterThan(0);
      expect(r.done).toBeGreaterThan(0);
    }
    expect(rings.check_ins.reviewed).toBeLessThanOrEqual(rings.check_ins.submitted);
    // pending_actions is every check-in still waiting for review: with none, today's are all reviewed. One check-in a
    // client a day, and active_today is the clients who checked in over the last 24 hours, which holds today's.
    expect(overview.pending_actions).toBe(0);
    expect(rings.check_ins.reviewed).toBe(rings.check_ins.submitted);
    expect(rings.check_ins.submitted).toBeLessThanOrEqual(overview.active_today);
    expect(rings.replies.answered).toBeLessThanOrEqual(rings.replies.received);
    // Reach-outs: the at-risk clients, up to five, and which of them the coach reached today.
    const atRisk = risk.items.map((r) => r.user_id);
    expect(risk.total_at_risk).toBe(atRisk.length);
    expect(overview.at_risk_count).toBe(atRisk.length);
    expect(rings.reach_outs.goal).toBe(Math.min(5, atRisk.length));
    const reached = rings.reach_outs.contacted_ids ?? [];
    expect(rings.reach_outs.contacted).toBe(Math.min(reached.length, rings.reach_outs.goal));
    expect(reached.filter((id) => !atRisk.includes(id))).toEqual([]);
  });

  it('06-coach-overview: 14 clients, Riley alone needs the coach, and the unread count agrees with itself', async () => {
    const m = openAt(clock);
    const { overview } = await m.coachHome.fetchOverviewWithHome();
    await m.coachStore.useCoachStore.getState().loadClients(m.fixtures.DEMO_USER.coach_id!, 'active');
    const { clients } = m.coachStore.useCoachStore.getState();
    expect(overview.roster_size).toBe(14);
    expect(clients).toHaveLength(overview.roster_size);
    expect(new Set(clients.map((c) => c.id)).size).toBe(clients.length);
    // Every row carries its day block, and no log is dated after today.
    expect(clients.filter((c) => !c.activity?.lastActiveOn)).toEqual([]);
    const today = m.date.getTodayString();
    expect(clients.filter((c) => (c.activity?.lastActiveOn ?? '') > today)).toEqual([]);
    // Riley logged the three meals of 04-food today, so Riley's row says today.
    expect(clients.find((c) => c.id === m.fixtures.DEMO_USER.id)?.activity?.lastActiveOn).toBe(today);

    const { data: unread } = await m.services.coachApi.getUnreadCounts();
    const byClient = unread.by_client as Record<string, number>;
    expect(Object.values(byClient).reduce((a, b) => a + b, 0)).toBe(unread.total);
    expect(overview.unread_messages).toBe(unread.total);
    // The messages frame shows what the client wrote and the coach has not opened yet.
    expect(byClient).toEqual({ [m.fixtures.DEMO_USER.id]: m.fixtures.DEMO_MESSAGES.filter((x) => x.sender_role === 'client').length });

    const { needs, steady } = m.useCoachHome.needsAndSteady(clients, byClient, new Date());
    expect(needs.map((r) => m.roster.rosterDisplayName(r.client))).toEqual(['Riley Hartwell']);
    const lead = m.needsYou.needsLead(m.needsYou.needsYouAreas(needs, byClient, []));
    expect(lead).toEqual(expect.objectContaining({ kind: 'client', row: expect.objectContaining({ client: expect.objectContaining({ firstName: 'Riley' }) }) }));
    // "All 14 clients" is the one who needs you and the steady ones under it.
    expect(needs.length + steady.count).toBe(overview.roster_size);
    expect(steady.loggedToday).toBeGreaterThan(0);

    // The at-risk clients the Reach-outs ring counts are on this roster.
    const { data: risk } = await m.commandCenter.commandCenterApi.getAtRisk();
    const ids = clients.map((c) => c.id);
    expect(risk.items.map((r) => r.user_id).filter((id) => !ids.includes(id))).toEqual([]);
  });
});
