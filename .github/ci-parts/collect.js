#!/usr/bin/env node
/**
 * FAST-TESTS-M: the collecting jobs' proof that the parts together ran the whole suite. CI only.
 *
 *   node .github/ci-parts/collect.js <folder>
 *
 * The folder holds test-files.txt (jest --listTests of this commit) and one tests-<part>.json (jest --json) of each
 * part. Exits 1 unless every listed file ran in exactly one part, no other file ran, and every part was green.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const dir = process.argv[2];
const listed = fs.readFileSync(path.join(dir, 'test-files.txt'), 'utf8').split('\n').filter(Boolean);
const files = fs.readdirSync(dir).filter((f) => /^tests-.*\.json$/.test(f)).sort();
const ran = new Map();
const total = { suites: 0, tests: 0, passed: 0, skipped: 0, failed: 0 };
const problems = [];

for (const f of files) {
  const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  console.log(`${f}: ${r.numTotalTestSuites} suites, ${r.numTotalTests} tests`);
  total.suites += r.numTotalTestSuites;
  total.tests += r.numTotalTests;
  total.passed += r.numPassedTests;
  total.skipped += r.numPendingTests + r.numTodoTests;
  total.failed += r.numFailedTests;
  if (!r.success) problems.push(`${f} is not green`);
  for (const s of r.testResults) {
    ran.set(s.name, (ran.get(s.name) || 0) + 1);
    if (s.status === 'failed') problems.push(`failed: ${path.relative(process.cwd(), s.name)}`);
  }
}

if (!listed.length) problems.push('jest listed no test file');
for (const f of listed) if (!ran.has(f)) problems.push(`ran in no part: ${f}`);
for (const [f, n] of ran) {
  if (n > 1) problems.push(`ran ${n} times: ${f}`);
  if (!listed.includes(f)) problems.push(`not in the list: ${f}`);
}

console.log(`Together, ${files.length} parts: ${total.suites} suites, ${total.tests} tests (${total.passed} passed, ${total.skipped} skipped, ${total.failed} failed); jest lists ${listed.length} files.`);
for (const p of problems) console.log(`::error::${p}`);
process.exit(problems.length ? 1 : 0);
