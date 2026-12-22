/**
 * SWITCH-ON-M (#203-E181, #ALM-E116): voice notes are on, on iPhone and Android, free for every member. This file pins
 * what that asks of the phone, and only that: the microphone while a voice note is recorded, nothing in the background.
 *
 * - expo-audio's options, exactly: the voice-note line, recordAudioAndroid true, background playback and background
 *   recording false. expo-audio 56 turns background playback ON when its key is left out (plugin/build/withAudio.js).
 * - expo-image-picker asks for the microphone in the same words. Its `false` would block RECORD_AUDIO for the whole
 *   app (withImagePicker.js), which is why it was `false` while voice notes were off.
 * - After the real expo-audio and expo-image-picker plugins, in app.json's order, Android gains RECORD_AUDIO and
 *   MODIFY_AUDIO_SETTINGS and nothing else: no FOREGROUND_SERVICE, FOREGROUND_SERVICE_MICROPHONE,
 *   FOREGROUND_SERVICE_MEDIA_PLAYBACK or POST_NOTIFICATIONS, no audio service in the manifest, and RECORD_AUDIO is
 *   not blocked. iOS gets no UIBackgroundModes "audio" and one microphone line, the voice-note line.
 *
 * Each is proven on the resolved config (app.config.js), with TGP_ANDROID_HEALTH_CONNECT unset and "1".
 */
const app = require('../../../app.json').expo;
const configure = require('../../../app.config');

const VOICE = 'TGP Fitness uses your microphone only while you record a voice note for your coaching community.';
const RECORD_AUDIO = 'android.permission.RECORD_AUDIO';
const MODIFY_AUDIO_SETTINGS = 'android.permission.MODIFY_AUDIO_SETTINGS';
const BACKGROUND = [
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_MICROPHONE',
  'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
  'android.permission.POST_NOTIFICATIONS',
];
const originalSwitch = process.env.TGP_ANDROID_HEALTH_CONNECT;
const setSwitch = (value) => {
  if (value === undefined) delete process.env.TGP_ANDROID_HEALTH_CONNECT;
  else process.env.TGP_ANDROID_HEALTH_CONNECT = value;
};
const named = (config, name) => config.plugins.filter((p) => (Array.isArray(p) ? p[0] : p) === name);
const optionsOf = (config, name) => named(config, name)[0][1];
// Loaded by path, as mealPhotoPermissions.test.js does: src/ must not import expo/config-plugins by name.
const fromPackage = (name, file) => require(`${name}/${file}`);
const realPlugin = (name) => {
  const mod = fromPackage(name, 'app.plugin.js');
  return mod.default || mod;
};

/** The resolved config after the two plugins that touch the microphone, in app.json's order. */
const withVoicePlugins = (value) => {
  setSwitch(value);
  let config = JSON.parse(JSON.stringify(configure()));
  const before = [...(config.android.permissions ?? [])];
  config = realPlugin('expo-audio')(config, optionsOf(config, 'expo-audio'));
  config = realPlugin('expo-image-picker')(config, optionsOf(config, 'expo-image-picker'));
  return { config, before };
};
/** Runs the iOS Info.plist mods the plugins registered, as prebuild does. */
const infoPlistOf = async (config) => {
  const mod = config.mods?.ios?.infoPlist;
  if (!mod) return {};
  const { modResults } = await mod({ ...config, modResults: {}, modRequest: {} });
  return modResults;
};
/** Runs the Android manifest mods (the plugins', then Expo's two permission plugins, as prebuild orders them). */
const manifestOf = async (config) => {
  const { withInternalBlockedPermissions, withPermissions } = fromPackage('expo', 'config-plugins').AndroidConfig.Permissions;
  const built = withPermissions(withInternalBlockedPermissions(config));
  const { modResults } = await built.mods.android.manifest({
    ...built,
    modResults: { manifest: { $: {}, 'uses-permission': [], application: [{ $: { 'android:name': '.MainApplication' } }] } },
    modRequest: {},
  });
  return modResults.manifest;
};

afterEach(() => setSwitch(originalSwitch));

describe('SWITCH-ON-M: the voice-note permissions in app.json', () => {
  test('one expo-audio entry with exactly the voice-note options', () => {
    expect(named(app, 'expo-audio')).toHaveLength(1);
    expect(optionsOf(app, 'expo-audio')).toEqual({
      microphonePermission: VOICE,
      recordAudioAndroid: true,
      enableBackgroundPlayback: false,
      enableBackgroundRecording: false,
    });
  });

  test('expo-image-picker asks for the microphone in the same words, never `false`', () => {
    expect(named(app, 'expo-image-picker')).toHaveLength(1);
    expect(optionsOf(app, 'expo-image-picker').microphonePermission).toBe(VOICE);
  });

  test('app.json neither blocks RECORD_AUDIO nor asks for any background permission or background mode', () => {
    expect(app.android.blockedPermissions ?? []).not.toContain(RECORD_AUDIO);
    BACKGROUND.forEach((name) => expect(app.android.permissions ?? []).not.toContain(name));
    expect(app.ios.infoPlist.UIBackgroundModes ?? []).not.toContain('audio');
    // The microphone line is written by the plugins only, so there is one text for it.
    expect(app.ios.infoPlist).not.toHaveProperty('NSMicrophoneUsageDescription');
  });
});

describe.each([undefined, '1'])('SWITCH-ON-M: after the real plugins (TGP_ANDROID_HEALTH_CONNECT=%s)', (value) => {
  test('Android gains RECORD_AUDIO and MODIFY_AUDIO_SETTINGS only, and RECORD_AUDIO is not blocked', () => {
    const { config, before } = withVoicePlugins(value);
    const added = (config.android.permissions ?? []).filter((name) => !before.includes(name));
    expect([...added].sort()).toEqual([MODIFY_AUDIO_SETTINGS, RECORD_AUDIO]);
    BACKGROUND.forEach((name) => expect(config.android.permissions).not.toContain(name));
    expect(config.android.blockedPermissions ?? []).not.toContain(RECORD_AUDIO);
  });

  test('the generated manifest: RECORD_AUDIO as a plain line, no background permission, no audio service', async () => {
    const { config } = withVoicePlugins(value);
    const manifest = await manifestOf(config);
    const lines = manifest['uses-permission'].map((line) => line.$);
    expect(lines.filter((line) => line['android:name'] === RECORD_AUDIO)).toEqual([{ 'android:name': RECORD_AUDIO }]);
    BACKGROUND.forEach((name) => expect(lines.filter((line) => line['android:name'] === name)).toEqual([]));
    const services = manifest.application.flatMap((a) => a.service ?? []);
    expect(services.filter((s) => s.$?.['android:foregroundServiceType'])).toEqual([]);
  });

  test('iOS: no UIBackgroundModes "audio", and one microphone line, the voice-note line', async () => {
    const { config } = withVoicePlugins(value);
    expect(config.ios.infoPlist.UIBackgroundModes ?? []).not.toContain('audio');
    const plist = await infoPlistOf(config);
    expect(plist.UIBackgroundModes ?? []).not.toContain('audio');
    expect(plist.NSMicrophoneUsageDescription).toBe(VOICE);
  });
});
