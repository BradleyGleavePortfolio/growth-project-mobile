/**
 * What the walk on a drawn iPhone is built with, and the fence around it (.github/workflows/ios-simulator-walk.yml).
 *   node scripts/ios-walk/setup.js env      the switches, one NAME=value a line, for GITHUB_ENV
 *   node scripts/ios-walk/setup.js hosts    the lines for /etc/hosts
 *   node scripts/ios-walk/setup.js key      a hash of every file the app is built from
 */
'use strict';
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const dns = require('node:dns');
const fs = require('node:fs');
const path = require('node:path');
const { loadEas, resolveProfile } = require('../eas-profile');

const ROOT = path.resolve(__dirname, '..', '..');

/** The store build's profile, by its shape (allOnSwitches.test.ts): built from production, for production. */
function storeProfile() {
  const { build } = loadEas(ROOT);
  const found = Object.keys(build).filter((n) => build[n].extends === 'production' && build[n].environment === 'production');
  if (found.length !== 1) throw new Error(`eas.json must have exactly one store profile; found ${found.length}`);
  return found[0];
}

/** The store build's switches, and the walk's own on top. */
function walkEnv() {
  return {
    ...resolveProfile(loadEas(ROOT), storeProfile()).env,
    // Not production: metro.config.js would put an empty file in the place of the stand-in. The build stays a Release build.
    NODE_ENV: 'development',
    EXPO_PUBLIC_SCREENSHOT_MODE: '1',
    EXPO_PUBLIC_SCREENSHOT_CLOCK: '2026-05-02T17:00:00', // the day of the made-up data, as in the web pictures
    // Names that can never exist (RFC 2606). Without them env.ts stops the app, or a developer build falls back to the live server.
    EXPO_PUBLIC_API_URL: 'https://stand-in.invalid/api',
    EXPO_PUBLIC_SUPABASE_URL: 'https://stand-in.invalid',
    EXPO_PUBLIC_SUPABASE_ANON_KEY: 'stand-in-not-a-key',
    EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY: '',
    EXPO_PUBLIC_SENTRY_DSN: '',
    EXPO_PUBLIC_POSTHOG_KEY: '',
    EXPO_PUBLIC_POSTHOG_API_KEY: '',
    EXPO_PUBLIC_CRISP_WEBSITE_ID: '',
  };
}

/** Every live host the app could reach: those env.ts names, the api, and the payment, count and update hosts. */
function hosts() {
  const env = fs.readFileSync(path.join(ROOT, 'src/config/env.ts'), 'utf8');
  return [...new Set([
    ...[...env.matchAll(/https:\/\/([a-z0-9.-]+\.[a-z]+)/g)].map((m) => m[1]),
    'api.trygrowthproject.com', 'api.stripe.com', 'm.stripe.com', 'us.i.posthog.com', 'u.expo.dev',
  ])];
}

/** The hosts that do not end on this machine. Any answer but this machine's own address, or none, leaves the fence open. */
async function openHosts(lookup = (host) => dns.promises.lookup(host, { all: true })) {
  const open = [];
  for (const host of hosts()) {
    const found = await lookup(host).catch(() => []);
    if (!found.length || found.some(({ address }) => !['127.0.0.1', '::1'].includes(address))) open.push(host);
  }
  return open;
}

/** The files of this commit the app is built from. Not in it: tests, notes, and the walk itself, which run beside the app. */
function sourceKey() {
  const files = execFileSync('git', ['ls-files', '-s'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n')
    .filter((line) => !/\t(\.github\/|docs\/|scripts\/ios-walk\/|[^\t]*__tests__\/|[^\t]*\.md$)/.test(line));
  return crypto.createHash('sha256').update(files.join('\n')).update(JSON.stringify(walkEnv())).digest('hex').slice(0, 32);
}

module.exports = { ROOT, hosts, openHosts, storeProfile, walkEnv };

if (require.main === module) {
  const say = {
    env: () => Object.entries(walkEnv()).map(([k, v]) => `${k}=${v}`).join('\n'),
    hosts: () => hosts().flatMap((host) => [`127.0.0.1 ${host}`, `::1 ${host}`]).join('\n'),
    key: sourceKey,
  }[process.argv[2]];
  if (!say) throw new Error('say env, hosts or key');
  console.log(say());
}
