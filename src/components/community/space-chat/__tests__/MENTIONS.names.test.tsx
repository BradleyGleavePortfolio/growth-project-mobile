/**
 * COMMUNITY-MENTIONS-M, FIX-1076-1 (OPERATOR RULINGs OR-1210-10, OR-1210-11 and OR-1210-16 point 4): the words a pick
 * writes into a message, and how many people the @ list says it holds.
 * A tag sits in the body every member of the space reads, and growth-project-backend#1288 keeps a place only when the
 * words after "@" are memberName(stored name, fullNamesFor) (member-display-name.ts:13-30 at 06dbe5ef): the trimmed
 * full name in a 'clients' space, else the first whitespace-separated word, "Member" when no name is stored. The @ list
 * row, its spoken label (MEN-13) and its initial keep the name the list shows (the coach picks the right person); only
 * the inserted tag, MEN-14 and "Removed {name}" follow the rule. MEN-02 and the spoken narrow line say "1 person" for one.
 * NM1 the pure rule; NM2 to NM6 the composer; PW1 and PW2 the list's count; class-first: every word the phone writes for
 * a picked person. The new export is required inside its case, so this file compiles where it does not exist yet.
 */
import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGet = jest.fn();
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn(), delete: jest.fn() },
}));
const mockStore = new Map<string, string>();
jest.mock('../../../../storage/mmkv', () => ({
  cacheStorage: {
    getString: (k: string) => mockStore.get(k),
    getStringAsync: async (k: string) => mockStore.get(k),
    getAllKeys: async () => [...mockStore.keys()],
    set: (k: string, v: string) => { mockStore.set(k, v); },
    delete: (k: string) => { mockStore.delete(k); },
  },
}));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'viewer' }) }));
jest.mock('../spaceChatOutbox', () => ({
  REJECTED_WORDS: { title: 'Not sent', message: 'Change it and send again.' },
  spaceOutbox: { discard: jest.fn(), refusalShown: () => false },
  useSpaceOutbox: () => [],
}));
jest.mock('../../../messaging/ReplyComposer', () => ({ ReplyComposer: () => null }));

import { authEvents } from '../../../../utils/authEvents';
import SpaceChatComposer from '../SpaceChatComposer';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const load = (): any => require('../mentions');
const Composer = SpaceChatComposer as unknown as React.ComponentType<Record<string, unknown>>;
type Person = { user_id: string; display_name: string; role: string };
const coach: Person = { user_id: 'viewer', display_name: 'Dana Cole', role: 'coach' };
const jordan: Person = { user_id: 'u-jordan', display_name: 'Jordan Lee', role: 'student' };

let client: QueryClient;
let members: Person[] = [];
const settle = async () => {
  for (let i = 0; i < 10; i += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
};
type Node = { props: Record<string, unknown>; children: (Node | string)[] };
const textOf = (n: Node | string): string => (typeof n === 'string' ? n : n.children.map(textOf).join(''));
type R = Awaited<ReturnType<typeof render>>;
/** What the box shows: its value, or (with tags) the words of its pieces. */
const shown = (r: R) => {
  const f = r.getByTestId('space-chat-composer-field') as unknown as Node;
  return typeof f.props.value === 'string' ? f.props.value : textOf(f);
};
const type = async (r: R, text: string) => {
  await act(async () => { fireEvent.changeText(r.getByTestId('space-chat-composer-field'), text); });
  await settle();
};
const rows = (r: R) => r.queryAllByTestId(/^space-mention-row-/).map((n) => String(n.props.testID).replace('space-mention-row-', ''));
/** The composer of one space; `visibility` rides in mentionSpace as the screen hands it (absent: not given). */
const open = async (space: string, visibility?: unknown, onSend = jest.fn()) => render(
  <QueryClientProvider client={client}>
    <Composer cohortId={space} onSend={onSend} mentionSpace={visibility === undefined ? { spaceName: 'Everyone' } : { spaceName: 'Everyone', visibility }} />
  </QueryClientProvider>,
);
const pickJordan = async (r: R, typed = 'hi @Jo') => {
  await type(r, typed);
  await waitFor(() => expect(rows(r)).toEqual(['u-jordan']));
  await act(async () => { fireEvent.press(r.getByTestId('space-mention-row-u-jordan')); });
  await settle();
};
let announce: jest.SpyInstance;

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  members = [coach, jordan];
  mockGet.mockReset();
  mockGet.mockImplementation(async () => ({ data: { members, next_cursor: null } }));
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
});
afterEach(async () => {
  authEvents.emit('logout');
  await settle();
  client.clear();
  mockStore.clear();
  announce.mockRestore();
});

