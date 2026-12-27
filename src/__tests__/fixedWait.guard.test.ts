/**
 * A test that waits a fixed few milliseconds and then looks is red on a slow machine though the page is right: the query library
 * tells a page of an answer by a timer of its own, and a page may ask again because of what it was told. `drawn` and `allAnswered`
 * of src/testSupport/answers.ts wait for that and count no time; `findBy` and `waitFor` wait for what the case looks at.
 *
 * The case names every test file with the real query library, the real clock and a wait of at most 50 ms. LEFT are the files that had
 * one when this was written: they were green when each answer was told 10 ms late, and may be mended when they are next open.
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '../..');
const LEFT = `
