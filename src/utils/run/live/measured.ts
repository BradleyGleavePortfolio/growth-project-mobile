/** LIVE-RUN: the kinds whose distance the phone can measure: outdoors, on the ground. All others have a clock alone. */
import { exerciseNameKey } from '../../workout/exerciseSearch';

/** The fastest a person goes, in meters a second: a jump beyond it is no step. Sprints reach 12, a bike downhill 22. */
const FASTEST: Record<string, number> = {
  Walk: 4, Hiking: 4, 'Outdoor Run': 8, 'Easy Run': 8, 'Long Run': 8, 'Tempo Run': 8, 'Interval Run': 11, 'Hill Repeats': 11, Sprint: 12.5, 'Outdoor Cycling': 25,
};
const BY_NAME = new Map(Object.entries(FASTEST).map(([name, most]) => [exerciseNameKey(name), most]));
export const fastestOf = (kind: string): number | null => BY_NAME.get(exerciseNameKey(kind)) ?? null;
export const isMeasured = (kind: string): boolean => fastestOf(kind) !== null;
