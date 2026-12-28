import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { check } from '../js/check.js';
import { clean } from '../js/clean.js';

// Small made-up filings, so each test shows only what matters to it.
let next = 0;
const id = () => `T${(next += 1)}`;
const accounts = (start, revenue, extra = {}) => ({
  id: id(), form: 'Accounts', filed: `${start + 1}-10-20`, unit: 'lakhs', revenue, profit: revenue / 10,
  financial_year: `${start}-${String((start + 1) % 100).padStart(2, '0')}`, ...extra,
});
const annualReturn = (start) => ({
  id: id(), form: 'Annual return', filed: `${start + 1}-11-20`, shareholders: 2,
  financial_year: `${start}-${String((start + 1) % 100).padStart(2, '0')}`,
});
const loan = (form, filed, extra = {}) => ({ id: id(), form, filed, lender: 'Bank', amount_inr: 500000, ...extra });
const types = (result) => result.findings.map((f) => f.type);
const find = (result, type) => result.findings.find((f) => f.type === type);
const revenues = (result) => result.accounts.map((a) => a.revenue);

test('rule 1: a day-first date is converted and recorded', () => {
  const result = clean([accounts(2018, 100, { filed: '29/10/2019' })]);
  assert.equal(result.accounts[0].filed, '2019-10-29');
  const { original, used, reason, certainty } = result.corrections[0];
  assert.deepEqual([original, used, certainty], ['29/10/2019', '2019-10-29', 'certain']);
  assert.ok(reason);
});

test('rule 1: a date that could be month first is marked as our reading', () => {
  assert.equal(clean([accounts(2018, 100, { filed: '04/11/2019' })]).corrections[0].certainty, 'our reading');
});

test('rule 1: impossible, future and missing dates are reported, not guessed', () => {
  for (const filed of ['2019-02-30', '31/02/2019', '2999-01-01', 'soon', undefined]) {
    const result = clean([accounts(2018, 100, { filed })]);
    assert.equal(result.accounts[0].filed, null);
    assert.ok(types(result).includes('bad-date'));
  }
});

test('rule 2: identical copies count once, even with different date formats', () => {
  const copy = accounts(2018, 100, { filed: '2019-10-29' });
  const result = clean([{ ...copy, filed: '29/10/2019' }, copy]);
  assert.equal(result.accounts.length, 1);
  assert.equal(find(result, 'duplicate').copies, 2);
});

test('rule 2: one ID with different content is kept and reported', () => {
  const first = accounts(2018, 100);
  const result = clean([first, { ...accounts(2019, 120), id: first.id }]);
  assert.equal(result.accounts.length, 2);
  assert.ok(types(result).includes('id-conflict'));
});

test('rule 3: rupees, lakhs and crores all become lakhs', () => {
  const result = clean([
    accounts(2018, 5000000, { unit: 'rupees' }), accounts(2019, 60), accounts(2020, 0.7, { unit: 'Crore' }),
  ]);
  assert.deepEqual(revenues(result), [50, 60, 70]);
  assert.ok(types(result).includes('mixed-units'));
  assert.equal(result.corrections.filter((c) => c.kind === 'conversion').length, 4);
});

test('rule 3: one shared unit is not an issue', () => {
  assert.ok(!types(clean([accounts(2018, 50), accounts(2019, 60)])).includes('mixed-units'));
});

test('rule 3: accounts in an unknown unit are not used', () => {
  const result = clean([accounts(2018, 50), accounts(2019, 60, { unit: 'dollars' }), accounts(2020, 70)]);
  assert.deepEqual(revenues(result), [50, 70]);
  assert.ok(types(result).includes('unknown-unit'));
  assert.ok(!result.missingAccounts.includes(2019), 'unusable is not the same as missing');
});

test('rule 4: revised accounts win, whatever the order, and the first version is kept', () => {
  const first = accounts(2021, 400);
  const revised = accounts(2021, 410, { filed: '2022-12-15', note: 'Revised' });
  for (const input of [[first, revised], [revised, first]]) {
    const result = clean(input);
    assert.deepEqual(revenues(result), [410]);
    assert.equal(result.accounts[0].replaced[0].revenue, 400);
  }
});

test('rule 4: without a "Revised" mark the latest is used and marked as our reading', () => {
  const result = clean([accounts(2021, 400), accounts(2021, 410, { filed: '2022-12-15' })]);
  assert.deepEqual(revenues(result), [410]);
  assert.equal(result.corrections[0].certainty, 'our reading');
});

test('rule 5: a wrong unit is read again and labelled, keeping the original', () => {
  const result = clean([accounts(2022, 638), accounts(2023, 8.91, { profit: 0.77 }), accounts(2024, 1124.6)]);
  assert.equal(result.accounts[1].revenue, 891);
  assert.equal(result.accounts[1].profit, 77);
  const { original, certainty } = result.corrections[0];
  assert.deepEqual([original, certainty], ['8.91 lakhs', 'our reading']);
});

test('rule 5: compares with the nearest years that have accounts, across a gap', () => {
  const result = clean([accounts(2016, 600), accounts(2019, 8), accounts(2022, 1000)]);
  assert.deepEqual(revenues(result), [600, 800, 1000]);
  assert.deepEqual(find(result, 'unit-reading').compared, [2016, 2022]);
});