/** The server's rule, copied from growth-project-backend src/community/member-display-name.ts:13-30 at 06dbe5ef. */
const serverMemberName = (name: string | null | undefined, full: boolean): string => {
  if (full) return name?.trim() || 'Member';
  const first = (name ?? '').trim().split(/\s+/)[0] ?? '';
  return first.length > 0 ? first : 'Member';
};

describe('FIX-1076-1: a tag reads the name the space\'s members see (OR-1210-10)', () => {
  it('NM1: the rule is the server\'s memberName for every visibility and stored name', () => {
    const m = load();
    expect(typeof m.tagName).toBe('function');
    // stored name -> [in a 'clients' space, in any other space or with no or an unknown visibility]
    const names: [string, string, string][] = [
      ['Jordan Lee', 'Jordan Lee', 'Jordan'],
      ['  Jordan  Lee  ', 'Jordan  Lee', 'Jordan'],
      ['Cher', 'Cher', 'Cher'],
      ['', 'Member', 'Member'],
      ['   ', 'Member', 'Member'],
      ['Ana\tMaria Ruiz', 'Ana\tMaria Ruiz', 'Ana'],
      ['Анна Петрова', 'Анна Петрова', 'Анна'],
      ['Member', 'Member', 'Member'],
      ['Sam\nLee', 'Sam\nLee', 'Sam'],
      ['Zoë Ångström', 'Zoë Ångström', 'Zoë'],
    ];
    const visibilities: unknown[] = ['clients', 'package', 'public', 'members', undefined, 'secret', null, 7];
    for (const visibility of visibilities) {
      for (const [stored, full, first] of names) {
        const want = visibility === 'clients' ? full : first;
        expect([visibility, stored, m.tagName(stored, visibility)]).toEqual([visibility, stored, want]);
        expect(m.tagName(stored, visibility)).toBe(serverMemberName(stored, visibility === 'clients'));
      }
    }
    // A name the rule already gave (a member's list) stays as it is.
    expect(m.tagName(m.tagName('  Jordan  Lee  ', 'clients'), 'clients')).toBe('Jordan  Lee');
    expect(m.tagName(m.tagName('Jordan Lee', 'package'), 'package')).toBe('Jordan');
  });

  it('NM2: a coach in a \'package\' space picks "Jordan Lee": the row keeps the name, the tag and its place are "@Jordan"', async () => {
    const onSend = jest.fn();
    const r = await open('space-nm2', 'package', onSend);
    await type(r, 'hi @Jo');
    await waitFor(() => expect(rows(r)).toEqual(['u-jordan']));
    // The row, its label and its initial keep the list's name (R3).
    expect(r.getByLabelText('Mention Jordan Lee')).toBeTruthy();
    expect(r.getByText('J')).toBeTruthy();
    expect(r.getByText('Jordan Lee')).toBeTruthy();
    await act(async () => { fireEvent.press(r.getByTestId('space-mention-row-u-jordan')); });
    await settle();
    expect(shown(r)).toBe('hi @Jordan ');
    await act(async () => { fireEvent.press(r.getByTestId('space-chat-composer-send')); });
    expect(onSend).toHaveBeenCalledWith('hi @Jordan', [{ user_id: 'u-jordan', start: 3, length: 7 }]);
  });

  it('NM3: a \'clients\' space keeps the trimmed full name, inner spaces and all', async () => {
    members = [coach, { ...jordan, display_name: '  Jordan  Lee  ' }];
    const onSend = jest.fn();
    const r = await open('space-nm3', 'clients', onSend);
    await pickJordan(r);
    expect(shown(r)).toBe('hi @Jordan  Lee ');
    await act(async () => { fireEvent.press(r.getByTestId('space-chat-composer-send')); });
    expect(onSend).toHaveBeenCalledWith('hi @Jordan  Lee', [{ user_id: 'u-jordan', start: 3, length: 12 }]);
  });

  it('NM4: no visibility (an older server) or an unknown one: the first-name rule, never a full name', async () => {
    const onSend = jest.fn();
    const r = await open('space-nm4', undefined, onSend);
    await pickJordan(r);
    expect(shown(r)).toBe('hi @Jordan ');
    await act(async () => { fireEvent.press(r.getByTestId('space-chat-composer-send')); });
    expect(onSend).toHaveBeenCalledWith('hi @Jordan', [{ user_id: 'u-jordan', start: 3, length: 7 }]);
    const u = await open('space-nm4b', 'secret');
    await pickJordan(u);
    expect(shown(u)).toBe('hi @Jordan ');
  });

  it('NM5: a \'public\' space, a person who came by the link and is shown "Sam": "@Sam"', async () => {
    members = [coach, { user_id: 'u-sam', display_name: 'Sam', role: 'student' }];
    const onSend = jest.fn();
    const r = await open('space-nm5', 'public', onSend);
    await type(r, '@S');
    await waitFor(() => expect(rows(r)).toEqual(['u-sam']));
    await act(async () => { fireEvent.press(r.getByTestId('space-mention-row-u-sam')); });
    await settle();
    expect(shown(r)).toBe('@Sam ');
    await act(async () => { fireEvent.press(r.getByTestId('space-chat-composer-send')); });
    expect(onSend).toHaveBeenCalledWith('@Sam', [{ user_id: 'u-sam', start: 0, length: 4 }]);
  });

  it('NM6: MEN-14 says the tag\'s words in a \'package\' space: "Jordan, mentioned"', async () => {
    const r = await open('space-nm6', 'package');
    await pickJordan(r);
    expect(announce).toHaveBeenCalledWith('Jordan, mentioned');
    expect(announce).not.toHaveBeenCalledWith('Jordan Lee, mentioned');
  });

  it('NM6: MEN-14 in a \'clients\' space: "Jordan Lee, mentioned"', async () => {
    const r = await open('space-nm6b', 'clients');
    await pickJordan(r);
    expect(announce).toHaveBeenCalledWith('Jordan Lee, mentioned');
  });

  it('NM6: a backspace into the \'package\' tag says "Removed Jordan" and takes the whole tag', async () => {
    const r = await open('space-nm6c', 'package');
    await pickJordan(r);
    const words = shown(r);
    await type(r, words.slice(0, -1)); // the space after the tag
    await type(r, words.slice(0, -2)); // one more: the whole tag goes
    expect(shown(r)).toBe('hi ');
    expect(announce).toHaveBeenCalledWith('Removed Jordan');
  });
});

