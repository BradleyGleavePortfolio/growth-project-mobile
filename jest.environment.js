// The world a test file runs in (package.json, "jest"): React Native's own, and its real timers end with the file.
// React Query, for one, holds an unused answer on a timer of five minutes, and a timer that still runs holds everything
// its file has loaded, up to 450 MB. A worker so carried five minutes of finished files, filled its 4 GB and died, with
// every test passed (12-24, "Ineffective mark-compacts near heap limit").
const ReactNativeEnvironment = require('@react-native/jest-preset/jest/react-native-env.js');

module.exports = class extends ReactNativeEnvironment {
  running = new Set();

  constructor(config, context) {
    super(config, context);
    const { global: world, running } = this;
    for (const [start, stop] of [['setTimeout', 'clearTimeout'], ['setInterval', 'clearInterval']]) {
      const realStart = world[start];
      const realStop = world[stop];
      world[start] = Object.defineProperties((callback, ...rest) => {
        const done = (...args) => {
          if (start === 'setTimeout') running.delete(timer);
          return callback(...args);
        };
        const timer = realStart(typeof callback === 'function' ? done : callback, ...rest);
        running.add(timer);
        return timer;
      }, Object.getOwnPropertyDescriptors(realStart));
      world[stop] = Object.defineProperties((timer) => {
        running.delete(timer);
        return realStop(timer);
      }, Object.getOwnPropertyDescriptors(realStop));
    }
  }

  async teardown() {
    await super.teardown();
    this.running.forEach((timer) => clearTimeout(timer));
    this.running.clear();
  }
};
