/**
 * LIVE-RUN: expo-task-manager writes the iPhone mode "fetch" into every app that has it, also where no plugin names it
 * (Expo adds it by itself, after the plugins of app.json). The app does not use that mode, so it does not ask for it.
 *
 * What is registered first runs last: in app.json this stands before anything that writes the mode.
 */
const { withInfoPlist } = require('expo/config-plugins');

module.exports = function withoutBackgroundFetch(config) {
  return withInfoPlist(config, (cfg) => {
    const modes = cfg.modResults.UIBackgroundModes;
    if (Array.isArray(modes)) cfg.modResults.UIBackgroundModes = modes.filter((mode) => mode !== 'fetch');
    return cfg;
  });
};
