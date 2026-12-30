/**
 * COMMUNITY-MENTIONS-M (#ALM-E88, D89 op 2): the pure half of a mention, mentions.ts. Every new module is required
 * inside its case, so this file compiles at the base, where mentions.ts does not exist yet.
 * T1 places count after the trim; T2 places are UTF-16 code units (never Array.from); T3 a tag goes whole; T11 a place
 * that does not fit is drawn plain; T14 a pick names someone, a typed name names no one; class-first: one table walks a
 * text from the field to the row and back.
 */
type Tag = { user_id: string; name: string; start: number };
type Sent = { user_id: string; start: number; length: number };
type Read = { id: string; name: string; places: { start: number; length: number }[] };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const load = (): any => require('../mentions');

const jordan: Tag = { user_id: 'u-jordan', name: 'Jordan', start: 0 };

describe('COMMUNITY-MENTIONS-M: places, trim and pieces (mentions.ts)', () => {
  it('T1: places count on the body as sent, after String.prototype.trim; a tag the trim cuts is dropped', () => {
    const m = load();
    // Three leading spaces and two trailing: the body sent is "@Jordan hi", so the tag starts at 0.
    expect(m.placesFor('   @Jordan hi  ', [{ ...jordan, start: 3 }])).toEqual([{ user_id: 'u-jordan', start: 0, length: 7 }]);
    // A newline and a tab are trimmed the same way the server trims.
    expect(m.placesFor('\n\t@Jordan', [{ ...jordan, start: 2 }])).toEqual([{ user_id: 'u-jordan', start: 0, length: 7 }]);
    // A name that ends in a space: its last unit is cut by the trim, so it no longer fits and is not sent.
    expect(m.placesFor('hi @Sam ', [{ user_id: 'u-sam', name: 'Sam ', start: 3 }])).toEqual([]);
    // Words that no longer match the tag (edited under it) are not sent.
    expect(m.placesFor('hi @Jordon', [{ ...jordan, start: 3 }])).toEqual([]);
  });

  it('T2: places are UTF-16 code units, so an emoji before a tag counts two', () => {
    const m = load();
    const text = '\u{1F600} @Jordan';
    expect(text.indexOf('@')).toBe(3);
    expect(Array.from(text).indexOf('@')).toBe(2); // what a code-point count would send: the wrong letters
    expect(m.placesFor(text, [{ ...jordan, start: 3 }])).toEqual([{ user_id: 'u-jordan', start: 3, length: 7 }]);
    const pieces = m.mentionPieces(`${text} hi`, [{ id: 'u-jordan', name: 'Jordan Lee', places: [{ start: 3, length: 7 }] }], null);
    expect(pieces.map((p: { text: string }) => p.text)).toEqual(['\u{1F600} ', '@Jordan Lee', ' hi']);
  });

  it('NAMES-OPT-IN: a tag is drawn with the name the server gives this reader now, whatever words the message holds', () => {
    const m = load();
    const drawn = (body: string, name: string, length: number) =>
      m.mentionPieces(body, [{ id: 'u-jordan', name, places: [{ start: 3, length }] }], null).map((p: { text: string }) => p.text);
    // Written while Jordan showed the full name, read after a "no": the full name is nowhere in what is drawn.
    expect(drawn('hi @Jordan Lee, ready?', 'Jordan', 11)).toEqual(['hi ', '@Jordan', ', ready?']);
    // Written with the first name, read by the coach, or after a "yes".
    expect(drawn('hi @Jordan, ready?', 'Jordan Lee', 7)).toEqual(['hi ', '@Jordan Lee', ', ready?']);
  });

  it('T3: backspace at the end of a tag deletes it whole; any other edit inside makes it plain', () => {
    const m = load();
    const tags: Tag[] = [{ ...jordan, start: 3 }];
    // "hi @Jordan" -> backspace at the tag's end -> "hi @Jorda": the whole tag goes.
    const back = m.editTags('hi @Jordan', 'hi @Jorda', tags);
    expect(back.text).toBe('hi ');
    expect(back.tags).toEqual([]);
    expect(back.removed).toEqual({ ...jordan, start: 3 });
    // A letter typed inside the tag: the words stay as typed and the tag becomes plain text.
    const inside = m.editTags('hi @Jordan', 'hi @Jorxdan', tags);
    expect(inside).toEqual({ text: 'hi @Jorxdan', tags: [] });
    // Text typed before a tag moves it; text typed after it leaves it.
    expect(m.editTags('hi @Jordan', 'oh hi @Jordan', tags).tags).toEqual([{ ...jordan, start: 6 }]);
    expect(m.editTags('hi @Jordan ', 'hi @Jordan yes', tags).tags).toEqual([{ ...jordan, start: 3 }]);
    // The cursor never rests inside a tag: it goes to the tag's end.
    expect(m.snapCursor({ start: 5, end: 5 }, tags)).toEqual({ start: 10, end: 10 });
    expect(m.snapCursor({ start: 3, end: 3 }, tags)).toEqual({ start: 3, end: 3 });
  });

  it('T11: a place that does not fit is drawn plain and never throws', () => {
    const m = load();
    const body = '@Jordan hi';
    const bad: Read[] = [
      { id: 'a', name: 'A', places: [{ start: 40, length: 3 }] }, // past the end
      { id: 'b', name: 'B', places: [{ start: -1, length: 3 }] }, // before the start
      { id: 'c', name: 'C', places: [{ start: 0, length: 0 }] }, // empty
      { id: 'd', name: 'D', places: [{ start: 1.5, length: 2 }] }, // not a whole unit
      { id: 'e', name: 'E', places: [{ start: 8, length: 9 }] }, // runs past the end
    ];
    expect(() => m.mentionPieces(body, bad, null)).not.toThrow();
    expect(m.mentionPieces(body, bad, null)).toBeNull();
    // Two places that overlap: the first one fits, the second is drawn plain.
    const two = m.mentionPieces(body, [
      { id: 'u-jordan', name: 'Jordan', places: [{ start: 0, length: 7 }] },
      { id: 'u-x', name: 'X', places: [{ start: 3, length: 4 }] },
    ], null);
    expect(two.filter((p: { mention?: unknown }) => p.mention).map((p: { text: string }) => p.text)).toEqual(['@Jordan']);
    // A malformed list (not an array, places missing) is no tag at all.
    expect(m.mentionPieces(body, 'nope', null)).toBeNull();
    expect(m.mentionPieces(body, [{ id: 'x' }], null)).toBeNull();
  });

  it('T14: a pick names its person by id; a typed name names no one', () => {
    const m = load();
    const q = m.mentionQuery('hi @Jo', 6, []);
    expect(q).toEqual({ start: 3, query: 'Jo' });
    const picked = m.pickTag('hi @Jo', [], q, 6, { user_id: 'u-jordan', display_name: 'Jordan' });
    expect(picked.text).toBe('hi @Jordan ');
    expect(picked.cursor).toBe(11);
    expect(picked.tags).toEqual([{ user_id: 'u-jordan', name: 'Jordan', start: 3 }]);
    expect(m.placesFor(picked.text, picked.tags)).toEqual([{ user_id: 'u-jordan', start: 3, length: 7 }]);
    // The same words typed by hand: no tag, nothing sent.
    expect(m.placesFor('hi @Jordan ', [])).toEqual([]);
    // "@" opens only at a word start, before the cursor, with letters only after it.
    expect(m.mentionQuery('mail@Jo', 7, [])).toBeNull();
    expect(m.mentionQuery('@', 1, [])).toEqual({ start: 0, query: '' });
    expect(m.mentionQuery('@Jo hi', 6, [])).toBeNull();
    // Inside a tag there is no new list.
    expect(m.mentionQuery('@Jordan', 7, [jordan])).toBeNull();
    // At most 20 are sent, in the order they appear.
    const many: Tag[] = Array.from({ length: 22 }, (_, i) => ({ user_id: `u${i}`, name: 'A', start: i * 3 }));
    const text = many.map(() => '@A ').join('');
    const sent: Sent[] = m.placesFor(text, many);
    expect(sent).toHaveLength(m.MENTIONS_MAX);
    expect(m.MENTIONS_MAX).toBe(20);
    expect(sent[19]).toEqual({ user_id: 'u19', start: 57, length: 2 });
  });

  it('the label is made in one place: "@" + the name the list shows', () => {
    const m = load();
    expect(m.tagLabel('Jordan')).toBe('@Jordan');
    expect(m.pickTag('@', [], { start: 0, query: '' }, 1, { user_id: 'u', display_name: 'Jo Rivera' }).text).toBe(`${m.tagLabel('Jo Rivera')} `);
  });

  it('class-first: one text crosses every boundary with its places in UTF-16 units on the trimmed body', () => {
    const m = load();
    // Each row: what the field holds, the tags it holds, then what is sent, kept, read back and drawn.
    const rows: { field: string; tags: Tag[]; sent: Sent[]; drawn: string[] }[] = [
      { field: '@Jordan hi', tags: [jordan], sent: [{ user_id: 'u-jordan', start: 0, length: 7 }], drawn: ['@Jordan', ' hi'] },
      { field: '  @Jordan hi', tags: [{ ...jordan, start: 2 }], sent: [{ user_id: 'u-jordan', start: 0, length: 7 }], drawn: ['@Jordan', ' hi'] },
      { field: '\u{1F44B}\u{1F3FD} @Jordan', tags: [{ ...jordan, start: 5 }], sent: [{ user_id: 'u-jordan', start: 5, length: 7 }], drawn: ['\u{1F44B}\u{1F3FD} ', '@Jordan'] },
      { field: 'no tag @Jordan', tags: [], sent: [], drawn: ['no tag @Jordan'] },
    ];
    for (const r of rows) {
      const body = r.field.trim(); // composer :51, :95
      const sent = m.placesFor(r.field, r.tags);
      expect(sent).toEqual(r.sent);
      // The outbox keeps them across a reload (a JSON round trip) and the row draws them while it waits.
      const kept = m.cleanSent(JSON.parse(JSON.stringify(sent)));
      expect(kept ?? []).toEqual(r.sent);
      const local = m.sentAsRead(kept, body);
      // The server reads them back per reader as { id, name, places }.
      const read: Read[] = r.sent.map((s) => ({ id: s.user_id, name: 'Jordan Lee', places: [{ start: s.start, length: s.length }] }));
      // The tag is drawn with the list's own name: as typed while it waits, then the server's.
      for (const [list, name] of [[local, '@Jordan'], [read, '@Jordan Lee']] as const) {
        const pieces = m.mentionPieces(body, list, null);
        expect(pieces ? pieces.map((p: { text: string }) => p.text) : [body]).toEqual(r.drawn.map((w) => (w === '@Jordan' ? name : w)));
      }
    }
    // A malformed kept value is dropped; the row keeps its text.
    expect(m.cleanSent('x')).toBeUndefined();
    expect(m.cleanSent([{ user_id: 1, start: 0, length: 2 }])).toBeUndefined();
  });
});
