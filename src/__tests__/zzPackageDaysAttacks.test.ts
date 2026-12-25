// Sent through the lane only, never committed: attacks c (cases of my own) and e (a phone set to 24 hours).
import * as fs from 'fs';
import * as path from 'path';
import { wordsToKeep, wordsToRead, wordsToShow } from '../screens/coach/payments/contents/messageWords';
import { hourOf, timeOf, sentenceOf } from '../screens/coach/payments/contents/planWords';
const K = '{first_name}';
const no = (w: string) => `${w} cannot be filled in. Write {first name} for the client's name, or take the brackets out.`;
describe('attack c: cases of my own', () => {
  it.each([
    ['Hey {First-Name}', `Hey ${K}`], ['Hey {  name  }', `Hey ${K}`], ['Hey {{{name}}}', `Hey ${K}`], ['Hey {first\nname}', `Hey ${K}`], ['[NAME], hello', `${K}, hello`], ['[first_name]', K],
    ['{first name', '{first name'], ['first name}', 'first name}'], ['{name}{name}', K + K], ['[1] do this [2] do that', '[1] do this [2] do that'], ['({name})', `(${K})`], ['a}{name}{b', `a}${K}{b`],
  ])('kept: %j', (typed, kept) => { expect(wordsToKeep(typed)).toEqual({ kept, wrong: null }); expect(wordsToKeep(wordsToShow(kept)).kept).toBe(kept); });
  it.each([['Hi {last name}', '{last name}'], ['{nombre}, hola', '{nombre}'], ['{\u{1F600}}', '{\u{1F600}}'], ['{name} and {coach}', '{coach}']])('refused: %j', (typed, word) => { expect(wordsToKeep(typed).wrong).toBe(no(word)); });
  it.each([
    ['Hey {name}.', null, 'Hey there.'], ['{name}', null, 'there'], ["{name}'s plan is ready.", null, 'Plan is ready.'], ['Good evening {name}, sleep well.', null, 'Good evening, sleep well.'],
    ['Hello, {name}! Ready?', null, 'Hello! Ready?'], ['One, two. {name}, three.', null, 'One, two. Three.'], ['Hey {name}', 'Zo\u00eb', 'Hey Zo\u00eb'], ['Hey {name}', '\u{1F600}'.repeat(70), `Hey ${'\u{1F600}'.repeat(60)}`],
  ])('read: %j for %j', (typed, name, reads) => { expect(wordsToRead(typed, name)?.join('')).toBe(reads); });
});
describe('attack e: a phone set to 24 hours', () => {
  it('no word of the form or the list is made from the phone\'s own way to write an hour', () => {
    for (const f of ['contents/planWords.ts', 'contents/ContentAttachForm.tsx', 'contents/PushConfirmModal.tsx', 'CoachPackageContentsScreen.tsx'])
      expect(fs.readFileSync(path.resolve(__dirname, '../screens/coach/payments', f), 'utf8')).not.toMatch(/toLocaleTimeString|hour12|timeStyle|hour: '/);
    const real = Date.prototype.toLocaleTimeString;
    Date.prototype.toLocaleTimeString = () => '18:30';
    try {
      const at = { asset_type: 'auto_message' as const, cadence_kind: 'relative_to_purchase' as const, cadence_payload: { offset_days: 2, at: '18:30' } };
      expect([hourOf('18:30'), timeOf(at), sentenceOf(at)]).toEqual(['6:30 PM', 'Day 3 at 6:30 PM', "On Day 3 at 6:30 PM, each client's time."]);
    } finally { Date.prototype.toLocaleTimeString = real; }
  });
});
