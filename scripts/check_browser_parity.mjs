import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { simulateAllStrategies } from '../frontend/src/simulation/engine.ts';

const fixture = JSON.parse(await readFile(new URL('../frontend/src/data/python-parity-fixture.json', import.meta.url), 'utf8'));
const actualResults = simulateAllStrategies(fixture.config, fixture.scenario);
const tolerance = fixture.tolerance;
const close = (actual, expected, message) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: actual=${actual}, expected=${expected}`);
};
let checks = 0;
for (const [strategy, expected] of Object.entries(fixture.expected)) {
  const actual = actualResults[strategy];
  for (const [metric, expectedValue] of Object.entries(expected.metrics)) {
    close(actual.metrics[metric], expectedValue, `${strategy}.${metric}`);
    checks += 1;
  }
  assert.equal(actual.trace.length, expected.trace.length, `${strategy} trace length`);
  for (let row = 0; row < expected.trace.length; row += 1) {
    for (const [field, expectedValue] of Object.entries(expected.trace[row])) {
      const actualValue = actual.trace[row][field];
      if (expectedValue === null) assert.equal(actualValue, null, `${strategy}.trace[${row}].${field}`);
      else close(actualValue, expectedValue, `${strategy}.trace[${row}].${field}`);
      checks += 1;
    }
  }
}
console.log(`Browser/Python parity passed: ${checks} numeric/null checks across all strategies and trace rows.`);
