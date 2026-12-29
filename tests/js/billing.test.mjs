import assert from 'node:assert/strict';
import test from 'node:test';
import {
  initial,
  day,
  price,
  pay,
  quote,
  over,
  periodEnd,
  reconcile,
  state,
  reminder,
  tiers,
} from '../../resources/js/pages/dashboard/billing/plans.ts';
const start = Date.UTC(2028, 0, 31) / day;
const starter = { plan: 'Starter', cycle: 'Monthly' };
const pro = { plan: 'Pro', cycle: 'Monthly' };
const paid = pay(initial(), starter, start, 'preview10', 'Demo');
test('calendar renewals retain the anchor across short months and leap years', () => {
  assert.equal(paid.end, Date.UTC(2028, 1, 29) / day);
  const renewed = pay(paid, starter, paid.end, '', 'Demo');
  assert.equal(renewed.end, Date.UTC(2028, 2, 31) / day);
  assert.equal(periodEnd(paid.end, 'Annual'), Date.UTC(2029, 1, 28) / day);
  assert.equal(price({ ...pro, cycle: 'Annual' }), 588000);
});
test('upgrade quotes charge the remaining difference once, in whole rupiah', () => {
  assert.equal(paid.invoices[0].total, 17100);
  assert.throws(() => quote(paid, pro, start, 'PREVIEW10'), /already used/);
  assert.throws(() => quote(paid, pro, start, 'BAD'), /Unknown/);
  const next = pay(paid, pro, start + 12, '', 'Demo');
  assert.equal(next.invoices[0].total, Math.round((30000 * 17) / 29));
  assert.equal(next.end, paid.end);
  assert.throws(() => quote(next, starter, start + 13), /renewal/);
  assert.equal(paid.invoices.length, 1);
});
test('renewal, grace periods and cancellation keep prior invoices intact', () => {
  const end = paid.end;
  for (const n of [7, 3, 1])
    assert.match(reminder(paid, end - n), new RegExp('within ' + n));
  assert.deepEqual(
    [0, 3, 7, 30].map((n) => state(paid, end + n)),
    ['Payment due', 'Suspended', 'Restricted', 'Review required'],
  );
  const canceled = { ...paid, scheduled: { plan: 'Free', cycle: 'Monthly' } };
  assert.equal(reconcile(canceled, end - 1).plan, 'Starter');
  const next = reconcile(canceled, end);
  assert.equal(next.plan, 'Free');
  assert.deepEqual(next.invoices, paid.invoices);
});
test('downgrades check actual workspace counts, including zero allowances', () => {
  assert.deepEqual(over('Starter', tiers.Starter.limits), []);
  assert.deepEqual(
    over('Free', { ...tiers.Free.limits, MySQL: 1, Storage: 250.1 }),
    ['Storage', 'MySQL'],
  );
});
