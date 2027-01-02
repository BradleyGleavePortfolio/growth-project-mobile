/** LIVE-RUN: what the engine wants of a phone. Whatever it is, it throws nothing: an error could carry a place into a report. */
import type { Point } from './count';
import type { Refusal } from './types';

/** 'yes': the exact place may be read. 'ask': the phone would put its question now. */
export type Leave = 'yes' | 'ask' | Refusal;
export interface Phone {
  /** Once, when the app is loaded: also the app the system wakes without a page calls it. */
  listen(onPoints: (points: Point[]) => Promise<void>): void;
  /** What is allowed now. Asks nobody. */
  look(): Promise<Leave>;
  /** The phone's question, or its page of settings when it does not ask any more. */
  ask(): Promise<Leave>;
  openSettings(): Promise<void>;
  /** Points begin to come, with the screen off too. `noun`: run, walk, ride. False: the phone did not start. */
  begin(noun: string): Promise<boolean>;
  end(): Promise<void>;
  isOn(): Promise<boolean>;
  /** One notice: it paused itself while nobody looked. */
  tellPaused(noun: string): Promise<void>;
}
