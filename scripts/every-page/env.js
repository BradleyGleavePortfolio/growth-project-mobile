// Throwaway, never merged. The switches of the store file (eas.json, read only), and the addresses of the stand-in server on this machine.
//   node env.js env|native-key
'use strict';
const { execFileSync } = require('node:child_process'); const crypto = require('node:crypto'); const path = require('node:path');
const { loadEas, resolveProfile } = require('../eas-profile'); const { ROOT, storeProfile } = require('../ios-walk/setup');
const env = { ...resolveProfile(loadEas(ROOT), storeProfile()).env, NODE_ENV: 'production',
  EXPO_PUBLIC_API_URL: 'https://localhost:8443/api', EXPO_PUBLIC_SUPABASE_URL: 'https://localhost:8443/supa', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'stand-in-not-a-key',
  EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY: '', EXPO_PUBLIC_SENTRY_DSN: `https://${'0'.repeat(32)}@localhost:8443/1`, EXPO_PUBLIC_POSTHOG_KEY: '', EXPO_PUBLIC_POSTHOG_API_KEY: '', EXPO_PUBLIC_CRISP_WEBSITE_ID: '' };
if (process.argv[2] === 'env') console.log(Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n'));
else { // what the native half is built from: everything but the pages, the tests and this walk
  const files = execFileSync('git', ['ls-files', '-s'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').filter((l) => /\t(package(-lock)?\.json|app\.json|app\.config\.js|eas\.json|plugins\/|google-services\.json|assets\/(icon|splash|adaptive|notification)|scripts\/patch-|config\/|src\/.*\.(swift|kt|podspec))/.test(l));
  console.log(crypto.createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 24));
}
