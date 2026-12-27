/**
 * COACH-EDIT-LAYOUT-M: the tag under a name (Clients, Package, Public) in a file of its own. The coach's Home drops its tags;
 * Edit layout keeps them, because there the coach decides who sees what. The words and the three grounds are the ones the
 * Home had; the sizes are l1's (C6CHAT-S-V2).
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { render, within } from '@testing-library/react-native';
import { SpaceTag, tagOf } from '../CoachSpaceTag';
import { forestPop as fp } from '../../../theme/tokens';
import type { CoachCohort } from '../../../api/coachCommunityApi';

const cohort = (visibility?: string | null) => ({ id: 'c-1', name: 'Everyone', visibility }) as unknown as CoachCohort;

it.each([
  ['clients', 'Clients', fp.surface, '#3A5C46'],
  ['package', 'Package', fp.sage, fp.forest],
  ['public', 'Public', fp.deep, fp.onDeep],
])('%s reads "%s" on its own ground, and grows with the text', async (visibility, words, ground, ink) => {
  const tag = tagOf(cohort(visibility));
  expect(tag?.label).toBe(words);
  const view = await render(<SpaceTag tag={tag as NonNullable<typeof tag>} />);
  const pill = view.getByTestId('space-tag', { includeHiddenElements: true });
  expect(StyleSheet.flatten(pill.props.style)).toMatchObject({ backgroundColor: ground, minHeight: 22 });
  expect(StyleSheet.flatten(pill.props.style).height).toBeUndefined();
  // 22 high at 100 percent for every tag, edge or not: the 16 of the words and 3 over and under them, kept as the words grow.
  const { paddingVertical, borderWidth = 0 } = StyleSheet.flatten(pill.props.style) as { paddingVertical: number; borderWidth?: number };
  expect(paddingVertical + borderWidth).toBe(3);
  const text = within(pill).getByText(words, { includeHiddenElements: true });
  expect(StyleSheet.flatten(text.props.style)).toMatchObject({ color: ink, fontSize: 11.5, fontFamily: 'Inter_600SemiBold' });
  // The row says it with the name; the pill itself is never read out a second time.
  expect(view.queryByText(words)).toBeNull();
});

it.each([['members'], ['odd'], [null], [undefined]])('%s has no tag', (visibility) => {
  expect(tagOf(cohort(visibility))).toBeNull();
});
