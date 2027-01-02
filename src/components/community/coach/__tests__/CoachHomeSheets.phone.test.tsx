/**
 * PHONE-FINDS-M: the sheet behind the community's name, laid out by the phone's own engine. Its first row showed the name at
 * the right and no "Community name": with flex and no width of their own the words got no room. A browser gives them some.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';
import { CoachHomeSheet, homeMenu } from '../CoachHomeSheets';

const PAGES = ['CoachCommunityInbox', 'CoachCommunityDmList', 'CoachCommunityEvents', 'CoachCommunityModeration', 'CoachCommunityEditLayout'];
const SHEET = { of: null, opening: 1, visible: true, there: true, open: () => undefined, close: () => undefined, onGone: () => undefined };
const words = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(words).join(''));
const find = (parts: Array<Part | string>, testID: string): Part | undefined => {
  for (const part of parts) {
    if (typeof part === 'string') continue;
    const found = part.props.testID === testID ? part : find(part.children ?? [], testID);
    if (found) return found;
  }
  return undefined;
};

it.each([360, 390, 412].flatMap((width) => [1, 1.3].flatMap((text) => ['Iron Club', 'The Early Morning Strength Community'].map((name) => [width, text, name] as const))))(
  '%i wide, text %f, "%s": every row says its words', async (width, fontScale, name) => {
    const window = { width, height: 844, scale: 3, fontScale };
    Dimensions.set({ window, screen: window });
    await render(
      <SafeAreaProvider initialMetrics={{ insets: { top: 47, bottom: 34, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height: 844 } }}>
        <CoachHomeSheet id="menu" sheet={SHEET as never} rows={homeMenu(PAGES, { inbox: 3, reports: 0 }, name)} onPick={() => undefined} />
      </SafeAreaProvider>,
    );
    const all = onPhone([find([screen.toJSON() as unknown as Part | Part[]].flat(), 'menu')!], { width, height: 844, fontScale });
    const placed = (said: string) => all.find((one) => one.part.type === 'Text' && words(one.part) === said)!;
    for (const said of ['Community name', 'Inbox', 'Direct messages', 'Events', 'Reports', 'Edit layout']) {
      expect([said, placed(said).width >= 40, Math.round(placed(said).height / (22 * fontScale))]).toEqual([said, true, 1]); // one line
    }
    const [label, value] = [placed('Community name'), placed(name)];
    expect(value.width).toBeGreaterThanOrEqual(72);
    expect(value.x).toBeGreaterThanOrEqual(label.x + label.width);
    expect(value.x + value.width).toBeCloseTo(width - 20, 0);
  });
