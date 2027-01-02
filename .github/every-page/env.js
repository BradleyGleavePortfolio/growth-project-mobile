// The switches of the store file (the one profile of eas.json that is built for the store), and made-up addresses on top: one line NAME=value.
'use strict';
const { loadEas, resolveProfile } = require('../../scripts/eas-profile');
const { ROOT, storeProfile } = require('../../scripts/ios-walk/setup');
const made = (n) => 'madeup'.repeat(20).slice(0, n); // no real key is ever here
const env = {
  ...resolveProfile(loadEas(ROOT), storeProfile()).env,
  NODE_ENV: 'production', // as the store file: no made-up pages of src/screenshots in it
  EXPO_PUBLIC_API_URL: 'https://localhost:8443/api',
  EXPO_PUBLIC_SUPABASE_URL: 'https://localhost:8443/supa',
  EXPO_PUBLIC_SUPABASE_ANON_KEY: made(32),
  EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY: `pk_test_${made(24)}`,
  EXPO_PUBLIC_SENTRY_DSN: `https://${'0'.repeat(32)}@localhost:8443/1`, // what the app would report goes to the stand-in
  EXPO_PUBLIC_POSTHOG_KEY: '',
  EXPO_PUBLIC_POSTHOG_API_KEY: '',
  EXPO_PUBLIC_CRISP_WEBSITE_ID: '',
};
console.log(Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n'));
