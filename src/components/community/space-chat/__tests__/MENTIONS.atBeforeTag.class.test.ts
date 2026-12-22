/**
 * SWITCH-ON-M (OR-1218-7 F1, OR-DYN-10 (a)): the class behind LO1076R4.AtBeforeTag.followup.test.tsx, on the pure
 * half (mentions.ts editTags and placesFor). The rule: an edit that ends exactly at a tag's start moves the tag by the
 * edit's length and keeps it; a tag turns plain only when its own characters change.
 *
 * Why the C rows fail at 3cc3146b: changed() (:50-57) finds the edit by the longest common start, so an "@" typed,
 * pasted or deleted right before a tag reads as an edit one or more places later, inside the tag; editTags then keeps
 * the tag neither before nor after the edit and drops it, and Send carries no place for it.
 * The K rows hold the other side of the rule (green before and after the fix).
 */
import { editTags, placesFor, type MentionTag } from '../mentions';

const DANA = (start: number): MentionTag => ({ user_id: 'u-dana', name: 'Dana', start });
const JORDAN = (start: number): MentionTag => ({ user_id: 'u-jordan', name: 'Jordan', start });

type Row = {
  id: string;
  prev: string;
  next: string;
  tags: MentionTag[];
  text: string;
  kept: MentionTag[];
  removed?: MentionTag;
};

const CLASS: Row[] = [
  { id: 'C1 "@" typed right before a tag mid-message', prev: 'hi @Dana', next: 'hi @@Dana', tags: [DANA(3)], text: 'hi @@Dana', kept: [DANA(4)] },
  { id: 'C2 "@" typed right before a tag that opens the words', prev: '@Dana hi', next: '@@Dana hi', tags: [DANA(0)], text: '@@Dana hi', kept: [DANA(1)] },
  { id: 'C3 "@" deleted right before a tag', prev: 'hi @@Dana', next: 'hi @Dana', tags: [DANA(4)], text: 'hi @Dana', kept: [DANA(3)] },
  { id: 'C4 "@J" pasted right before "@Jordan"', prev: 'hi @Jordan', next: 'hi @J@Jordan', tags: [JORDAN(3)], text: 'hi @J@Jordan', kept: [JORDAN(5)] },
  { id: 'C5 "@home " pasted right before a tag', prev: 'hi @Jordan', next: 'hi @home @Jordan', tags: [JORDAN(3)], text: 'hi @home @Jordan', kept: [JORDAN(9)] },
  { id: 'C6 "@J" cut from right before "@Jordan"', prev: 'hi @J@Jordan', next: 'hi @Jordan', tags: [JORDAN(5)], text: 'hi @Jordan', kept: [JORDAN(3)] },
  {
    id: 'C7 "@" typed right before the second of two tags keeps both',
    prev: '@Dana @Jordan',
    next: '@Dana @@Jordan',
    tags: [DANA(0), JORDAN(6)],
    text: '@Dana @@Jordan',
    kept: [DANA(0), JORDAN(7)],
  },
];

const HOLD: Row[] = [
  { id: 'K1 a letter typed inside a tag still makes it plain', prev: 'hi @Dana', next: 'hi @Dxana', tags: [DANA(3)], text: 'hi @Dxana', kept: [] },
  { id: 'K2 backspace at a tag\'s end still takes the whole tag', prev: 'hi @Dana', next: 'hi @Dan', tags: [DANA(3)], text: 'hi ', kept: [], removed: DANA(3) },
  { id: 'K3 a letter typed right before a tag keeps it (already so)', prev: 'hi @Dana', next: 'hi x@Dana', tags: [DANA(3)], text: 'hi x@Dana', kept: [DANA(4)] },
  { id: 'K4 the "@" of a tag deleted makes it plain', prev: 'hi @Dana', next: 'hi Dana', tags: [DANA(3)], text: 'hi Dana', kept: [] },
];

describe('SWITCH-ON-M: an edit that ends at a tag\'s start keeps the tag (OR-1218-7 F1 class)', () => {
  it.each([...CLASS, ...HOLD].map((row) => [row.id, row] as const))('%s', (_id, row) => {
    const out = editTags(row.prev, row.next, row.tags);
    expect(out.text).toBe(row.text);
    expect(out.tags).toEqual(row.kept);
    if (row.removed) expect(out.removed).toEqual(row.removed);
    else expect(out.removed).toBeUndefined();
    // What Send carries: every kept tag, whole, at its place in the words.
    expect(placesFor(out.text, out.tags)).toEqual(
      row.kept.map((t) => ({ user_id: t.user_id, start: t.start, length: t.name.length + 1 })),
    );
  });
});
