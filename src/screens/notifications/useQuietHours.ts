/**
 * QUIET-PICK (the owner's #DYN-E121): what quiet hours do, apart from how they look (QuietHoursPage.tsx).
 * What is tapped stands in `turned` until it is handed to the page to save, so the answer to an earlier save never turns it
 * back. `onSave` answers false while another save is on its way: it is asked again after that one. A page that is left sends
 * its last turn at once. From and To at the same time (`same`) are not sent.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { saveNotificationPreferences, type QuietHours } from '../../services/notificationsApi';
import { timeCode } from '../coach/calendar/pickHours';

export type QuietTime = 'startTime' | 'endTime';
/** The wheels rest this long before their time is saved; with them closed it is saved at once. */
const REST_MS = 600;
/** A ready hour is seen as picked this long before the hours go away. */
const SEEN_MS = 350;

const isSame = (hours: QuietHours) => hours.enabled && hours.startTime === hours.endTime;

export function useQuietHours(value: QuietHours, saving: boolean, onSave: (next: QuietHours) => boolean) {
  const [open, setOpen] = useState<QuietTime | null>(null);
  const [picked, setPicked] = useState(false);
  const [turned, setTurned] = useState<QuietHours | null>(null);
  const hours = turned ?? value;
  const same = isSame(hours);
  const due = same ? null : turned;

  useEffect(() => {
    if (!due || saving) return undefined;
    const rest = setTimeout(() => { if (onSave(due)) setTurned(null); }, open ? REST_MS : 0);
    return () => clearTimeout(rest);
  }, [due, saving, open, onSave]);
  const last = useRef(due);
  useLayoutEffect(() => { last.current = due; });
  useEffect(() => () => {
    if (!last.current) return;
    saveNotificationPreferences({ quietHours: last.current }).catch(() => {
      // Nobody is on the page any more: opened again, it shows the times the server has.
    });
  }, []);

  const show = useCallback((end: QuietTime | null) => { setPicked(false); setOpen(end); }, []);
  const close = useCallback(() => show(null), [show]);
  /** Two times that are the same are not saved, so they do not stay behind when the page is left. */
  const leave = useCallback(() => { close(); setTurned((now) => (now && isSame(now) ? null : now)); }, [close]);
  useEffect(() => {
    if (!picked) return undefined;
    const seen = setTimeout(close, SEEN_MS);
    return () => clearTimeout(seen);
  }, [picked, close]);

  const move = (end: QuietTime, minute: number) => {
    const at = timeCode(minute);
    if (at !== hours[end]) setTurned({ ...hours, [end]: at });
  };
  return {
    on: hours.enabled,
    hours,
    same,
    /** The end whose hours are open. */
    open,
    minute: (end: QuietTime) => Number(hours[end].slice(0, 2)) * 60 + Number(hours[end].slice(3)),
    flip: (enabled: boolean) => { close(); setTurned({ ...hours, enabled }); },
    toggle: (end: QuietTime) => show(open === end ? null : end),
    /** A ready hour: one tap, and the hours go away by themselves. */
    pick: (end: QuietTime, minute: number) => { move(end, minute); setPicked(true); },
    /** A turn of the phone's own wheels: they stay open until Done. */
    turn: (end: QuietTime, time: Date) => move(end, time.getHours() * 60 + time.getMinutes()),
    close,
    leave,
  };
}
