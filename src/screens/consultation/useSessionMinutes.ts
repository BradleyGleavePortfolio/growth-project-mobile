import { useEffect, useRef, useState } from 'react';
import { workoutBuilderApi } from '../../api/workoutBuilderApi';
import { assignmentPrescription } from '../../utils/workout/assignmentPrescription';

type Minutes = readonly (number | null)[];
const NONE: Minutes = [];

const read = async (): Promise<Minutes> =>
  (await workoutBuilderApi.listMyAssignments()).filter((a) => !a.completed_at).map((a) => assignmentPrescription(a).durationMinutes);

/**
 * How long each session of the new plan takes, by the number Train shows. Asked for while the client reads the targets, so
 * that the plan page opens with it, and once more there if that failed. Kept nowhere; none while it is not known.
 */
export function useSessionMinutes(page: 'macro' | 'plan' | null): Minutes {
  const [minutes, setMinutes] = useState(NONE);
  const asked = useRef<Promise<Minutes>>(Promise.resolve(NONE));
  useEffect(() => {
    if (!page) return undefined;
    let here = true;
    asked.current = asked.current.then((had) => (had.length ? had : read())).catch(() => NONE);
    void asked.current.then((got) => { if (here && got.length) setMinutes(got); });
    return () => { here = false; };
  }, [page]);
  return minutes;
}
