/**
 * COACH-REMOVES-ANY-M: taking work off a client's plan: the question, the one request, and what is said after it.
 * Every sentence is held against the server (planned-workout-removal.ts there): what is not finished leaves the plan, missed
 * ones and one that is open on the client's phone too, and a workout that is finished after that still counts.
 */
import { useRef, useState } from "react";
import { Alert } from "react-native";
import type { TakenOff } from "../../../api/programsApi";
import { describeProgramFailure } from "../../../utils/programErrors";
import { generateIdempotencyKey } from "../../../utils/idempotency";
import { plural } from "./ProgramUi";

const NO_UNDO = "This cannot be undone.";
const start = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/**
 * What a program takes with it. `left` null: the page does not have every number yet. `missed`: the words for missed days, when
 * there are some or there may be. `done` null: the results are not shown to this coach.
 */
export function programText(who: string, left: number | null, done: number | null, missed: "" | "missed" | "any missed"): string {
  const those = missed ? `, ${missed} ones included` : "";
  const stay =
    done === null ? "Finished ones stay in the history."
    : done === 1 ? "The finished one stays in the history."
    : done > 0 ? `The ${done} finished ones stay in the history.` : "";
  if (left === 0) return ["No unfinished workout is left to take away.", stay, NO_UNDO].filter(Boolean).join(" ");
  const what =
    left === null ? `every workout ${who} has not finished${those}`
    : left === 1 ? `the one workout ${who} has not finished`
    : `the ${left} workouts ${who} has not finished${those}`;
  const open = `If ${who} has one open right now, it leaves the plan too, and it still counts when ${who} finishes it.`;
  return [`This takes away ${what}.`, stay, open, NO_UNDO].filter(Boolean).join(" ");
}

/** `planned`: "It is planned for Thursday, December 24." */
export const workoutText = (who: string, planned: string) =>
  `${planned} If ${who} has it open right now, it still counts when ${who} finishes it. ${NO_UNDO}`;

export const allText = (who: string) => `${start(who)} has not finished any of them. ${NO_UNDO}`;

/** After a program, with the server's own numbers; `off`: "Strength Base is off Maya's plan." Taken off elsewhere before: `off` alone. */
export function programLine(off: string, { removed, kept }: TakenOff): string {
  if (removed === 0) return off;
  const stay = kept > 0 ? `, ${plural(kept, "finished one stays", "finished ones stay")}` : "";
  return `${off} ${plural(removed, "workout was", "workouts were")} taken away${stay}.`;
}

export const workoutLine = (who: string, off: string, { removed, kept }: TakenOff) =>
  removed === 0 && kept > 0 ? `${start(who)} has already finished this one, so it stays.` : off;

/** `asked`: how many went into the request. One that is neither removed nor kept was off the plan before. */
export function allLine(who: string, asked: number, { kept }: TakenOff): string {
  if (kept >= asked) return `${start(who)} has already finished these, so they stay.`;
  const off = `${plural(asked - kept, "single workout is", "single workouts are")} off ${who}'s plan.`;
  return kept > 0 ? `${off} ${start(who)} has already finished ${plural(kept, "other, so it stays", "others, so they stay")}.` : off;
}

/** One thing to take off. `send` holds the request as it was asked for: a retry sends the same again. */
export interface TakeOff {
  id: string;
  /** The rows that go. */
  ids: string[];
  /** The place of the row, for the line after it. */
  at: number;
  title: string;
  text: string;
  send: (key: string) => Promise<TakenOff>;
  line: (answer: TakenOff) => string;
}

export type TakeOffAnswer = { what: TakeOff } & (
  | { is: "running" }
  | { is: "done"; line: string }
  | { is: "failed"; line: string; again: (() => void) | null; support: boolean }
);

const NO_ANSWER =
  "No answer from the server, so this may still be on the plan. Check your connection, then try again.";
/** The server has said no: the same request again gets the same answer. */
const REFUSED = [400, 401, 403, 404, 422];

/** One question at a time, one request for one yes. `after` runs once the server has taken it off. */
export function useTakeOff(after: (what: TakeOff) => void) {
  const [answer, setAnswer] = useState<TakeOffAnswer | null>(null);
  const [asking, running] = [useRef(false), useRef(false)];

  const run = async (what: TakeOff, key: string) => {
    if (running.current) return;
    running.current = true;
    setAnswer({ what, is: "running" });
    let line: string;
    try {
      line = what.line(await what.send(key));
    } catch (err) {
      // Telemetry gets these words: never the name of a client or a program.
      const failure = describeProgramFailure(err, "take this off the plan");
      const refused = REFUSED.includes(failure.status ?? 0);
      setAnswer({
        what,
        is: "failed",
        line: failure.status === null ? NO_ANSWER : failure.message,
        again: refused ? null : () => void run(what, key),
        support: failure.status !== null && failure.support,
      });
      return;
    } finally {
      running.current = false;
    }
    setAnswer({ what, is: "done", line });
    after(what);
  };

  const ask = (what: TakeOff) => {
    if (asking.current || running.current) return;
    asking.current = true;
    const key = generateIdempotencyKey();
    const close = () => { asking.current = false; };
    Alert.alert(what.title, what.text, [
      { text: "Keep", style: "cancel", onPress: close },
      { text: "Remove", style: "destructive", onPress: () => { if (asking.current) { close(); void run(what, key); } } },
    ]);
  };

  return { answer, ask };
}
