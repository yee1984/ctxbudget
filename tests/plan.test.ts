import test from 'node:test';
import assert from 'node:assert/strict';
import { formatJson, formatTable, parsePlan, planBudget, PlanError } from '../src/plan.ts';

const SAMPLE = [
  '# context plan',
  '[system]',
  'min = 200',
  '',
  '[docs]',
  'weight = 3',
  'max = 4000',
  '',
  '[history]',
  'weight = 2',
  '',
].join('\n');

test('parses sections with defaults', () => {
  const plan = parsePlan(SAMPLE);
  assert.equal(plan.sections.length, 3);
  assert.deepEqual(plan.sections[0], { name: 'system', weight: 1, min: 200, max: null });
  assert.deepEqual(plan.sections[1], { name: 'docs', weight: 3, min: 0, max: 4000 });
});

test('rejects duplicate sections', () => {
  assert.throws(() => parsePlan('[docs]\n[docs]\n'), PlanError);
});

test('rejects settings outside a section', () => {
  assert.throws(() => parsePlan('weight = 2\n'), PlanError);
});

test('allocation sums to the window', () => {
  const result = planBudget(parsePlan(SAMPLE), 8192);
  assert.equal(result.allocated, 8192);
  assert.equal(result.unused, 0);
  const byName = new Map(result.allocations.map((item) => [item.name, item.allocated]));
  assert.equal(byName.get('system'), 1532);
  assert.equal(byName.get('docs'), 3996);
  assert.equal(byName.get('history'), 2664);
});

test('caps hand the remainder to other sections', () => {
  const plan = parsePlan('[a]\nweight = 1\nmax = 100\n[b]\nweight = 1\n');
  const result = planBudget(plan, 1000);
  const byName = new Map(result.allocations.map((item) => [item.name, item.allocated]));
  assert.equal(byName.get('a'), 100);
  assert.equal(byName.get('b'), 900);
});

test('minimums above the window are rejected', () => {
  const plan = parsePlan('[a]\nmin = 900\n[b]\nmin = 900\n');
  assert.throws(() => planBudget(plan, 1000), PlanError);
});

test('zero weights fall back to an even split', () => {
  const plan = parsePlan('[a]\nweight = 0\n[b]\nweight = 0\n');
  const result = planBudget(plan, 1000);
  assert.deepEqual(result.allocations.map((item) => item.allocated), [500, 500]);
});

test('table and json render the same allocation', () => {
  const result = planBudget(parsePlan(SAMPLE), 8192);
  const table = formatTable(result);
  assert.match(table, /^section\s+allocated/);
  assert.match(table, /history\s+2664/);
  const round = JSON.parse(formatJson(result));
  assert.equal(round.allocated, 8192);
});