describe('FIX-1076-1: the @ list says "1 person" for one (OR-1210-11)', () => {
  it('PW1: one other person: "· 1 person"', async () => {
    const r = await open('space-pw1', 'package');
    await type(r, '@');
    await waitFor(() => expect(rows(r)).toEqual(['u-jordan']));
    expect(r.getByText('· 1 person')).toBeTruthy();
    expect(r.queryByText('· 1 people')).toBeNull();
  });

  it('PW1: two other people "· 2 people", none "· 0 people"', async () => {
    members = [coach, jordan, { user_id: 'u-amy', display_name: 'Amy', role: 'student' }];
    const two = await open('space-pw1b', 'package');
    await type(two, '@');
    await waitFor(() => expect(rows(two)).toEqual(['u-jordan', 'u-amy']));
    expect(two.getByText('· 2 people')).toBeTruthy();
    await two.unmount();
    members = [coach];
    const none = await open('space-pw1c', 'package');
    await type(none, '@');
    expect(await none.findByText('· 0 people')).toBeTruthy();
  });

  it('PW2: the list narrows to one and says "1 person"', async () => {
    members = [coach, jordan, { user_id: 'u-amy', display_name: 'Amy', role: 'student' }];
    const r = await open('space-pw2', 'package');
    await type(r, '@');
    await waitFor(() => expect(rows(r)).toEqual(['u-jordan', 'u-amy']));
    await type(r, '@A');
    expect(rows(r)).toEqual(['u-amy']);
    expect(announce).toHaveBeenCalledWith('1 person');
    expect(announce).not.toHaveBeenCalledWith('1 people');
  });

  it('PW2: narrowing to two says "2 people", to none "0 people"', async () => {
    members = [coach, jordan, { user_id: 'u-jody', display_name: 'Jody', role: 'student' }, { user_id: 'u-amy', display_name: 'Amy', role: 'student' }];
    const r = await open('space-pw2b', 'package');
    await type(r, '@');
    await waitFor(() => expect(rows(r)).toEqual(['u-jordan', 'u-jody', 'u-amy']));
    await type(r, '@J');
    expect(rows(r)).toEqual(['u-jordan', 'u-jody']);
    expect(announce).toHaveBeenLastCalledWith('2 people');
    await type(r, '@Jz');
    expect(announce).toHaveBeenLastCalledWith('0 people');
  });
});

