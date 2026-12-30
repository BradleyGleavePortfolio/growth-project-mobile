/**
 * COMMUNITY-MENTIONS-M (#ALM-E88, D89 op 2): a space row draws the server's mentions as tags in its words and says them
 * first in its one label. T9 the pieces and the label (SpaceChatRow.tsx:177); T10 the viewer's own tag is the "you"
 * look and says "mentions you"; T11 a place the phone cannot fit draws the plain words, never a throw; T12 [] or none
 * draws today's tree exactly.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }) };
});
jest.mock('../../../HapticPressable', () => {
  const ReactActual = jest.requireActual('react');
  return {
    __esModule: true,
    default: ({ children, ...props }: { children?: unknown }) => ReactActual.createElement('HapticPressableHost', props, children),
  };
});
jest.mock('../../../../api/communityVoiceApi', () => ({ communityVoiceApi: { getOne: jest.fn() } }));
jest.mock('../spaceChatApi', () => ({ spaceChatApi: { markHeard: jest.fn() } }));

import { colors, forestPop as fp } from '../../../../theme/tokens';
import SpaceChatRow from '../SpaceChatRow';

const BASE = { id: 'm-1', name: 'Riley Park', isCoach: false, createdAt: '2026-12-07T17:31:00Z', authorId: 'u-riley', offline: false, viewerUserId: 'u-ben' };
const BODY = '@Jordan what did you add to the oats?';
const JORDAN = [{ id: 'u-jordan', name: 'Jordan Lee', places: [{ start: 0, length: 7 }] }];
const wrap = (el: React.ReactElement) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{el}</QueryClientProvider>
);
// Until the fix the row has no `mentions` prop; the cases pass it as the screen will.
const Row = SpaceChatRow as unknown as React.ComponentType<Record<string, unknown>>;
const hidden = { includeHiddenElements: true } as const;
const look = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
describe('COMMUNITY-MENTIONS-M: the row', () => {
  it('T9: the body draws in pieces with the tag lit, and the label says the mention first (:177)', async () => {
    const r = await render(wrap(<Row {...BASE} body={BODY} mentions={JORDAN} />));
    const tag = r.getByTestId('space-chat-tag-m-1-0', hidden);
    expect(look(tag)).toMatchObject({ backgroundColor: colors.forest, borderColor: colors.forest, borderWidth: 1, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 0 });
    expect(look(tag).borderColor).toBeDefined();
    expect(look(r.getByText('@Jordan Lee', hidden))).toMatchObject({ color: fp.onDeep, fontWeight: '600' });
    expect(r.getByLabelText(/^Riley Park, .+, mentions Jordan Lee: what did you add to the oats\?$/)).toBeTruthy();
    // A tag inside the words is read as the name, without its "@".
    const mid = 'thanks @Jordan for the tip';
    const r2 = await render(wrap(<Row {...BASE} id="m-2" body={mid} mentions={[{ id: 'u-jordan', name: 'Jordan Lee', places: [{ start: 7, length: 7 }] }]} />));
    expect(r2.getByLabelText(/^Riley Park, .+, mentions Jordan Lee: thanks Jordan Lee for the tip$/)).toBeTruthy();
    // Two people, each said once, in the order they were named.
    const two = '@Jordan and @Sam, oats at 7';
    const r3 = await render(wrap(<Row {...BASE} id="m-3" body={two} mentions={[
      { id: 'u-sam', name: 'Sam Ortiz', places: [{ start: 12, length: 4 }] },
      { id: 'u-jordan', name: 'Jordan Lee', places: [{ start: 0, length: 7 }] },
    ]} />));
    expect(r3.getByLabelText(/^Riley Park, .+, mentions Jordan Lee, mentions Sam Ortiz: and Sam Ortiz, oats at 7$/)).toBeTruthy();
    expect(r3.getByTestId('space-chat-tag-m-3-1', hidden)).toBeTruthy();
  });

  it('T9: a row still on the phone draws the tags it was sent with (the names as typed)', async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { sentAsRead } = require('../mentions');
    const mentions = sentAsRead([{ user_id: 'u-jordan', start: 0, length: 7 }], BODY);
    expect(mentions).toEqual([{ id: 'u-jordan', name: 'Jordan', places: [{ start: 0, length: 7 }] }]);
    const r = await render(wrap(<Row {...BASE} authorId="u-ben" state="failed" body={BODY} mentions={mentions} />));
    expect(r.getByTestId('space-chat-tag-m-1-0', hidden)).toBeTruthy();
    expect(r.getByTestId('space-chat-retry-m-1')).toBeTruthy();
  });

  it('T10: the viewer\'s own tag is the "you" look (leaf, moss edge, ink) and says "mentions you"', async () => {
    const r = await render(wrap(<Row {...BASE} viewerUserId="u-jordan" body={BODY} mentions={JORDAN} />));
    const tag = r.getByTestId('space-chat-tag-m-1-0', hidden);
    expect(look(tag).backgroundColor).toBe(fp.leaf);
    expect(look(tag).borderColor).toBe(fp.moss);
    expect(look(r.getByText('@Jordan Lee', hidden)).color).toBe(fp.ink);
    expect(r.getByLabelText(/^Riley Park, .+, mentions you: what did you add to the oats\?$/)).toBeTruthy();
    // Someone else's tag on the same row keeps the plain look.
    const r2 = await render(wrap(<Row {...BASE} id="m-2" viewerUserId="u-sam" body={BODY} mentions={JORDAN} />));
    expect(look(r2.getByTestId('space-chat-tag-m-2-0', hidden)).backgroundColor).toBe(colors.forest);
  });

  it('T11: a place the phone cannot fit draws the plain words and the plain label, never a throw', async () => {
    const plain = await render(wrap(<Row {...BASE} body={BODY} />));
    const today = JSON.stringify(plain.toJSON());
    const bad: unknown[] = [
      [{ id: 'u-jordan', name: 'Jordan Lee', places: [{ start: 40, length: 7 }] }],
      [{ id: 'u-jordan', name: 'Jordan Lee', places: [{ start: -1, length: 7 }] }],
      [{ id: 'u-jordan', name: 'Jordan Lee', places: [{ start: 0, length: 0 }] }],
      [{ id: 'u-jordan', name: 'Jordan Lee', places: [{ start: 0.5, length: 7 }] }],
      [{ id: 'u-jordan', name: 'Jordan Lee', places: [{ start: 35, length: 7 }] }],
      [{ id: 'u-jordan', name: 'Jordan Lee', places: 'x' }],
      'not a list',
    ];
    for (const mentions of bad) {
      const r = await render(wrap(<Row {...BASE} body={BODY} mentions={mentions} />));
      expect(JSON.stringify(r.toJSON())).toBe(today);
      expect(r.queryByTestId('space-chat-tag-m-1-0', hidden)).toBeNull();
    }
  });

  it('T12: [] or no mentions draws today\'s tree exactly', async () => {
    const plain = await render(wrap(<Row {...BASE} body={BODY} />));
    const today = JSON.stringify(plain.toJSON());
    for (const mentions of [[], null, undefined]) {
      const r = await render(wrap(<Row {...BASE} body={BODY} mentions={mentions} />));
      expect(JSON.stringify(r.toJSON())).toBe(today);
    }
    expect(plain.getByLabelText(/^Riley Park, .+\. @Jordan what did you add to the oats\?$/)).toBeTruthy();
  });
});
