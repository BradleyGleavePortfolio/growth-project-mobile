/** Pages of Train that hold work with no other copy, or a live workout: what opens Train from outside leaves them open. */
const IN_HAND = ['ActiveWorkout', 'RoutineBuilder', 'WorkoutHistoryEdit', 'RunLog', 'OwnWorkout'];

type State = { routes: { name: string; state?: State }[] };
type Navigation = { navigate: (tab: string, to?: object) => void; getParent?: () => { getState?: () => unknown } | undefined };

/**
 * BACK-TO-ORIGIN-M-2: "Open Train" and the Movements dial of Home lead to Train's first page, not to a chat or a page left
 * open over it. With work in hand there they lead to that work: opening the first page would close it without a question.
 */
export function openTrain(navigation: Navigation): void {
  const tabs = navigation.getParent?.()?.getState?.() as State | undefined;
  const open = tabs?.routes.find((r) => r.name === 'WorkoutTab')?.state?.routes ?? [];
  if (open.some((r) => IN_HAND.includes(r.name))) navigation.navigate('WorkoutTab');
  else navigation.navigate('WorkoutTab', { screen: 'WorkoutMain', pop: true });
}
