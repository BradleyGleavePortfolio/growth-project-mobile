// Test-only: the clock of the zone named in @jest-environment-options, set before the Jest VM starts.
const { TestEnvironment } = require('jest-environment-node');
class ZoneEnvironment extends TestEnvironment {
  constructor(config, context) {
    const before = process.env.TZ;
    process.env.TZ = config.projectConfig.testEnvironmentOptions.zone;
    super(config, context);
    this.before = before;
  }
  async teardown() {
    await super.teardown();
    if (this.before === undefined) delete process.env.TZ; else process.env.TZ = this.before;
  }
}
module.exports = ZoneEnvironment;
