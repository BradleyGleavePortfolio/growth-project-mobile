/**
 * ROMAN-FACE-M (owner #ALM-E119, 12-20: "romans face everywhere"; the source of truth: "Roman's face. It must show everywhere
 * Roman appears. The gold-ring R must show nowhere."). RomanMark (the coach's asks and drafts) and RomanAvatar draw Roman's
 * face from the app's own picture, a picture that fails to load never leaves a letter, and no file in src may draw a lone
 * "R" again. The eight coach files draw the mark on their real screens in coachPlanEnded, ClientLookupPlanEnded,
 * round989.draftsHead and checkInDraftM.timeline.
 */
import React from 'react';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import * as ts from 'typescript';
import { StyleSheet } from 'react-native';
import { fireEvent, render, within } from '@testing-library/react-native';
import RomanAvatar from '../RomanAvatar';
import { romanFaceAsset } from '../romanAvatarAssets';
import { LockedRomanAvatar } from '../../home/HomeHeaderActions';
import CommunityEmptyState from '../../community/EmptyState';
import DmRow from '../../community/DmRow';
import CompetencePill from '../CompetencePill';
import { RomanMark } from '../../../screens/coach/home-v11/RomanMark';
import { colors, forestPop } from '../../../theme/tokens';

jest.mock('../../../theme/ThemeProvider', () => {
  const tokens = jest.requireActual('../../../theme/tokens');
  return { useTheme: () => ({ colors: tokens.colors, semanticColors: tokens.lightTokens, colorScheme: 'light' }) };
});
jest.mock('../../../theme/useTheme', () => ({
  useTheme: () => ({ colorScheme: 'light', semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }),
}));

const SRC = resolve(__dirname, '../../..');
const hidden = { includeHiddenElements: true };
const FACE = romanFaceAsset('neutral');
type Host = ReturnType<Awaited<ReturnType<typeof render>>['getByTestId']>;
const flat = (el: Host) => StyleSheet.flatten(el.props.style) as Record<string, unknown>;
const pictures = (el: Host) => [...(el.type === 'Image' ? [el] : []), ...el.queryAll((n) => n.type === 'Image')];
const letters = (el: Host) => within(el).queryAllByText(/./, hidden).map((t) => t.props.children);

/** Every size a coach file asks for, with the outer width it took before this change (main at 8293be49d). */
const SIZES: [string, { size?: number; r?: number; gap?: number }, number][] = [
  ['CheckInDraftCard.tsx', { size: 20, r: 12 }, 23],
  ['PendingAiDraftsScreen.tsx', { size: 24, r: 14 }, 27],
  ['client-detail/CheckInDraftSheet.tsx', { size: 32, r: 17, gap: 2 }, 39],
  ['client-detail/CheckInDraftSheet.tsx', { size: 20, r: 12 }, 23],
  ['client-detail/TimelineTab.tsx', { size: 22, r: 13 }, 25],
  ['home-v11/CoachHomeV11.tsx', { size: 35, r: 20 }, 38],
  ['home-v11/DraftSheets.tsx', { size: 32, r: 17, gap: 2 }, 39],
  ['home-v11/PlanEnded.tsx', {}, 25],
  ['lookup/ClientLookupScreen.tsx', { size: 24, r: 14 }, 27],
];

/** The .ts and .tsx files of src, tests left out. */
function sources(dir = SRC): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' ? [] : sources(full);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [full] : [];
  });
}
/** Where a file holds a lone "R" as drawn words or as a string (comments and types never count). */
function loneR(text: string, name = 'x.tsx'): number[] {
  if (!/(^|[^\w])R([^\w]|$)/m.test(text)) return [];
  const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, name.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const hits: number[] = [];
  const visit = (n: ts.Node): void => {
    if ((ts.isJsxText(n) || ts.isStringLiteralLike(n)) && n.text.trim() === 'R') hits.push(file.getLineAndCharacterOfPosition(n.getEnd()).line + 1);
    ts.forEachChild(n, visit);
  };
  visit(file);
  return hits;
}

describe('ROMAN-FACE-M: the coach mark', () => {
  it.each(SIZES)('%s %j: the neutral face, round and unstretched, no letter, %d pt across as before', async (_file, props, outer) => {
    const view = await render(<RomanMark {...props} />);
    const mark = view.getByTestId('roman-mark', hidden);
    const size = props.size ?? 22;
    expect(letters(mark)).toEqual([]);
    expect(pictures(mark).map((p) => p.props.source)).toEqual([FACE]);
    expect(flat(pictures(mark)[0])).toMatchObject({ width: size, height: size, borderRadius: size / 2 });
    expect(flat(mark)).toMatchObject({ width: outer, height: outer, borderRadius: outer / 2 });
  });

  it('the edge is the thin gold of Roman\'s portrait elsewhere (colors.romanAccent), and the caller\'s testID stays', async () => {
    const view = await render(<RomanMark size={24} r={14} testID="pending-ai-drafts-mark" />);
    expect(flat(view.getByTestId('pending-ai-drafts-mark', hidden))).toMatchObject({ borderWidth: 1.5, borderColor: colors.romanAccent });
  });

  it('a screen reader skips it: hidden on both phones, and the picture carries no label of its own', async () => {
    const view = await render(<RomanMark />);
    const mark = view.getByTestId('roman-mark', hidden);
    expect([mark.props.accessibilityElementsHidden, mark.props.importantForAccessibility]).toEqual([true, 'no-hide-descendants']);
    const [face] = pictures(mark);
    expect([face?.props.accessibilityLabel, face?.props.accessibilityRole, face?.props.alt]).toEqual([undefined, undefined, undefined]);
    expect(pictures(mark)).toHaveLength(1);
  });

  it('a picture that fails to load leaves the plain round at the same size, with no letter', async () => {
    const view = await render(<RomanMark size={32} r={17} gap={2} />);
    for (const face of pictures(view.getByTestId('roman-mark', hidden))) await fireEvent(face, 'error', { nativeEvent: { error: 'load failed' } });
    const mark = view.getByTestId('roman-mark', hidden);
    expect(letters(mark)).toEqual([]);
    expect(flat(mark)).toMatchObject({ width: 39, height: 39, borderRadius: 19.5, backgroundColor: forestPop.deep });
  });

  it('the table above is every use in src: file, size and gap', () => {
    const uses = sources().flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/<RomanMark\b([^>]*)\/>/g)].map(([, a]) => {
      const num = (k: string) => { const m = a.match(new RegExp(`\\b${k}=\\{(\\d+)\\}`)); return m ? { [k]: Number(m[1]) } : {}; };
      return [relative(join(SRC, 'screens/coach'), f), { ...num('size'), ...num('r'), ...num('gap') }];
    }));
    const key = (u: unknown) => JSON.stringify(u);
    expect(uses.map(key).sort()).toEqual(SIZES.map(([f, p]) => key([f, p])).sort());
  });
});

