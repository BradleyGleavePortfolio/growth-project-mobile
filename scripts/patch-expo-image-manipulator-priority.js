// expo-image-manipulator 56.0.26 runs each of its steps on an iPhone in Task(priority: .background). iOS holds work of
// that class back while the phone is busy, for minutes, and pauses it in Low Power Mode, so a picture for the profile or the
// chat never came out. Somebody waits for each of these steps: they run at .userInitiated, as in expo/expo#54734 (not merged
// yet). package.json builds this pod from source, so the next native build has it.
const fs = require('node:fs');
const path = require('node:path');

const HELD_BACK = 'Task(priority: .background)';
const WAITED_FOR = 'Task(priority: .userInitiated)';

// Returns the source with its three steps at the waited-for priority; unchanged if already patched.
function patchSource(source) {
  const count = (text) => source.split(text).length - 1;
  if (count(HELD_BACK) + count(WAITED_FOR) !== 3) throw new Error('expo-image-manipulator: source changed; priority patch not applied');
  return source.replaceAll(HELD_BACK, WAITED_FOR);
}

function patchPackage(dir = path.dirname(require.resolve('expo-image-manipulator/package.json'))) {
  const { version } = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  if (version !== '56.0.26') throw new Error(`Revalidate the expo-image-manipulator priority patch for version ${version}`);
  const file = path.join(dir, 'ios', 'ImageManipulatorContext.swift');
  const source = fs.readFileSync(file, 'utf8');
  const patched = patchSource(source);
  if (patched === source) {
    console.log('expo-image-manipulator priority patch already applied');
  } else {
    fs.writeFileSync(file, patched);
    console.log('Applied expo-image-manipulator priority patch');
  }
}

module.exports = { patchSource, patchPackage };
