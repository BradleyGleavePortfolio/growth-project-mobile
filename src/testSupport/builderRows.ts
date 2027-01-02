/**
 * BUILDER-ROWS-M: how a test reaches an exercise of the workout builder. On the list its row is closed: one button that says
 * it. What can be changed stands on the page behind that button, one exercise at a time. A test hands in the three tools of its
 * own library: this folder counts as the app's source, which loads nothing that is there for tests alone.
 */
import { exerciseById } from '../utils/workout/exerciseSearch';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a drawn part, as the test's library gives it
type Part = any;
type View = Record<'getByTestId' | 'queryByTestId' | 'queryAllByTestId' | 'getAllByLabelText', (words: string | RegExp) => Part>
  & { getByRole: (role: 'radio', how: { name: string }) => Part };
interface Row { name: string; numbers: string; note: string; sets?: string; count?: string; timed: boolean }
interface Tools {
  act: (run: () => Promise<void>) => PromiseLike<unknown>;
  fireEvent: { press: (part: Part) => unknown; changeText: (part: Part, text: string) => unknown };
  within: (part: Part) => Part;
}
const said = (part: Part): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
/** What the open card called them, as the page calls them now. */
const NOW: Record<string, string | RegExp> = {
  'Remove exercise': /^Remove from this (day|workout)$/, 'Rest (s)': /^Rest, /,
};