describe('ROMAN-FACE-M: Roman\'s avatar', () => {
  it('with no crop asked for, the neutral face shows', async () => {
    const view = await render(<RomanAvatar size={28} testID="roman" />);
    const el = view.getByTestId('roman');
    expect([el.type, el.props.source, el.props.accessibilityLabel]).toEqual(['Image', FACE, 'Roman']);
    expect(flat(el)).toMatchObject({ width: 28, height: 28, borderRadius: 14 });
  });

  it.each([
    ['Roman locked, on Home without a coach', <LockedRomanAvatar key="a" />, 28],
    ['an empty community page', <CommunityEmptyState key="b" stem="dmInboxEmpty" title="No conversations yet" />, 48],
    ['"Your coach reviewed this"', <CompetencePill key="c" testID="pill" reviewedAt="2026-12-21T10:00:00Z" now={new Date('2026-12-21T12:00:00Z')} />, 18],
  ])('%s: the neutral face at the same size', async (_place, ui, size) => {
    const view = await render(ui);
    const faces = view.container.queryAll((n) => n.type === 'Image');
    expect(faces.map((f) => [f.props.source, flat(f).width, flat(f).height])).toEqual([[FACE, size, size]]);
    expect(view.queryByText('R', hidden)).toBeNull();
  });

  it('a picture from elsewhere that fails to load gives way to the face in the app; if that fails too, a plain round of the same size', async () => {
    const view = await render(<RomanAvatar crop="neutral" source="https://cdn.example.com/roman.png" size={40} testID="roman" />);
    expect(view.getByTestId('roman').props.source).toEqual({ uri: 'https://cdn.example.com/roman.png' });
    await fireEvent(view.getByTestId('roman'), 'error', { nativeEvent: { error: 'load failed' } });
    expect([view.getByTestId('roman').type, view.getByTestId('roman').props.source]).toEqual(['Image', FACE]);
    await fireEvent(view.getByTestId('roman'), 'error', { nativeEvent: { error: 'load failed' } });
    const plain = view.getByTestId('roman');
    expect([plain.type, plain.props.accessibilityRole, plain.props.accessibilityLabel]).toEqual(['View', 'image', 'Roman']);
    expect(flat(plain)).toMatchObject({ width: 40, height: 40, borderRadius: 20 });
    expect(letters(plain)).toEqual([]);
  });

  it("a coach's row in a message list is a person: the coach's own letter, never Roman's face or mark", async () => {
    const thread = { thread_id: 't1', last_message_at: null } as unknown as React.ComponentProps<typeof DmRow>['thread'];
    const view = await render(<DmRow thread={thread} participantLabel="Sam Lee" isCoach onPress={() => undefined} />);
    expect(view.getByText('S')).toBeTruthy();
    expect(view.container.queryAll((n) => n.type === 'Image')).toEqual([]);
    expect(view.queryByText('R', hidden)).toBeNull();
  });

  it('an empty address shows the face in the app', async () => {
    const view = await render(<RomanAvatar crop="neutral" source="" testID="roman" />);
    expect(view.getByTestId('roman').props.source).toEqual(FACE);
  });
});

describe('ROMAN-FACE-M: no lone "R" anywhere in src', () => {
  it('the check sees each way to write one, and not a comment, a type or a word', () => {
    const drawn = ['<Text>R</Text>', '<Text>\n  R\n</Text>', "<Text>{'R'}</Text>", '<Tile letter="R" />', "const mark = 'R';", 'const mark = `R`;'];
    expect(drawn.map((t) => loneR(t).length)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(['// Roman\'s "R"', 'type F<R> = (r: R) => R;', '<Text>Roman</Text>', "const s = 'R-rated';"].flatMap((t) => loneR(t))).toEqual([]);
  });

  it('no file draws one', () => {
    const files = sources();
    expect(files.length).toBeGreaterThan(500);
    expect(files.flatMap((f) => loneR(readFileSync(f, 'utf8'), f).map((line) => `${relative(SRC, f)}:${line}`))).toEqual([]);
  });
});
