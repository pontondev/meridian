// Run the tests in Node:  node tests/run.mjs
import { cases } from './cases.js';

let failed = 0;
for (const c of cases) {
  try {
    await c.fn();
    console.log(`  ok   ${c.name}`);
  } catch (err) {
    failed++;
    console.log(`  FAIL ${c.name}\n       ${err.message}`);
  }
}
console.log(`\n${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);
