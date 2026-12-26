/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
 */
import './weighInNow.test';

beforeAll(() => {
  const api = require('../../../../services/api').default;
  api.defaults.adapter = (c: unknown) => new Promise((_, no) => { setTimeout(() => no(Object.assign(new Error('no such server'), { config: c, code: 'ENOTFOUND' })), 1500); });
  
});
