/**
 * LINE-ON-M: what a client taps on the workout's pages, for the tests of what a workout keeps and sends. They render the real
 * screen with their own stand-ins; this only presses. The test hands over its own testing library, as for lineWorkout.tsx.
 */
type Library = Pick<typeof import('@testing-library/react-native'), 'act' | 'fireEvent' | 'screen' | 'waitFor'>;
export type LoggerPage = 'now' | 'pair' | 'rest' | 'done' | 'menu' | 'list' | 'sets' | 'notes';
const PAGES: readonly LoggerPage[] = ['now', 'pair', 'rest', 'done', 'menu', 'list', 'sets', 'notes'];

/** `settle`: what the test does until the app has answered, inside act; nothing by itself. */
export function loggerOf(library: Library, settle: () => Promise<unknown> = async () => undefined) {
  const { act, fireEvent, waitFor } = library;
  let gone = 0;
  const page = () => PAGES.filter((name) => library.screen.queryByTestId(`line-${name}`)).join() as LoggerPage | '';
  /**
   * Two taps on the big button within half a second are one: each tap here comes a second after the one before. `times`: so many in
   * one instant. The page is drawn after the tap and before the answer, as on a phone: a send that begins and ends unseen would
   * leave "Try again" without an effect.
   */
  const tap = async (testID: string, times = 1) => {
    await act(async () => {
      const real = Date.now; // the phone's, or the test's own
      gone += 1000;
      Date.now = () => real.call(Date) + gone;
      const target = library.screen.getByTestId(testID);
      try { await Promise.all(Array.from({ length: times }, () => fireEvent.press(target))); } finally { Date.now = real; }
    });
    await act(async () => { await settle(); });
  };
  const more = async (row: string) => { await tap('line-dots'); await tap(row); };
  return {
    page,
    tap,
    /** "Done", "Start set 2", "Send to Sam": the big button's words. */
    button: () => library.screen.getByTestId('line-button').props.accessibilityLabel as string,
    /** The set in front is done. A rest that follows is passed over, unless `rest` is kept. */
    doneSet: async (keepRest = false) => {
      if (page() === 'rest') await tap('line-button');
      await tap('line-button');
      if (!keepRest && page() === 'rest') await tap('line-button');
    },
    typeNumber: async (field: 'weight' | 'reps', text: string) => {
      await tap(`line-${field}`);
      await act(async () => { fireEvent.changeText(library.screen.getByTestId(`line-${field}-field`), text); await settle(); });
    },
    /** A row behind the dots: 'line-skip', 'line-swap', 'line-notes-row'. */
    more,
    openList: () => more('line-all'),
    saveForLater: () => more('line-later'),
    /** A note on the whole workout, and back to the page before it. */
    note: async (text: string) => {
      await more('line-notes-row');
      await act(async () => { fireEvent.changeText(library.screen.getByTestId('line-note-field'), text); await settle(); });
      await tap('line-cross');
    },
    /** From any page to the last one, and its button: "Send to Sam", or "Finish workout" for a workout of the client's own. */
    finish: async () => {
      if (page() !== 'done') await more('line-finish');
      await waitFor(() => expect(page()).toBe('done'));
      await tap('line-button');
    },
    /** How far the workout is, as the menu says it: ["24:18", "2 of 21 sets"]. */
    soFar: async () => {
      await tap('line-dots');
      const [, clock, sets] = (library.screen.getByTestId('line-all').props.accessibilityLabel as string).replace(/\u00a0/g, ' ').split(', ');
      await tap('line-cross');
      return [clock, sets] as const;
    },
  };
}
