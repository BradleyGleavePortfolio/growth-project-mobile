/** Seat LS, mobile#1381 round 1: what is cut from a note, in which order the rest stands, and what a tap opens. */
import React from 'react';
import { Dimensions } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LinePage } from '../LinePage';
import { cutNote, foot, steps, type LinePiece } from '../lineRules';
import { LAST, PHONES, clip, lead, set, type LinePhone } from '../../../../../testSupport/linePages';
import { noteForClient } from '../../../../../utils/coach/exerciseNote';

jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_500Medium_Italic: 1, useFonts: () => [true] }));
const groupsOf = (text: string, film: boolean, name = 'Back Squat'): LinePiece[][] => [...(film ? [[clip(false)]] : []), set(name, lead('3\u00a0times'), ...(film ? [LAST] : [])), ...(text ? [[{ kind: 'coach', text } as LinePiece]] : [])];
const shownOn = (phone: LinePhone, text: string, film: boolean, scale: number) => {
  const [W, H, top, bottom] = PHONES[phone];
  const { rows } = steps({ page: 'now', groups: groupsOf(text, film), W, H, room: H - top - 48 - 60 - foot(bottom), scale });
  return rows.find((r) => r.piece?.kind === 'coach')?.text ?? '';
};
const OMIT = noteForClient('REPS. RPE 5. WORK. Seated with back support, light dumbbells, neutral comfortable grip. If overhead reach is uncomfortable, omit and tell coach. Stop the set before technique changes or the RPE cap is exceeded.')!;

it('C: "omit" says skip: at 100 percent beside a clip it stands on the page', () => {
  expect(shownOn('375x667', OMIT, true, 1)).toContain('omit and tell coach');
});
it('C: a list of the coach keeps its numbers with its words, or says that a tap opens all of it', () => {
  const text = '1. Brace\n2. Skip the bounce\n3. Slow down\n4. Drive up\n5. Rest';
  const shown = shownOn('360x780', text, true, 1.3);
  expect([shown, shown === text || /Read\u00a0all$/.test(shown)]).toEqual([shown, true]);
});
it('C: a sentence is not moved over the one it speaks of', () => {
  const text = 'Set 1 is light. On set 2 stop at 8 even if you have more. On set 3 go all out. Rest 2 minutes between them. Keep your elbows in and your chest up the whole time.';
  expect(shownOn('360x780', text, true, 1.3)).not.toMatch(/set 3[^]*set 2/);
});

// ---- Held at this head ----
const draw = (text: string, name: string) => (
  <SafeAreaProvider initialMetrics={{ insets: { top: 24, bottom: 24, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 360, height: 780 } }}>
    <LinePage page="now" top="dots" onTop={() => undefined} bar={[0]} button={{ label: 'Done', onPress: () => undefined }} groups={groupsOf(text, true, name)} />
  </SafeAreaProvider>
);
it('"Read all" open, then the next exercise: its note begins closed, one without a note has nothing to open', async () => {
  const window = { width: 360, height: 780, scale: 3, fontScale: 1.3 };
  Dimensions.set({ window, screen: window });
  const other = OMIT.replace('Seated', 'Standing');
  const view = await render(draw(OMIT, 'Press'));
  const note = () => screen.queryByTestId('line-coach');
  await act(async () => { fireEvent.press(note()!); });
  expect(screen.queryByText(/Read all/)).toBeNull();
  await view.rerender(draw(other, 'Row'));
  expect(screen.getByText(/Read all/)).toBeTruthy();
  expect(note()!.props.accessibilityLabel).toBe(other);
  await view.rerender(draw('', 'Plank'));
  expect([note(), screen.queryByText(/Read all/)]).toEqual([null, null]);
});
it('600 letters, one word of 80, a stop sentence longer than the room: nothing is lost without "Read all"', () => {
  const texts = [`${'Keep your elbows in and breathe out as you drive. '.repeat(12)}`.trim(), `${'a'.repeat(80)} and stop when it hurts`, 'a'.repeat(80),
    `Easy pace. Stop if ${'your knee, your hip or your back feels sharp or unsteady in any way, '.repeat(6)}today.`];
  for (const text of texts) for (const phone of Object.keys(PHONES) as LinePhone[]) for (const film of [true, false]) for (const scale of [1, 1.3, 2]) {
    const shown = shownOn(phone, text, film, scale);
    if (shown !== text) expect(shown).toMatch(/Read\u00a0all$/);
    for (const s of text.match(/[^.]*\bstop\b[^.]*\.?/gi) ?? []) expect(shown).toContain(s.trim());
  }
});
