/**
 * For a page that can have two reads of one thing on the way at a time (PHONE-FINDS-3-M): `ask` as a read goes out gives it its
 * turn, and `take` says whether its answer counts. An answer that comes after that of a read asked later does not.
 */
export function answersInOrder() {
  let asked = 0;
  let newest = 0;
  const late = (turn: number) => turn < newest;
  return {
    ask: () => (asked += 1),
    late,
    take: (turn: number) => {
      if (late(turn)) return false;
      newest = turn;
      return true;
    },
  };
}
