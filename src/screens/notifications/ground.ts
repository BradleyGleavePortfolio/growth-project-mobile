import { lightTokens } from '../../theme/tokens';

/**
 * BELL-C-M: the green of the notifications list and its settings: the masthead, the status bar and the page behind
 * them. This line is the only place that names it (surface.masthead or surface.forestBand; the same in both schemes).
 */
export const GROUND = lightTokens.surface.masthead;

/** From this text size on, what stands beside the words (a time, a switch) goes under them. */
export const STACK_FROM = 1.6;
/** Text-size stops for the short bold words, so a long one ("notifications") never breaks or leaves the page at 320 pt. */
export const LABEL_MAX = 2.4;
export const HEADLINE_MAX = 2;
