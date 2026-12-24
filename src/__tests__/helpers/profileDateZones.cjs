// Test-only: one test file can move the phone from zone to zone (global.setZone). A Jest VM sees only a copy of process.env.
const { TestEnvironment } = require('jest-environment-node');

module.exports = class extends TestEnvironment {
  async setup() {
    await super.setup();
    this.zoneBefore = process.env.TZ;
    this.global.setZone = (zone) => { process.env.TZ = zone; };
  }

  async teardown() {
    if (this.zoneBefore === undefined) delete process.env.TZ;
    else process.env.TZ = this.zoneBefore;
    await super.teardown();
  }
};