describe('FIX-1076-1 class-first: every word the phone writes for a picked person follows the one rule', () => {
  // [visibility, stored name, the tag's words]: the box, the kept draft tag, MEN-14, "Removed {name}" and the place.
  const table: [unknown, string, string][] = [
    ['package', 'Jordan Lee', 'Jordan'],
    ['members', 'Jordan Lee', 'Jordan'],
    ['clients', 'Jordan Lee', 'Jordan Lee'],
    ['clients', '  Jordan  Lee  ', 'Jordan  Lee'],
    [undefined, 'Jordan Lee', 'Jordan'],
    ['public', 'Jordan', 'Jordan'],
    ['package', 'Jordan\tLee', 'Jordan'],
    ['clients', '   ', 'Member'],
    ['package', '', 'Member'],
  ];
  it('class-first: the pick, the kept draft tag, MEN-14, "Removed {name}" and the send all carry the tag\'s words', async () => {
    let n = 0;
    for (const [visibility, stored, want] of table) {
      n += 1;
      const space = `space-cf${n}`;
      members = [coach, { ...jordan, display_name: stored }];
      announce.mockClear();
      const onSend = jest.fn();
      const r = await open(space, visibility, onSend);
      await type(r, 'hi @');
      await waitFor(() => expect(rows(r)).toEqual(['u-jordan']));
      expect(r.getByLabelText(`Mention ${stored}`)).toBeTruthy(); // the row's label keeps the list's name
      await act(async () => { fireEvent.press(r.getByTestId('space-mention-row-u-jordan')); });
      await settle();
      const label = `@${want}`;
      expect([visibility, stored, shown(r)]).toEqual([visibility, stored, `hi ${label} `]);
      expect(announce).toHaveBeenCalledWith(`${want}, mentioned`);
      // The draft keeps the tag with the words it was put with.
      expect(JSON.parse(mockStore.get(`chat_draft_tags@viewer:space:${space}`) ?? 'null')).toEqual([{ user_id: 'u-jordan', name: want, start: 3 }]);
      // A backspace into it says its words and takes it whole.
      const words = shown(r);
      await type(r, words.slice(0, -1));
      await type(r, words.slice(0, -2));
      expect(announce).toHaveBeenCalledWith(`Removed ${want}`);
      expect(shown(r)).toBe('hi ');
      // Picked again and sent: one place, "@" + the tag's words in UTF-16 units.
      await type(r, 'hi @');
      await waitFor(() => expect(rows(r)).toEqual(['u-jordan']));
      await act(async () => { fireEvent.press(r.getByTestId('space-mention-row-u-jordan')); });
      await settle();
      await act(async () => { fireEvent.press(r.getByTestId('space-chat-composer-send')); });
      expect(onSend).toHaveBeenCalledWith(`hi ${label}`, [{ user_id: 'u-jordan', start: 3, length: label.length }]);
      await r.unmount();
    }
  });
});
