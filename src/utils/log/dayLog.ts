/** MEAL-AGAIN-M: whether an answer of the server for a day holds a food it has saved since (utils/log/answeredFood). */
import { logApi } from '../../services/api';

/** One step per food the server took or gave back: a count and not a clock (a save and a read can fall in one millisecond). */
let step = 0;
export const stepNow = () => step;
export const nextStep = () => (step += 1);
const askedAt = new WeakMap<object, number>();
/** The step a page's log was asked at; one that is not known (the day store's, one kept from the last start) is older than any food held. */
export const stepOf = (log: unknown) => askedAt.get(log as object) ?? -1;

/** The day as a page reads it by itself. An answer that a save or a Remove overtook is asked again, so an old one never lands last. */
export async function readDayLog(date: string): Promise<unknown> {
  const asked = step;
  const { data } = await logApi.getDaily(date);
  if (asked !== step) return readDayLog(date);
  if (data && typeof data === 'object') askedAt.set(data, asked);
  return data;
}