export function builderRows({ act, fireEvent, within }: Tools) {
  const press = (part: Part) => act(async () => { await fireEvent.press(part); });
  /** BUILDER-TOP-M: closes the sheet behind the three dots, if it is open. */
  const shutDots = async (v: View) => { if (v.queryByTestId('builder-menu-sheet')) await press(v.getAllByLabelText('Close')[0]); };
  /** Leaves the page of an exercise, if one is open, and "Reorder". */
  async function closeRow(v: View) {
    const done = v.queryByTestId('builder-exercise-done');
    if (done) await press(done);
    if (v.queryAllByTestId(/^move-up-/).length) await press(v.getByTestId('builder-reorder'));
  }
  /**
   * BUILDER-ORDER-M: the arrow of the exercise at this place of the list, behind "Reorder" now: its own, and where it stands at
   * the edge of its superset that of the whole superset.
   */
  async function arrow(v: View, way: string, i: number) {
    await closeRow(v);
    await shutDots(v);
    await press(v.getByTestId('builder-reorder'));
    const own = v.getByTestId(`move-${way}-${i}`);
    const block = v.queryAllByTestId(/^block-/).find((one: Part) => within(one).queryByTestId(`row-${i}-header`));
    return (own.props.accessibilityState?.disabled && within(block).queryByTestId(`move-${way}-whole`)) || own;
  }
  /** Opens the page of the row at this place of the list, the first being 0. */
  async function openRow(v: View, i = 0) {
    if (v.queryByTestId(`row-${i}-steppers`)) return;
    await closeRow(v);
    await shutDots(v);
    await press(v.getByTestId(`row-${i}-header`));
    await act(async () => undefined); // the phone has said by then whether it wants less motion
  }

  /** A box or a button of the open page, by its spoken name. */
  function onPage(v: View, name: string) {
    const [page, now] = [within(v.getByTestId('builder-exercise')), NOW[name] ?? name];
    return page.queryByLabelText(now) ?? page.getByRole('button', { name: now });
  }
  /** The rest of a row, or its time, as a box of seconds: a tap on its words makes them one. */
  async function restBox(v: View, i = 0, name = 'Rest') {
    await openRow(v, i);
    const words = within(v.getByTestId('builder-exercise')).queryByLabelText(new RegExp(`^${name}, `));
    if (words) await press(words);
    return onPage(v, `${name} in seconds`);
  }
  /** The same of any row: it is opened first. */
  async function ofRow(v: View, name: string, i = 0) {
    const [, way] = /^Move (?:exercise )?(up|down)$/.exec(name) ?? [];
    if (way) return arrow(v, way, i);
    await openRow(v, i);
    return onPage(v, name);
  }
  /** Presses it; any other button of the builder too, by its name. */
  const pressOn = async (v: View, name: string, i = 0) => {
    if (name === 'Redo change') return tapDots(v, 'redo');
    if (name === 'Undo last change') await closeRow(v); // the page of an exercise lies over it
    return press(/^(Increase|Decrease|Move|Remove) /.test(name) ? await ofRow(v, name, i) : v.getAllByLabelText(name)[i]);
  };
  const typeOn = async (v: View, name: string, text: string, i = 0) => {
    const box = name === 'Rest (s)' ? await restBox(v, i) : name === 'Time' ? await restBox(v, i, name) : await ofRow(v, name, i);
    await act(async () => { await fireEvent.changeText(box, text); });
  };
  const noteOn = async (v: View, text: string, i = 0) => {
    await openRow(v, i);
    await act(async () => { await fireEvent.changeText(v.getByTestId(`row-${i}-note`), text); });
  };

  /** BUILDER-PICKER-M: the page that adds exercises, opened by its button. */
  async function openPicker(v: View) {
    await closeRow(v);
    await shutDots(v);
    await press(v.getByTestId('builder-add'));
    await act(async () => undefined);
  }
  /** Finds an exercise of the list by its name, on that page, and ticks it. */
  async function tick(v: View, id: string) {
    const found = exerciseById(id);
    await act(async () => { await fireEvent.changeText(within(v.getByTestId('exercise-picker')).getByLabelText('Search exercise catalog'), found?.name ?? id); });
    await press(v.getByTestId(`pick-${found?.id}`));
  }
  /** As a coach adds exercises: the button, a tick on each, the button at the foot. */
  async function addExercises(v: View, ...ids: string[]) {
    await openPicker(v);
    for (const id of ids) await tick(v, id);
    await press(v.getByTestId('picker-add'));
  }

  /** BUILDER-TOP-M: the sheet behind the three dots. A line that leads on runs once the sheet has gone: that needs a Modal that says so (phoneWindows.tsx). */
  async function openDots(v: View) {
    await closeRow(v);
    if (!v.queryByTestId('builder-menu-sheet')) await press(v.getAllByLabelText('Workout actions')[0]);
  }
  /** The words of a line and whether it can be tapped; null when it is not there. */
  async function dotsLine(v: View, key: string) {
    await openDots(v);
    const line = v.queryByTestId(`menu-${key}`);
    const now = line && { words: said(line), off: !!line.props.accessibilityState?.disabled };
    await shutDots(v);
    return now;
  }
  const tapDots = async (v: View, key: string) => { await openDots(v); await press(v.getByTestId(`menu-${key}`)); };
  /** "Type and minutes": the box, in the open sheet. */
  async function minutesBox(v: View) {
    if (!v.queryByTestId('menu-done')) await tapDots(v, 'minutes');
    return v.getAllByLabelText('Estimated duration in minutes')[0];
  }
  const pickType = async (v: View, word: string) => {
    await minutesBox(v);
    await press(v.getByRole('radio', { name: word }));
    await press(v.getByTestId('menu-done'));
  };
  /** Typed there, and "Done". */
  async function typeMinutes(v: View, text: string) {
    const box = await minutesBox(v);
    await act(async () => { await fireEvent.changeText(box, text); });
    await press(v.getByTestId('menu-done'));
  }

  /** Every row as it stands on the list, page or no page. */
  const rowsOf = (v: View): Row[] => v.queryAllByTestId(/^row-\d+-header$/).map((row: Part, i: number) => {
    const inside = (part: string) => { const hit = within(row).queryByTestId(`row-${i}-${part}`); return hit ? said(hit) : ''; };
    const [, sets, count, timed] = /^(\d+) \u00d7 (\d+)( sec)?/.exec(inside('numbers')) ?? [];
    return { name: inside('name'), numbers: inside('numbers'), note: inside('words'), sets, count, timed: !!timed };
  });
  /** A note's box while its page is open; else what its closed row shows of it. */
  const noteBox = (v: View, i = 0) => v.queryByTestId(`row-${i}-note`) ?? { props: { value: rowsOf(v)[i].note } };
  return { closeRow, openRow, onPage, ofRow, pressOn, restBox, typeOn, noteOn, rowsOf, noteBox, openPicker, tick, addExercises, openDots, shutDots, dotsLine, tapDots, minutesBox, pickType, typeMinutes };
}
