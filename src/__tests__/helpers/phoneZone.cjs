// Test-only timezone environment, same shape as lsWorkoutPacific187.cjs: the phone stands in the zone the file names with
// @jest-environment-options {"tz": "..."}, set before the test's own Date is made.
const { TestEnvironment } = require('jest-environment-node');

class PhoneZoneEnvironment extends TestEnvironment {
  constructor(config, context) {
    const previousTimezone = process.env.TZ;
    process.env.TZ = config.projectConfig.testEnvironmentOptions.tz;
    super(config, context);
    this.previousTimezone = previousTimezone;
  }

  async teardown() {
    await super.teardown();
    if (this.previousTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = this.previousTimezone;
  }
}

module.exports = PhoneZoneEnvironment;
