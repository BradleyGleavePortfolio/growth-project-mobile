/** LIVE-RUN: a browser does not measure a run; there the clock runs alone. */
import type { Phone } from './phoneTypes';

export const phone: Phone = {
  listen: () => undefined, look: async () => 'missing', ask: async () => 'missing', openSettings: async () => undefined,
  begin: async () => false, end: async () => undefined, isOn: async () => false, tellPaused: async () => undefined,
};
