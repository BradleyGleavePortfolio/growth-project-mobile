/**
 * COMMUNITY-MENTIONS-M (FIX-1076-1; OPERATOR RULINGs OR-1210-9 and OR-1210-16 point 1 e): the KT-2 proof of the @ list
 * (SpaceMentionList.tsx; planning/KNOWN_TRAPS.md KT-2). The list reads the space's people only through useSpaceMembers
 * (the members route: who can read the space now, with the server's two-way block filter), only once "@" opens it,
 * draws exactly the people the answer holds and never the viewer, and keeps them in memory only.
 * memberContentAccess.test.tsx registers SpaceMentionList, and the composer that draws it, with this title.
 */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGet = jest.fn();
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn(), delete: jest.fn() },
}));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'viewer' }) }));
jest.mock('../spaceChatOutbox', () => ({
  REJECTED_WORDS: { title: 'Not sent', message: 'Change it and send again.' },
  spaceOutbox: { discard: jest.fn(), refusalShown: () => false },
  useSpaceOutbox: () => [],
}));
const mockMarks: Record<string, unknown>[] = [];
jest.mock('../../coach/MonogramBadge', () => {
  const Real = jest.requireActual('../../coach/MonogramBadge').default;
  return { __esModule: true, default: (p: Record<string, unknown>) => { mockMarks.push({ name: p.name, personId: p.personId, avatarUrl: p.avatarUrl }); return Real(p); } };
});
jest.mock('../../../messaging/ReplyComposer', () => ({ ReplyComposer: () => null }));

import SpaceChatComposer from '../SpaceChatComposer';
import { spaceMembersKey } from '../spaceMembers';

const Composer = SpaceChatComposer as unknown as React.ComponentType<Record<string, unknown>>;
// The server's answer: Blake (who blocked the viewer, or whom the viewer blocked) is left out by the server's filter.
const ANSWER = {
  members: [
    { user_id: 'u-dana', display_name: 'Dana', role: 'coach' },
    { user_id: 'viewer', display_name: 'Me', role: 'student' },
    { user_id: 'u-amy', display_name: 'Amy', role: 'student', avatar_url: 'https://pics.example.org/amy.jpg?s=1' },
  ],
  next_cursor: null,
};

it('KT-2: the @ list reads only the members route of its space after "@", draws only the people the answer holds and never the viewer, and keeps them in memory only', async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mockGet.mockResolvedValue({ data: ANSWER });
  const r = await render(<QueryClientProvider client={qc}><Composer cohortId="space-1" onSend={jest.fn()} mentionSpace={{ spaceName: 'Everyone' }} /></QueryClientProvider>);
  await act(async () => { fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'hi'); });
  expect(mockGet).not.toHaveBeenCalled();
  await act(async () => { fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'hi @'); });
  await waitFor(() => expect(r.queryAllByTestId(/^space-mention-row-/)).toHaveLength(2));
  expect(mockGet.mock.calls.map((c) => c[0])).toEqual(['/community/cohorts/space-1/members']);
  expect(r.queryAllByTestId(/^space-mention-row-/).map((n) => n.props.testID)).toEqual(['space-mention-row-u-dana', 'space-mention-row-u-amy']);
  expect(r.queryByTestId('space-mention-row-viewer')).toBeNull();
  expect(r.queryByText('Blake')).toBeNull();
  // A member's picture comes with the row; only the coach's may be asked for by id.
  expect(mockMarks).toContainEqual({ name: 'Amy', personId: undefined, avatarUrl: 'https://pics.example.org/amy.jpg?s=1' });
  expect(mockMarks).toContainEqual({ name: 'Dana', personId: 'u-dana', avatarUrl: undefined });
  expect(qc.getQueryCache().find({ queryKey: spaceMembersKey('space-1') })?.meta).toEqual({ persist: false });
  await r.unmount();
  qc.clear();
});
