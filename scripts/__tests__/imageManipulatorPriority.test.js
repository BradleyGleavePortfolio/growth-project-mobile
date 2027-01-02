/**
 * IPHONE-PHOTO: on an iPhone no step that makes a picture ready may wait in the class of work iOS holds back.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { patchSource, patchPackage } = require('../patch-expo-image-manipulator-priority');

const dir = path.dirname(require.resolve('expo-image-manipulator/package.json'));
const installed = fs.readFileSync(path.join(dir, 'ios', 'ImageManipulatorContext.swift'), 'utf8');
const asPublished = installed.replaceAll('.userInitiated', '.background');

it('after an install (package.json postinstall) the three steps run as work somebody waits for', () => {
  expect(installed.match(/priority: \.\w+/g)).toEqual(Array(3).fill('priority: .userInitiated'));
});

it('the patch changes the three and nothing else, and a second run changes nothing', () => {
  expect(patchSource(asPublished)).toBe(asPublished.replaceAll('priority: .background', 'priority: .userInitiated'));
  expect(patchSource(patchSource(asPublished))).toBe(patchSource(asPublished));
});

it('stops the install when the package is another one', () => {
  expect(() => patchSource(asPublished.replace('Task(priority: .background)', 'Task'))).toThrow('source changed');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'expo-image-manipulator-'));
  fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ version: '56.0.27' }));
  expect(() => patchPackage(tmp)).toThrow('Revalidate the expo-image-manipulator priority patch for version 56.0.27');
});

it('the pod is built from source, so the patch is in the app', () => {
  expect(require('../../package.json').expo.autolinking.ios.buildFromSource).toContain('expo-image-manipulator');
});
