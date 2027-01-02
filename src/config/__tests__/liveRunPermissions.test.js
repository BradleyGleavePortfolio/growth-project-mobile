/**
 * LIVE-RUN: what the built app asks of a phone for measuring a run. "While using the app" alone, one sentence, no motion, no
 * "always", no "fetch" mode. Proven on the resolved config (app.config.js) after the real plugins, in the order of a build:
 * those of app.json first, then expo-task-manager, which Expo adds by itself.
 */
const app = require('../../../app.json').expo;
const configure = require('../../../app.config');

const SENTENCE = 'TGP Fitness uses your location only while you record a run, a walk or a ride, to measure how far you go. The way you take is not kept.';
// Loaded by path, as voicePermissions.pin.test.js does: src/ must not import expo/config-plugins by name.
const fromPackage = (name, file) => require(`${name}/${file}`);
const realPlugin = (name) => {
  const mod = name.startsWith('.') ? require(`../../../${name}`) : fromPackage(name, 'app.plugin.js');
  return mod.default || mod;
};
const OURS = ['./plugins/withoutBackgroundFetch', 'expo-location'];
const built = () => {
  const config = JSON.parse(JSON.stringify(configure()));
  const plugins = config.plugins.map((p) => (Array.isArray(p) ? p : [p])).filter(([name]) => OURS.includes(name));
  expect(plugins.map(([name]) => name)).toEqual(OURS);
  return [...plugins, ['expo-task-manager']].reduce((done, [name, options]) => realPlugin(name)(done, options), config);
};

test('iPhone: the one sentence, the mode "location" and no other', async () => {
  const config = built();
  const { modResults } = await config.mods.ios.infoPlist({ ...config, modResults: { ...config.ios.infoPlist }, modRequest: {} });
  expect(modResults.UIBackgroundModes).toEqual(['location']);
  const asks = Object.keys(modResults).filter((key) => /^NS(Location|Motion)/.test(key));
  expect(asks).toEqual(['NSLocationWhenInUseUsageDescription']);
  expect(modResults.NSLocationWhenInUseUsageDescription).toBe(SENTENCE);
});

test('Samsung: the place while the app is used and the standing notice, never in the background, no motion', () => {
  const before = app.android.permissions;
  const { permissions, blockedPermissions } = built().android;
  expect(permissions.filter((name) => !before.includes(name)).sort()).toEqual([
    'android.permission.ACCESS_COARSE_LOCATION', 'android.permission.ACCESS_FINE_LOCATION',
    'android.permission.FOREGROUND_SERVICE', 'android.permission.FOREGROUND_SERVICE_LOCATION',
  ]);
  expect(permissions.join()).not.toMatch(/BACKGROUND_LOCATION|ACTIVITY_RECOGNITION/);
  expect(blockedPermissions).toContain('android.permission.ACTIVITY_RECOGNITION');
});
