/**
 * LO-FIRST-WEEK-2-M: what a client reads beside an exercise, on the real page of one set, laid out by the phone's own engine.
 * 1. The sentence of a ready program that says when to leave the exercise out is on the page, also when it says "omit".
 * 2. A list a coach typed keeps its order; a page that shows less of it says so with "Read all".
 */
import React from 'react';
import { Platform } from 'react-native';
import * as library from '@testing-library/react-native';
import { PHONES, type LinePhone } from '../../../../../testSupport/linePages';
import { NONE, clipOf, engineOf, exercise, nothing, show, words } from '../../../../../testSupport/lineOnPhone';
import { noteForClient } from '../../../../../utils/coach/exerciseNote';
import { LineNow } from '../LineNow';

jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_500Medium_Italic: 1, useFonts: () => [true] }));
beforeEach(() => jest.replaceProperty(Platform, 'OS', 'android'));
afterEach(() => jest.restoreAllMocks());

const page = async (phone: LinePhone, scale: number, name: string, weight: number, note: string, film: boolean, last: number | null = null) => {
  const all = await show(library, phone, scale, <LineNow engine={engineOf([exercise(name, weight, 8, 0, 2, note)], last)} at={{ exercise: 0, set: 0 }} onDone={nothing} onMore={nothing} zeros={NONE} clip={clipOf(film ? 'wide' : null)} />);
  const said = all.filter((one) => one.part.type === 'Text').map((one) => words(one.part).replace(/\u00a0/g, ' '));
  await library.screen.unmount();
  return said.sort((a, b) => b.length - a.length)[0]; // the note is the longest text of the page
};

// Word for word from the server's three ready programs, week 1.
const OMIT = [
  ['at home', 'REPS. WORK. RPE 4-5. Seated on stable chair against wall with back supported, light dumbbells and comfortable overhead range. No folding/wheeled chair. Omit and message coach if overhead reach is uncomfortable.', 'Omit and message coach if overhead reach is uncomfortable.'],
  ['in a gym', 'REPS. RPE 4-5. WORK. Seated with back supported; light weights, comfortable range. If overhead reach is uncomfortable, omit and tell coach. Stop the set before technique changes or the RPE cap is exceeded.', 'If overhead reach is uncomfortable, omit and tell coach.'],
] as const;
it.each(OMIT.flatMap(([where, note, sentence]) => (['360x780', 'MEDIUM', '412x915'] as const).map((phone) => [phone, where, note, sentence] as const)))(
  '%s at 130 percent, Dumbbell Shoulder Press %s: the sentence that says when to leave it out is on the page', async (phone, _where, note, sentence) => {
    expect(await page(phone, 1.3, 'Dumbbell Shoulder Press', 0, noteForClient(note)!, false)).toContain(sentence);
  });

const LIST = ['Do 8 reps at 135.', 'Rack it and stop for 20 seconds.', 'Then do 4 more reps.', 'That is one set.', 'Rest two minutes.'];
it.each((Object.keys(PHONES) as LinePhone[]).flatMap((phone) => [1, 1.3, 2].flatMap((scale) => [false, true].map((film) => [phone, scale, film] as const))))(
  '%s, text of %f, a clip: %s: a coach\'s list is read in the order it was typed, or the page says "Read all"', async (phone, scale, film) => {
    const shown = await page(phone, scale, 'Goblet Squat', 135, LIST.join('\n'), film, 130);
    if (!shown.endsWith('Read all')) expect(shown).toBe(LIST.join('\n'));
  });
