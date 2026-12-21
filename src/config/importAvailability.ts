/**
 * Whether importing from another coaching app is ready to offer (#ALM-D84 op 3).
 *
 * false: with the import switch on, Import my records shows a next-update note
 * and coach setup skips K7. true brings the old flow back (picker, login trip,
 * pairing panel and K7). A constant, not a switch: no env value reads it.
 */
export const IMPORT_FROM_OTHER_APPS_READY: boolean = false;
