/**
 * REAL-MENDS-1: which other program a ticked client has in the weeks of the one that is about to be given, read before
 * Assign. The words are those the results already use (several/giving, resultLine): "Also on Strong Start until Jan 29".
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { programsApi, type PlannedProgram } from "../../../api/programsApi";
import { joinNames } from "../../../utils/log/foodDay";
import { shortDay } from "../several/giving";
import { namesLine } from "../several/several";

/** Requests at a time, and clients read on one page: "Select all" of a long list is not a read for each of them. */
const AT_ONCE = 4;
const MOST = 50;

/** The open programs of each of `ids`, as they come. Nobody is in it whose list did not load: nothing is said of them. */
export function useProgramsOf(ids: string[]) {
  const [programs, setPrograms] = useState<Map<string, PlannedProgram[]>>(() => new Map());
  const wanted = useRef(ids);
  wanted.current = ids;
  const asked = useRef(new Set<string>());
  const going = useRef(0);
  const round = useRef(0);
  const read = useCallback(() => {
    const next = wanted.current.find((id) => !asked.current.has(id));
    if (next === undefined || going.current >= AT_ONCE || asked.current.size >= MOST) return;
    asked.current.add(next);
    going.current += 1;
    const mine = round.current;
    void (async () => {
      try {
        const plan = await programsApi.plannedWorkouts(next);
        if (mine === round.current && Array.isArray(plan?.programs)) setPrograms((was) => new Map(was).set(next, plan.programs));
      } catch {
        // A server without the list, or one that refuses it: the page is as it was.
      }
      going.current -= 1;
      read();
    })();
    read();
  }, []);
  const key = ids.join();
  useEffect(read, [key, read]);
  /** After something was given the plans are other ones. */
  const again = useCallback(() => {
    round.current += 1;
    asked.current.clear();
    setPrograms(new Map());
    read();
  }, [read]);
  return { programs, again };
}

/** Those of `programs` with a day left between `from` and `to`, the last day of what is given (null: not known). */
const inTheWay = (programs: PlannedProgram[] | undefined, from: string, to: string | null) =>
  (programs ?? []).filter((p) => p.last_on >= from && (to === null || p.first_on <= to));
const until = (programs: PlannedProgram[]) => joinNames(programs.map((p) => `${p.name} until ${shortDay(p.last_on)}`));

/** Under the client's name; undefined when nothing is in the way. */
export function alsoOn(programs: PlannedProgram[] | undefined, from: string, to: string | null): string | undefined {
  const others = inTheWay(programs, from, to);
  return others.length ? `Also on ${until(others)}` : undefined;
}

/** One line over the button for everybody who would get it. */
export function alsoOnLine(people: { name: string; programs?: PlannedProgram[] }[], from: string, to: string | null): string | null {
  const theirs = people.map((p) => ({ name: p.name, others: inTheWay(p.programs, from, to) })).filter((p) => p.others.length);
  if (theirs.length === 0) return null;
  if (theirs.length === 1) return `${theirs[0].name} is also on ${until(theirs[0].others)}.`;
  return `${namesLine(theirs.map((p) => p.name))} are also on another program.`;
}
