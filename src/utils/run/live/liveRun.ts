/** LIVE-RUN: the one run of this phone. Loaded with the app (index.ts), so that points find it when no page is open. */
import { createLiveRun } from './engine';
import { phone } from './phone';

export const liveRun = createLiveRun(phone);
