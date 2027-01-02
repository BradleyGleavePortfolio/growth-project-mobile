/**
 * QUIET-PICK (the owner's #DYN-E121): what the quiet hours on Notification settings do, apart from how they look.
 * Every turn of the wheels stands in `shown` until it is handed to the page to save, so the answer to an earlier save never
 * turns them back. `onSave` answers false while another save is on its way: it is asked again after that one. A page that is
 * left sends its last turn at once. From and To at the same time (`same`) are not sent.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { saveNotificationPreferences, type QuietHours } from '../../services/notificationsApi';
import { timeCode, timeWord, toWheels } from '../coach/calendar/pickHours';

export type QuietTime = 'startTime' | 'endTime';
/** The wheels rest this long before their time is saved; with the wheels closed it is saved at once. */
const REST_MS = 600;

const minutesOf = (at: string) => Number(at.slice(0, 2)) * 60 + Number(at.slice(3));

export function useQuietHours(value: QuietHours, saving: boolean, onSave: (next: QuietHours) => boolean) {
  const [open, setOpen] = useState<QuietTime | null>(null);
  const [turned, setTurned] = useState<QuietHours | null>(null);
  const shown = turned ?? value;
  const same = shown.startTime === shown.endTime;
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

  const close = () => setOpen(null);
  return {
    on: value.enabled,
    same,
    /** The time whose wheels are open. */
    open,
    /** "10:00 PM" */
    word: (field: QuietTime) => timeWord(minutesOf(shown[field])),
    wheels: (field: QuietTime) => toWheels(minutesOf(shown[field])),
    flip: (enabled: boolean) => {
      close();
      setTurned(null);
      onSave({ ...value, enabled });
    },
    toggle: (field: QuietTime) => setOpen(open === field ? null : field),
    turn: (field: QuietTime, time: Date) => {
      const at = timeCode(time.getHours() * 60 + time.getMinutes());
      if (at !== shown[field]) setTurned({ ...shown, [field]: at });
    },
    close,
  };
}
