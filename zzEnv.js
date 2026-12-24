// scratch: a suite's real timers end with the suite, so nothing holds its world for five more minutes
const Base = require('@react-native/jest-preset/jest/react-native-env.js');
module.exports = class extends Base {
  constructor(config, context) {
    super(config, context);
    const g = this.global; const open = (this.zzOpen = new Set());
    for (const [set, clear] of [['setTimeout', 'clearTimeout'], ['setInterval', 'clearInterval']]) {
      const real = g[set]; const stop = g[clear];
      g[set] = (fn, ms, ...a) => {
        const id = real(set === 'setTimeout' ? (...x) => { open.delete(id); return fn(...x); } : fn, ms, ...a);
        open.add(id); return id;
      };
      g[clear] = (id) => { open.delete(id); return stop(id); };
    }
    const M = this.fakeTimersModern.constructor; this.fakeTimersModern = new M({ config: config.projectConfig, global: g });
  }
  async teardown() { for (const t of this.zzOpen) clearTimeout(t); this.zzOpen.clear(); await super.teardown(); }
};
