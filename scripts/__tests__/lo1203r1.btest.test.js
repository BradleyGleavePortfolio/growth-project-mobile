/** Seat LO, round 1 of growth-project-mobile#1203: what the owner gets from a walk, held against the merged tree. Throwaway. */
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { TROUBLE, flowOf, roadsOf } = require('../ios-walk/roads');
const { report } = require('../ios-walk/report');

const ROOT = path.resolve(__dirname, '..', '..');
const roads = ['client', 'coach'].flatMap((who) => roadsOf(who).map((road) => ({ who, ...road })));

describe('a green walk cannot hide an empty or untrue page', () => {
  it('LO-C2: a page that says the phone is offline is trouble', () => {
    expect('You are offline. Only previously loaded calendar items are shown.').toMatch(new RegExp(TROUBLE, 'i'));
  });

  it('LO-C3: a step that acts or looks for a thing ends by waiting for what must stand there', () => {
    const open = roads.filter((road) => !/^\d\d-/.test(road.name)).flatMap((road) => road.steps
      .filter((step, i) => i === road.steps.length - 1 && !step.do[step.do.length - 1].extendedWaitUntil)
      .map((step) => `${road.who}/${road.name}/${step.page}`));
    expect(open).toEqual([]);
  });

  it('every step still carries the look for words of trouble before its picture', () => {
    for (const road of roads) expect(flowOf(road, 0, 'http://127.0.0.1:1').flow.match(/"assertNotVisible"/g)).toHaveLength(road.steps.length);
  });
});

describe('the words the walk presses and waits for are in the app of this tree', () => {
  const src = execFileSync('git', ['ls-files', 'src'], { cwd: ROOT, encoding: 'utf8' }).split('\n')
    .filter((f) => /\.tsx?$/.test(f) && !/__tests__|testSupport/.test(f)).map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
  it.each(['Finish workout', 'Add 30 seconds', 'Message text', 'Send message', 'Message Roman', 'Search your clients', 'Search clients',
    'Assign to clients', 'Each client gets their own copy', 'Full profile', 'Search foods...', 'Tap your first day', 'choose one thing you have eaten',
    'This is the single habit', 'will see it in your conversation', 'That is everything', 'win this week', 'active clients'])('%s', (words) => {
    expect(src).toContain(words);
  });
});

describe('index.html, the one page the owner opens', () => {
  const step = { road: 'food', page: 'food-day', route: 'Log', phone: 'large', walk: 'client', found: true, seconds: 78.8, picture: '1.png' };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lo-'));
  report(dir, { steps: [step], videos: ['client-large.mp4'], log: '[stand-in] sign-in kept: yes\n[stand-in] sign-in kept: yes' });
  const page = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  it('LO-C4: says that the people are made up and what a simulated iPhone does not show', () => {
    expect(page).toMatch(/made.up/i);
    expect(page).toMatch(/speed|camera/i);
  });
});
