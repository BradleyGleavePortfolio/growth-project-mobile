// Throwaway: expo-image-manipulator's steps in the class of work somebody waits for, not in the one the system may hold back.
const fs = require('node:fs'); const f = 'node_modules/expo-image-manipulator/ios/ImageManipulatorContext.swift';
const a = fs.readFileSync(f, 'utf8'); if (a.split('Task(priority: .background)').length !== 4) throw new Error('another source');
fs.writeFileSync(f, a.replaceAll('Task(priority: .background)', 'Task(priority: .userInitiated)')); console.log('userInitiated now');
