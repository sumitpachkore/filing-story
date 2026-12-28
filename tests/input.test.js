import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../js/load.js';
import { check, filingType, yearStart } from '../js/check.js';

test('empty text and broken JSON explain themselves', () => {
  for (const text of ['', '   ', '{"filings": [', 'hello']) {
    const result = parse(text);
    assert.equal(result.ok, false);
    assert.ok(result.title && result.detail);
  }
});

test('the wrong structure is refused without crashing', () => {
  for (const raw of [null, 5, 'text', [], {}, { filings: 'none' }, { filings: {} }]) assert.equal(check(raw).ok, false);
});

test('an empty list names the company', () => {
  assert.match(check({ company: 'Test Co', filings: [] }).detail, /Test Co/);
});

test('bad records are set aside with a reason and good ones kept', () => {
  const good = { id: 'A', form: 'Accounts', financial_year: '2018-19', revenue: 5, profit: 1 };
  const bad = [null, 'x', { form: 'Accounts' }, { ...good, id: '' }, { ...good, revenue: '5' }, { ...good, revenue: -5 },
    { ...good, profit: null }, { ...good, financial_year: '2018-20' }];
  const result = check({ filings: [good, ...bad] });
  assert.equal(result.records.length, 1);
  assert.equal(result.skipped.length, bad.length);
  assert.ok(result.skipped.every((s) => s.reason && s.position > 1));
});

test('a file with only bad records says so', () => {
  assert.match(check({ filings: [null, 3] }).title, /None/);
});

test('financial years are read strictly', () => {
  assert.equal(yearStart('2019-20'), 2019);
  assert.equal(yearStart('1999-00'), 1999);
  for (const value of ['2019', '2019-21', '9999-00', null, 2019]) assert.equal(yearStart(value), null);
});

test('filing types ignore capital letters and extra spaces, and are never guessed', () => {
  assert.equal(filingType(' ACCOUNTS '), 'Accounts');
  assert.equal(filingType('annual   RETURN'), 'Annual return');
  for (const value of ['Acounts', 'Account', 'Annualreturn', '', null, 5]) assert.equal(filingType(value), null);
});

test('accounts in capitals are still checked for bad figures', () => {
  const result = check({ filings: [{ id: 'A', form: 'ACCOUNTS', financial_year: '2018-19', revenue: '5', profit: 1 }, { id: 'B', form: 'Loan repaid' }] });
  assert.match(result.skipped[0].reason, /revenue/);
});
