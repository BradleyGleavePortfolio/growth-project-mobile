/**
 * modules/engine-restart: the Android app starts again by itself when React Native's engine ends after a fault.
 * What it does was seen on a real Android phone image (see its pull request); nothing here can run Kotlin. These tests
 * hold what a later change could break without a word: that the build finds it, on Android only, that it brings nothing
 * but itself, and that the code of the three libraries it stands on still works the way it needs.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const MODULE = path.join(ROOT, 'modules', 'engine-restart');
const KOTLIN = path.join(MODULE, 'android', 'src', 'main', 'java', 'com', 'growthproject', 'enginerestart');
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const lib = (...p) => read(ROOT, 'node_modules', ...p);
const filesIn = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesIn(path.join(dir, e.name)) : [path.join(dir, e.name)]));
/** What the native build itself asks Expo for. */
const linked = (platform) =>
  JSON.parse(
    execFileSync(process.execPath, [path.join(ROOT, 'node_modules', 'expo-modules-autolinking', 'bin', 'expo-modules-autolinking.js'), 'resolve', '--platform', platform, '--json'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }),
  ).modules;

describe('what the build takes in', () => {
  it('Android: Expo finds the package by itself', () => {
    const mine = linked('android').filter((m) => m.packageName === 'engine-restart');
    expect(mine.flatMap((m) => m.projects.flatMap((p) => p.packages))).toEqual(['com.growthproject.enginerestart.EngineRestartPackage']);
  });

  it('iPhone: nothing of it', () => {
    expect(JSON.stringify(linked('apple'))).not.toMatch(/engine-?restart/i);
  });

  it('it is the only module of our own, and it brings no manifest: no permission, no page, nothing another app can call', () => {
    expect(fs.readdirSync(path.join(ROOT, 'modules'))).toEqual(['engine-restart']);
    expect(filesIn(MODULE).map((f) => path.relative(MODULE, f)).sort()).toEqual([
      'android/build.gradle',
      'android/src/main/java/com/growthproject/enginerestart/EngineRestartHandler.kt',
      'android/src/main/java/com/growthproject/enginerestart/EngineRestartPackage.kt',
      'expo-module.config.json',
    ]);
  });

  it('it uses the Sentry the app already has, by the name React Native gives that project', () => {
    expect(read(MODULE, 'android', 'build.gradle')).toContain("project(':sentry_react-native')");
    expect(JSON.parse(lib('@sentry', 'react-native', 'package.json')).name.replace(/^@/, '').replace(/\//g, '_')).toBe('sentry_react-native');
  });
});

describe('the order of things in it', () => {
  const handler = () => read(KOTLIN, 'EngineRestartHandler.kt');
  const inOrder = (text, ...steps) => {
    const at = steps.map((s) => text.indexOf(s));
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  };

  it('a development build keeps its red page, and expo-updates answers first while it watches', () => {
    const body = handler().split('override fun onReactInstanceException')[1].split('\n  }')[0];
    inOrder(body, 'if (useDeveloperSupport) return', 'if (!updatesAnswers()) return end(exception)', 'main.postDelayed(');
  });

  it('a second fault within a minute is a crash; the first is reported before the app leaves', () => {
    const body = handler().split('private fun end(')[1].split('\n  }')[0];
    inOrder(body, 'if (!mayStartAgain()) return crash(fault)', 'report(fault)', 'leave()');
    expect(handler()).toContain('AGAIN_MS = 60_000L');
  });
});

describe('what the libraries must still do after an update of theirs', () => {
  it('React Native tells the app of a fault before it takes the engine down', () => {
    const host = lib('react-native', 'ReactAndroid', 'src', 'main', 'java', 'com', 'facebook', 'react', 'runtime', 'ReactHostImpl.kt');
    const body = host.split('internal fun handleHostException(e: Exception) {')[1].split('\n  }')[0];
    expect(body).toMatch(/devSupportManager\.handleException\(e\)[\s\S]*reactHostDelegate\.handleInstanceException\(e\)[\s\S]*destroy\(method, e\)/);
  });

  it('Expo hands it to every handler', () => {
    const factory = lib('expo', 'android', 'src', 'main', 'java', 'expo', 'modules', 'ExpoReactHostFactory.kt');
    const body = factory.split('override fun handleInstanceException(error: Exception) {')[1].split('\n    }')[0];
    expect(body).toMatch(/hostHandlers\.forEach \{ handler ->\s*handler\.onReactInstanceException\(hostDelegateUseDeveloperSupport, error\)/);
  });

  it('expo-updates stops watching ten seconds after the first page and waits up to five for an update', () => {
    const own = (f) => lib('expo-updates', 'android', 'src', 'main', 'java', 'expo', 'modules', 'updates', 'errorrecovery', f);
    expect(own('ErrorRecovery.kt')).toContain('handler.postDelayed({ unregisterErrorHandler() }, 10000)');
    expect(own('ErrorRecoveryHandler.kt')).toContain('REMOTE_LOAD_TIMEOUT_MS = 5000L');
    expect(read(KOTLIN, 'EngineRestartHandler.kt')).toContain('UPDATES_WATCHES_MS = 10_500L');
    expect(read(KOTLIN, 'EngineRestartHandler.kt')).toContain('UPDATES_TAKES_MS = 8_000L');
  });
});
