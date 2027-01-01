/**
 * ROMAN-NOTICE-M: what a screen reader hears on a drawn page about what Roman is: the words of each stop that says it.
 * One entry is once; two are twice. Test code only.
 */
import { reached, type Drawn } from './voiceOver';

export const heardOfRoman = (page: { container: unknown }): string[] =>
  reached(page.container as Drawn).map((stop) => stop.says).filter((says) => /not (?:a )?human|artificially/i.test(says));
