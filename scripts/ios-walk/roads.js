/**
 * The roads a walk takes, as data. A road is one start of the app on one page of the stand-in (src/screenshots); a step
 * is what a person does next, the page that must then stand there, and one picture. A thing is found by its testID, else
 * by the words on it, never by its place on the glass. `route` is the page's name in the shipping navigator, which
 * scripts/__tests__/iosSimulatorWalk.test.js holds against the navigators. `do` is Maestro's own language.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const APP = 'com.growthproject.app';
const ROOT = path.resolve(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

/** What the app says when a read failed: the one list, kept with the web pictures. */
const TROUBLE = read('scripts/capture-screenshots-web.js').match(/const TROUBLE = \/(.+)\/i;/)[1];

const screens = { exports: {} };
vm.runInNewContext(ts.transpileModule(read('src/screenshots/screens.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText, { exports: screens.exports });

const plain = (words) => words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wait = (visible) => ({ extendedWaitUntil: { visible, timeout: 60000 } });
/** Waits until the words are on the page, alone or inside a longer line. Several: any one of them. After an act, wait for
 * words that only the act brings: iOS also calls a thing visible when the keyboard lies over it. */
const see = (...words) => wait(`[\\s\\S]*(${words.map(plain).join('|')})[\\s\\S]*`);
const toEnd = { repeat: { times: 5, commands: [{ swipe: { start: '50%,70%', end: '50%,25%', duration: 250 } }] } };

/** A measure as it is drawn, and as the phone speaks it: the walker reads the spoken name of a row ("67 of 100 ounces"). */
const spoken = (words) => (/ oz$/.test(words) ? [words, words.replace(/oz$/, 'ounces')] : [words]);

/** The ten pages of the stand-in: a picture of the top; then every word that must be there, the end of the page, a picture. */
const pagesOf = (audience) => screens.exports.SCREENSHOT_TARGETS.filter((t) => t.audience === audience).map((t) => {
  const words = [[t.readyText, t.readyTextSwitchOn].filter(Boolean), ...(t.alsoReadyText ?? []).map(spoken)];
  // On a small phone some of them are below the glass: scrolled to, down and then up again, for the list is not in the
  // order of the page.
  const find = (any) => [['DOWN', true], ['UP', false]].map(([direction, optional]) => ({ scrollUntilVisible: {
    element: { text: see(...any).extendedWaitUntil.visible }, direction, optional, timeout: 15000, speed: 60, visibilityPercentage: 50 } }));
  return { name: t.slug, open: t.slug, steps: [
    { page: t.slug, route: t.route, do: [see(...words.flat())] },
    { page: `${t.slug}-end`, route: t.route, do: [...words.flatMap(find), toEnd] },
  ] };
});

const tap = (id) => ({ tapOn: { id } });
const seeId = (id) => wait({ id });
const press = (words) => ({ tapOn: see(words).extendedWaitUntil.visible });
const row = (words) => ({ text: `${plain(words)}(,.*)?` });
/** A tab of the bar, or a button whose whole name is given. */
const whole = (words) => ({ tapOn: row(words).text });
const type = (words) => ({ inputText: words });
/** Scrolls down, a short slow push at a time, until its top is above what is pinned to the foot of the page (the tab bar,
 * or the bar given); then a little more, for a thing that only peeks out over the foot is tapped in its middle, the foot.
 * The pushes stop after 25 and never fail, so the wait at the end does: a thing that is not on the page is red. */
const push = (end) => ({ swipe: { start: '50%,58%', end, duration: 700 } });
const to = (what, foot = row('Home')) => {
  const thing = { ...(typeof what === 'string' ? { id: what } : what), above: foot };
  return [{ repeat: { times: 25, while: { notVisible: thing }, commands: [push('50%,38%')] } }, push('50%,48%'), wait(thing)];
};
const step = (page, route, ...what) => ({ page, route, do: what.flat() });

const SETTINGS = 'you-row-Settings'; // the row of You, not the heading of the same name over it
const CLIENT = [
  { name: 'food', open: '04-food', steps: [
    step('food-day', 'FoodDay', see('Oats with berries')),
    step('food-add', 'FoodDay', to('food-day-add'), tap('food-day-add'), see('Search foods...')),
    step('food-search', 'FoodDay', press('Search foods...'), type('banana'), see('Banana, raw')),
    step('food-portion', 'FoodDay', press('Banana, raw'), seeId('quantity-log-food')),
    step('food-saved', 'FoodDay', tap('quantity-log-food'), see('Banana, raw added to Dinner')),
  ] },
  { name: 'workout', open: '01-home', steps: [
    step('train', 'WorkoutMain', see('Message Sam'), whole('Train'), seeId('train-start')),
    step('workout-start', 'WorkoutAssignmentDetail', tap('train-start'), see('8 exercises')),
    step('workout-live', 'ActiveWorkout', tap('line-button'), see('Set 1 of 3')),
    step('workout-weight', 'ActiveWorkout', tap('line-weight'), { eraseText: 5 }, type('140'), wait({ id: 'line-weight-field', text: '140' })),
    step('workout-set-done', 'ActiveWorkout', tap('line-button'), see('Start set 2')),
    step('workout-dots', 'ActiveWorkout', tap('line-dots'), see('Save for later')),
    step('workout-finished', 'ActiveWorkout', tap('line-finish'), see('Send to Sam')),
    step('workout-sent', 'WorkoutMain', tap('line-button'), see('2 of 4 done'), seeId('train-see')), // done for today: no Start, "See the workout"
  ] },
  { name: 'messages', open: '05-messages', steps: [
    step('message-typed', 'Messages', see('Traveling Thursday'), press('Message text'),
      type('Legs are sore after Monday, so I took it easy on the squats today. Can we swap the lunges for step ups this week?'), see('step ups this week?')),
    step('message-sent', 'Messages', press('Send message'), see('Message: Legs are sore')),
  ] },
  // Roman's three pages and tips (src/tour/tourTips.ts), brought back in Settings: the pages over Home first, then one card
  // on each page the first time it is opened, and Home's after another one. "Got it" is tapped once; the others end when the tab is left.
  { name: 'tour', open: '01-home', steps: [
    step('tour-settings', 'Settings', see('Message Sam'), whole('You'), to(SETTINGS), tap(SETTINGS), to('tutorial-settings-button')),
    step('tour-story', 'HomeMain', tap('tutorial-settings-button'), see('I am Roman.')),
    step('tour-story-coach', 'HomeMain', tap('tour-story-next'), see('Sam and Roman')),
    step('tour-story-tips', 'HomeMain', tap('tour-story-next'), see('One thing at a time')),
    step('tour-again', 'HomeMain', tap('tour-story-next'), see('Message Sam')),
    step('tour-train', 'WorkoutMain', whole('Train'), see('This is Train')),
    step('tour-train-read', 'WorkoutMain', tap('tour-tip-ok'), seeId('train-start')),
    step('tour-food', 'FoodDay', whole('Log food'), see('This is Food')),
    step('tour-calendar', 'CalendarHome', whole('Calendar'), see('This is Calendar')),
    step('tour-you', 'MoreIndex', whole('You'), whole('You'), see('This is You')), // the first tap comes back to Settings, the second to the top
    // Home asks for notifications first, and its tip comes once that is answered. A second try finds it answered.
    step('tour-home', 'HomeMain', whole('Home'), { tapOn: { ...row('Not now'), optional: true } }, see('Ask me about your plan any time')),
    step('tour-end', 'HomeMain', tap('tour-tip-ok'), see('Message Sam')),
  ] },
  { name: 'roman', open: '02-roman', steps: [
    step('roman-question', 'RomanChat', see('top of your food log'), press('Message Roman'), type('What is for dinner tonight?'), see('What is for dinner tonight?')),
    step('roman-answer', 'RomanChat', press('Send message'), see('290 kcal for the evening')),
  ] },
  { name: 'calendar', open: '01-home', steps: [step('calendar', 'CalendarHome', see('Message Sam'), whole('Calendar'), see('Weekly call'), to({ text: 'Upper body.*' }))] },
];
const RILEY = 'Riley Hartwell';
const FILE = { id: 'file-footer' }; // "Message Riley", pinned over the client's file
const COPIES = 'Each client gets their own copy'; // the first line pinned to the foot of the program page
const COACH = [
  { name: 'coach-gives-food', open: '06-coach-overview', steps: [
    step('meal-plans', 'ProgramsLibrary', see('win this week'), whole('Programs'), whole('Meal plans'), see('This week')),
    step('day-plan', 'DayPlanBuilder', press('This week'), seeId('plan-assign')),
    step('food-client-typed', 'MealPlanAssign', tap('plan-assign'), seeId('assign-submit'), to({ text: 'Search your clients.*' }, { id: 'assign-submit' }), press('Search your clients'), type('Riley'), see(RILEY)),
    step('food-for-whom', 'MealPlanAssign', { pressKey: 'Enter' }, to(row(RILEY), { id: 'assign-submit' }), press(RILEY), see('Assign to Riley')), // the keyboard away first
    step('food-given', 'DayPlanBuilder', tap('assign-submit'), see('Assigned to Riley')),
  ] },
  { name: 'coach-gives-workout', open: '06-coach-overview', steps: [
    step('programs', 'ProgramsLibrary', see('win this week'), whole('Programs'), see('Upper and lower')),
    step('program', 'ProgramEditor', press('Upper and lower'), see('Assign to clients')),
    step('workout-for-whom', 'ProgramAssign', press('Assign to clients'), see(COPIES), to({ text: 'Search clients.*' }, { text: `${COPIES}.*` }), press('Search clients'), type('Riley'),
      { pressKey: 'Enter' }, to(row(RILEY), { text: `${COPIES}.*` }), press(RILEY), see('Assign to 1 client')),
    step('workout-given', 'ProgramAssign', whole('Assign to 1 client'), see('1 assigned')),
  ] },
  { name: 'coach-client', open: '06-coach-overview', steps: [
    step('clients', 'ClientsList', see('win this week'), whole('Clients'), see('active clients'), to(row(RILEY))),
    step('client-file', 'ClientDetail', whole(RILEY), whole("Open Riley's page"), seeId('file-this-week')),
    step('client-food', 'ClientDetail', to('file-card-food', FILE), tap('file-card-food'), to({ text: 'Oats with berries.*' }, FILE)),
  ] },
  { name: 'coach-messages', open: '06-coach-overview', steps: [
    step('coach-message-typed', 'ClientMessages', see('win this week'), whole('Clients'), see('active clients'), to(row(RILEY)),
      whole(`Reply, ${RILEY}`), see('Traveling Thursday'), press('Message text'),
      type('Good call on the squats. Step ups are in from Monday. Tell me how the knees feel after the first set.'), see('after the first set.')),
    step('coach-message-sent', 'ClientMessages', press('Send message'), see('Message: Good call')),
  ] },
  { name: 'coach-calendar', open: '06-coach-overview', steps: [
    step('coach-calendar', 'CoachBookingInbox', see('win this week'), whole('Calendar'), see('Weekly call')),
    step('coach-calendar-next', 'CoachBookingInbox', whole('Next week'), see('Riley')),
  ] },
];

const roadsOf = (who) => ({ client: [...pagesOf('client'), ...CLIENT], coach: [...pagesOf('coach'), ...COACH] })[who];

/** One road in Maestro's language. `first` is the number of its first step; `helper` hears when a step begins and ends. */
function flowOf(road, first, helper) {
  const tell = (what) => ({ runScript: { file: path.join(__dirname, 'tell.js'), env: { TELL: `${helper}/${what}` } } });
  const names = road.steps.map((step) => step.page);
  const commands = [
    'stopApp', tell(`open/${road.open}`),
    ...road.steps.flatMap((step, i) => [
      tell(`begin/${first + i}`), ...step.do, { waitForAnimationToEnd: { timeout: 4000 } }, { assertNotVisible: `[\\s\\S]*(${TROUBLE})[\\s\\S]*` }, tell(`end/${first + i}`),
    ]),
  ];
  const head = { appId: APP, name: road.name, onFlowComplete: [tell('over')] };
  return { names, flow: `${JSON.stringify(head)}\n---\n${JSON.stringify(commands, null, 1)}\n` }; // JSON is YAML
}

module.exports = { APP, TROUBLE, flowOf, roadsOf };