test('rule 5: the first and last years are warned about but never changed', () => {
  const first = clean([accounts(2016, 5), accounts(2017, 600), accounts(2018, 700)]);
  assert.deepEqual(revenues(first), [5, 600, 700]);
  assert.deepEqual(find(first, 'scale-edge').years, [2016]);
  const last = clean([accounts(2016, 500), accounts(2017, 600), accounts(2018, 7)]);
  assert.deepEqual(revenues(last), [500, 600, 7]);
  assert.deepEqual(find(last, 'scale-edge').years, [2018]);
});

test('rule 5: a real but smaller swing is left alone', () => {
  const result = clean([accounts(2016, 200), accounts(2017, 20), accounts(2018, 220)]);
  assert.deepEqual(revenues(result), [200, 20, 220]);
  assert.equal(result.findings.some((f) => f.type.startsWith('scale') || f.type === 'unit-reading'), false);
});

test('rule 5: a strange year that no unit explains is only warned about', () => {
  const result = clean([accounts(2016, 600), accounts(2017, 25), accounts(2018, 700)]);
  assert.deepEqual(revenues(result), [600, 25, 700]);
  assert.ok(types(result).includes('scale-unexplained'));
});

test('rule 6: a repayment before its loan is reported and neither date changes', () => {
  const result = clean([loan('Loan registered', '2020-01-20'), loan('Loan repaid', '2019-06-30')]);
  const { loan: registered, repaid } = find(result, 'loan-order');
  assert.deepEqual([registered.filed, repaid.filed], ['2020-01-20', '2019-06-30']);
  assert.ok(!result.corrections.some((c) => c.field === 'filed'));
});

test('rule 6: a normal loan is fine, and a repayment with no loan is noted', () => {
  assert.deepEqual(types(clean([loan('Loan registered', '2019-01-01'), loan('Loan repaid', '2020-01-01')])), []);
  assert.deepEqual(types(clean([loan('Loan repaid', '2020-01-01')])), ['loan-unmatched']);
});

test('rule 7: a missing year is a gap and gets no figure', () => {
  const result = clean([accounts(2018, 100), accounts(2020, 120)]);
  assert.deepEqual(result.missingAccounts, [2019]);
  assert.equal(result.accounts.length, 2);
});

test('rule 7: a return that may not have been due is not counted as missing', () => {
  const early = clean([accounts(2018, 100), annualReturn(2018), accounts(2019, 110)]);
  assert.deepEqual(early.missingReturns, []);
  assert.deepEqual(early.returnsNotYetDue, [2019]);
  const later = clean([accounts(2018, 100), annualReturn(2018), accounts(2019, 110), loan('Loan registered', '2020-12-01')]);
  assert.deepEqual(later.missingReturns, [2019]);
});

test('rule 8: accounts filed after 31 December are late, on that day they are not', () => {
  assert.ok(types(clean([accounts(2019, 100, { filed: '2021-01-12' })])).includes('late-accounts'));
  assert.ok(!types(clean([accounts(2019, 100, { filed: '2020-12-31' })])).includes('late-accounts'));
});

test('rule 8: a late revision does not make accounts late', () => {
  const result = clean([accounts(2019, 100), accounts(2019, 105, { filed: '2021-02-01', note: 'Revised' })]);
  assert.ok(!types(result).includes('late-accounts'));
});

test('the real filings give the findings we agreed', () => {
  const { records, skipped } = check(JSON.parse(readFileSync(new URL('../filings.json', import.meta.url), 'utf8')));
  const before = JSON.stringify(records);
  const result = clean(records, { skipped });
  assert.equal(JSON.stringify(records), before, 'the originals are never edited');
  assert.deepEqual(revenues(result), [18.4, 96.4, 214.7, 198.3, 412.9, 638, 891, 1124.6]);
  assert.deepEqual(result.accounts.map((a) => a.profit), [-3.1, 4.1, 18.2, -22.6, 29.8, 54, 77, 102.3]);
  assert.deepEqual(types(result).sort(), ['date-format', 'duplicate', 'late-accounts', 'loan-order',
    'missing-accounts', 'missing-returns', 'mixed-units', 'revised', 'unit-reading']);
  assert.deepEqual(find(result, 'unit-reading').ids, ['S1239']);
  assert.deepEqual(find(result, 'loan-order').ids, ['S1102', 'S1190']);
  assert.deepEqual(find(result, 'late-accounts').ids, ['S1129']);
  assert.deepEqual(result.missingAccounts, [2020]);
  assert.deepEqual(result.missingReturns, [2018, 2019, 2020, 2021, 2023]);
  assert.deepEqual(result.returnsNotYetDue, [2024]);
});

test('no rule mentions a filing ID', () => {
  const source = readFileSync(new URL('../js/clean.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /S1\d{3}/);
});

test('every correction records the original, the value used and the reason', () => {
  const { records } = check(JSON.parse(readFileSync(new URL('../filings.json', import.meta.url), 'utf8')));
  for (const c of clean(records).corrections) {
    for (const key of ['id', 'field', 'original', 'used', 'reason', 'certainty']) assert.ok(c[key], `${c.id} ${key}`);
  }
});

test('rule 2: copies that differ only in how the type is written count once', () => {
  const copy = accounts(2018, 100);
  assert.equal(clean([copy, { ...copy, form: ' ACCOUNTS' }]).accounts.length, 1);
});
