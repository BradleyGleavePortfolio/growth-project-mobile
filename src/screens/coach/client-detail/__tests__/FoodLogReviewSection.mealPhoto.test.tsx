/**
 * COACH-MEAL-PHOTO-M (DM-PARITY, owner 203-D8): the coach's food review shows the client's meal photo, drawn exactly
 * like a space photo (SpacePhoto, lifted from SpaceChatRow). The server already sends it on each timeline meal
 * (b:src/coach/coach.service.ts:547, :565; the shape b:src/log/meal-photo.service.ts:22-27, a link signed for 900 s).
 * - The photo sits under the food name at its own shape; a link the server could not sign is the space's empty frame;
 *   a meal with no photo draws none.
 * - The box hides itself from screen readers, so its wrapper says the space's word "Photo".
 * - A picture that fails (its link expired) shows the empty frame and re-reads the review once, quietly: the rows
 *   stay, the fresh link replaces the old one; a second failure re-reads nothing more; a failed re-read keeps the rows.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import api from '../../../../services/api';
import { FoodLogReviewSection } from '../FoodLogReviewSection';
import { makeStyles } from '../styles';
import type { RecordedFoodEntry } from '../../../../api/coachFoodReviewApi';
import type { ThemeColors } from '../../../../theme/ThemeProvider';
import { useCurrentMacrosForClient } from '../../../../hooks/useMacros';

jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn() } }));
jest.mock('../../../../hooks/useMacros', () => ({ useCurrentMacrosForClient: jest.fn() }));
jest.mock('@expo/vector-icons', () => {
  const ReactActual = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return { Ionicons: ({ name }: { name: string }) => ReactActual.createElement(Text, { testID: `icon-${name}` }, name) };
});

type Json = { type: string; props: Record<string, unknown>; children: (Json | string)[] | null };
/** The host node whose own children hold the node with this testID. */
function holder(node: Json | (Json | string)[] | string | null, testID: string): Json | null {
  if (!node || typeof node === 'string') return null;
  if (Array.isArray(node)) return node.reduce<Json | null>((hit, n) => hit ?? holder(n, testID), null);
  if (node.children?.some((c) => typeof c !== 'string' && c.props.testID === testID)) return node;
  return holder(node.children, testID);
}
const H = { includeHiddenElements: true } as const;
const colors = {} as ThemeColors;
const props = { clientId: 'client-a', today: '2026-12-02', colors, styles: makeStyles(colors) };
const get = api.get as jest.Mock;
const flat = (style: unknown) => (StyleSheet.flatten(style as object) ?? {}) as { aspectRatio?: number };
const OLD = 'https://signed.example/meal-1.jpg?sig=old';
const FRESH = 'https://signed.example/meal-1.jpg?sig=fresh';

