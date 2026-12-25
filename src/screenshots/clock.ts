/**
 * The walk on a drawn iPhone (scripts/ios-walk) runs on the machine's own day, and the made-up data belongs to one: meals of
 * that afternoon, a workout three days old. This moves the app's clock there, as the web pictures do from outside
 * (capture-screenshots-web.js); from then on it runs. Imported before the data, which reads the clock when it loads.
 */
import { isScreenshotMode } from './mode';

const start = Date.parse(process.env.EXPO_PUBLIC_SCREENSHOT_CLOCK ?? '');
if (isScreenshotMode() && !Number.isNaN(start)) {
  const Real = Date;
  const ahead = start - Real.now();
  const now = () => Real.now() + ahead;
  globalThis.Date = new Proxy(Real, {
    construct: (target, args) => (args.length ? Reflect.construct(target, args) : new Real(now())),
    get: (target, key) => (key === 'now' ? now : Reflect.get(target, key)),
  });
}
