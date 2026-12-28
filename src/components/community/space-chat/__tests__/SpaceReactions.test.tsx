/**
 * CHAT-REACTIONS-M: the two parts as GOAL 9 and the drawing S2_c04_react size them. Tags: 30 tall in a 44 tap area, corners 12,
 * 10 inside, a 16 pt line icon, 13 / 600 words, 6 between, wrapping. Tiles: two rows of three, 64 tall, corners 12, a 22 pt
 * line icon over the word, 8 between. No word is cut or broken on a small phone with large letters, and the sheet that
 * grew by the tiles still reaches its last row on a short phone.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render, within } from '@testing-library/react-native';
import { colors, forestPop as fp } from '../../../../theme/tokens';
import { COMMUNITY_REACTION_BY_KIND as SIGN } from '../../../../api/communityApi';

const mockWindow = { width: 390, height: 780, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 24, left: 0 }) }));

import { ReactionTags, ReactionTiles, spokenReactions } from '../SpaceReactions';
import SpaceMessageSheet from '../SpaceMessageSheet';

const hidden = { includeHiddenElements: true };
const css = (el: { props: { style?: unknown } }) => StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;
const SIX = ['like', 'strength', 'clap', 'fire', 'love', 'celebrate'] as const;
const all = SIX.map((k, i) => ({ emoji: SIGN[k], count: i + 1, reacted_by_me: i === 0 }));
const phone = (width: number, fontScale: number) => { Object.assign(mockWindow, { width, fontScale }); };
afterEach(() => phone(390, 1));

describe('the tags', () => {
  it('30 tall in a 44 tap area, corners 12, 10 inside, icon 16, "Strong 2" at 13 / 600; five and more wrap', async () => {
    const r = await render(<ReactionTags id="m" reactions={all} onPress={jest.fn()} />);
    expect(css(r.getByTestId('space-chat-reactions-m', hidden))).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap', gap: 6 });
    const strong = r.getByTestId('space-chat-reaction-m-strength', hidden);
    expect(css(strong)).toMatchObject({ minHeight: 44, minWidth: 44, justifyContent: 'center' });
    const pill = css(within(strong).getByTestId('reaction-tag', hidden));
    const words = css(within(strong).getByText('Strong 2', hidden));
    expect(pill).toMatchObject({ borderRadius: 12, gap: 5, flexDirection: 'row', alignItems: 'center' });
    expect(words).toMatchObject({ fontFamily: 'Inter_600SemiBold', fontSize: 13, color: colors.charcoal });
    for (const kind of ['strength', 'like']) { // the thicker edge of one's own takes no room from the words
      const one = css(within(r.getByTestId(`space-chat-reaction-m-${kind}`, hidden)).getByTestId('reaction-tag', hidden));
      expect(Number(one.borderWidth) + Number(one.paddingHorizontal)).toBe(10);
      expect(Number(words.lineHeight) + 2 * (Number(one.borderWidth) + Number(one.paddingVertical))).toBe(30);
    }
    expect(within(strong).getByTestId('reaction-glyph-strength', hidden).props).toMatchObject({ width: 16, height: 16 });
    expect(css(within(r.getByTestId('space-chat-reaction-m-like', hidden)).getByText('Like 1', hidden)).color).toBe(fp.forest);
  });

  it('nothing to draw: nothing', async () => {
    expect((await render(<ReactionTags id="m" reactions={[]} />)).toJSON()).toBeNull();
    expect((await render(<ReactionTags id="m" reactions={undefined} />)).toJSON()).toBeNull();
  });

  it('spoken: every tag, then whose', () => {
    expect(spokenReactions([{ emoji: SIGN.like, count: 3, reacted_by_me: true }, { emoji: SIGN.strength, count: 5, reacted_by_me: false }])).toBe('Like 3, Strong 5, yours: Like');
    expect(spokenReactions([{ emoji: SIGN.strength, count: 5, reacted_by_me: false }])).toBe('Strong 5');
    expect(spokenReactions([])).toBe('');
    expect(spokenReactions(undefined)).toBe('');
  });
});

describe('the tiles', () => {
  it('two rows of three, 64 tall, corners 12, icon 22 over the word; a tap says which', async () => {
    const pick = jest.fn();
    const r = await render(<ReactionTiles reactions={[]} onPick={pick} />);
    const rows = r.getAllByTestId('reaction-tile-row');
    expect(rows.map((x) => within(x).getAllByText(/./).map((t) => t.props.children))).toEqual([['Like', 'Strong', 'Clap'], ['Fire', 'Love', 'Celebrate']]);
    for (const x of rows) expect(css(x)).toMatchObject({ flexDirection: 'row', gap: 8 });
    for (const kind of SIX) {
      const t = r.getByTestId(`space-chat-tile-${kind}`);
      expect(css(t)).toMatchObject({ flex: 1, minHeight: 64, borderRadius: 12, backgroundColor: fp.sage, alignItems: 'center', justifyContent: 'center', gap: 4 });
      expect(within(t).getByTestId(`reaction-glyph-${kind}`, hidden).props).toMatchObject({ width: 22, height: 22 });
      await fireEvent.press(t);
      expect(pick).toHaveBeenLastCalledWith(SIGN[kind]);
    }
  });

  // "Celebrate", the longest word, is 61.5 pt wide at 13 / 600 (measured in the drawing); a tile has 4 pt on each side.
  it.each([[360, 1], [360, 1.3], [320, 1.3], [320, 3.1], [390, 2], [412, 3.1], [440, 1.3]])('%d wide, letters at %d: each word whole on one line', async (width, scale) => {
    phone(width, scale);
    const r = await render(<ReactionTiles reactions={[]} onPick={jest.fn()} />);
    const room = (width - 2 * 16 - 2 * 8) / 3 - 8;
    for (const word of ['Like', 'Strong', 'Clap', 'Fire', 'Love', 'Celebrate']) {
      const t = r.getByText(word);
      const most = t.props.maxFontSizeMultiplier as number;
      expect(most).toBeGreaterThanOrEqual(1.3); // large letters stay large
      expect(61.5 * Math.min(scale, most)).toBeLessThanOrEqual(room);
      expect(t.props.numberOfLines).toBe(1);
    }
  });
});

describe('the hold sheet with the tiles', () => {
  const rows = { onReply: jest.fn(), onCopy: jest.fn(), onReport: jest.fn(), onBlock: jest.fn(), blockName: 'Ana', onRemove: jest.fn(), onMuteThread: jest.fn(), onLeaveThread: jest.fn() };
  it('the tiles come first, then a line, then the rows; on a short phone the rows scroll and Cancel stays in reach', async () => {
    const r = await render(<SpaceMessageSheet {...rows} reactions={all} onReact={jest.fn()} onClose={jest.fn()} />);
    const sheet = r.getByTestId('space-chat-sheet');
    expect(css(sheet).maxHeight).toBe('92%');
    const scroll = r.getByTestId('space-chat-sheet-rows');
    expect(within(scroll).getByTestId('space-chat-tile-like')).toBeTruthy();
    expect(within(scroll).getByTestId('space-chat-sheet-report')).toBeTruthy();
    expect(within(scroll).queryByTestId('space-chat-sheet-cancel')).toBeNull();
    expect(within(sheet).getByTestId('space-chat-sheet-cancel')).toBeTruthy();
    expect(within(sheet).getAllByRole('button').map((b) => b.props.accessibilityLabel).slice(0, 8))
      .toEqual(['Like', 'Strong', 'Clap', 'Fire', 'Love', 'Celebrate', 'Reply in thread', 'Copy text']);
  });

  it('no way to react: the rows alone', async () => {
    const r = await render(<SpaceMessageSheet {...rows} reactions={all} onClose={jest.fn()} />);
    expect(r.queryByTestId('space-chat-tile-like')).toBeNull();
  });
});