function meal(id: string, photo?: RecordedFoodEntry['photo']): RecordedFoodEntry {
  return {
    id, date: '2026-12-02', meal_type: 'lunch', quantity_multiplier: 1,
    food_item: { name: `Food ${id}`, calories: 500, protein_g: 30, carbs_g: 50, fat_g: 15 },
    ...(photo === undefined ? {} : { photo }),
  };
}
const photo = (url: string | null, width = 900, height = 1200) => ({ url, width, height, expires_at: '2026-12-03T03:15:00.000Z' });
/** Each timeline read answers the next page in turn (the last one repeats). */
function answer(...pages: Array<RecordedFoodEntry[] | Error>) {
  let i = 0;
  get.mockImplementation(async () => {
    const page = pages[Math.min(i, pages.length - 1)];
    i += 1;
    if (page instanceof Error) throw page;
    return { data: { meals: page } };
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  (useCurrentMacrosForClient as jest.Mock).mockReturnValue({ data: null, isLoading: false, isError: false, refetch: jest.fn() });
});
afterEach(() => { jest.restoreAllMocks(); });

describe('COACH-MEAL-PHOTO-M: the meal photo on the coach\'s food review', () => {
  it.each([
    ['a portrait photo (3:4)', 900, 1200, 0.75],
    ['a very wide photo, kept at 2:1', 4000, 1000, 2],
  ])('%s draws under the food name at its shape, as the space box', async (_name, width, height, shape) => {
    answer([meal('m1', photo(OLD, width, height))]);
    await render(<FoodLogReviewSection {...props} />);
    await waitFor(() => expect(screen.getByText('Food m1')).toBeTruthy());
    const box = screen.getByTestId('coach-meal-photo-box-m1', H);
    expect(flat(box.props.style).aspectRatio).toBeCloseTo(shape);
    expect(box.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(screen.getByTestId('coach-meal-photo-image-m1', H).props.source).toEqual({ uri: OLD });
    // Under the food name, before the macros line: the next sibling of the name in the meal's card.
    const card = holder(screen.toJSON() as Json, 'coach-meal-photo-m1')!;
    const kids = card.children!.filter((c): c is Json => typeof c !== 'string');
    const photoAt = kids.findIndex((k) => k.props.testID === 'coach-meal-photo-m1');
    expect(kids[photoAt - 1].children).toEqual(['Food m1']);
    expect(String(kids[photoAt + 1].children?.join(''))).toMatch(/^30 g protein, /);
  });

  it('a link the server could not sign draws the space\'s empty frame', async () => {
    answer([meal('m1', photo(null))]);
    await render(<FoodLogReviewSection {...props} />);
    await waitFor(() => expect(screen.getByText('Food m1')).toBeTruthy());
    expect(screen.getByTestId('coach-meal-photo-box-m1', H)).toBeTruthy();
    expect(screen.getByTestId('icon-image-outline', H)).toBeTruthy();
    expect(screen.queryByTestId('coach-meal-photo-image-m1', H)).toBeNull();
  });

  it('a meal with no photo (null, or an older server without the field) draws none', async () => {
    answer([meal('m1', null), meal('m2')]);
    await render(<FoodLogReviewSection {...props} />);
    await waitFor(() => expect(screen.getByText('Food m1, Food m2')).toBeTruthy());
    expect(screen.queryByTestId(/^coach-meal-photo/, H)).toBeNull();
    expect(screen.queryByLabelText('Photo')).toBeNull();
  });

  it('a screen reader hears "Photo" for the meal photo', async () => {
    answer([meal('m1', photo(OLD))]);
    await render(<FoodLogReviewSection {...props} />);
    await waitFor(() => expect(screen.getByText('Food m1')).toBeTruthy());
    const spoken = screen.getByLabelText('Photo');
    expect(spoken.props.testID).toBe('coach-meal-photo-m1');
    expect(spoken.props.accessible).toBe(true);
  });

  it('one failed picture shows the empty frame and re-reads the review exactly once', async () => {
    answer([meal('m1', photo(OLD))], [meal('m1', photo(FRESH))]);
    await render(<FoodLogReviewSection {...props} />);
    await waitFor(() => expect(screen.getByText('Food m1')).toBeTruthy());
    expect(get).toHaveBeenCalledTimes(1);
    fireEvent(screen.getByTestId('coach-meal-photo-image-m1', H), 'error');
    await waitFor(() => expect(screen.getByTestId('coach-meal-photo-image-m1', H).props.source).toEqual({ uri: FRESH }));
    expect(get).toHaveBeenCalledTimes(2);
    expect(get).toHaveBeenLastCalledWith('/coach/clients/client-a/timeline?days=7');
    // The fresh link fails too: the frame stays empty and nothing more is read.
    fireEvent(screen.getByTestId('coach-meal-photo-image-m1', H), 'error');
    await waitFor(() => expect(screen.queryByTestId('coach-meal-photo-image-m1', H)).toBeNull());
    expect(screen.getByTestId('icon-image-outline', H)).toBeTruthy();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('two pictures failing together re-read once, and a failed re-read keeps the rows on screen', async () => {
    answer([meal('m1', photo(OLD)), meal('m2', photo(OLD))], new Error('offline'));
    await render(<FoodLogReviewSection {...props} />);
    await waitFor(() => expect(screen.getByText('Food m1, Food m2')).toBeTruthy());
    expect(screen.getByRole('button', { name: /^Lunch, 1,000 kcal\. Food m1, Food m2\. Photo\. 60 g protein/ })).toBeTruthy();
    fireEvent(screen.getByTestId('coach-meal-photo-image-m1', H), 'error');
    fireEvent(screen.getByTestId('coach-meal-photo-image-m2', H), 'error');
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    expect(screen.getByText('Food m1, Food m2')).toBeTruthy();
    expect(screen.getAllByTestId('icon-image-outline', H)).toHaveLength(2);
    expect(screen.queryByText(/could not be loaded/)).toBeNull();
    expect(screen.queryByText('Loading meals…')).toBeNull();
  });
});
