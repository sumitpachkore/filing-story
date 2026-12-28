import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { check } from '../js/check.js';
import { clean } from '../js/clean.js';
import { buildStory } from '../js/story.js';
import { CHART_UNITS, revenueUnit } from '../js/format.js';

const raw = JSON.parse(readFileSync(new URL('../filings.json', import.meta.url), 'utf8'));
const tell = (data) => {
  const checked = check(data);
  return buildStory(clean(checked.records, checked), { ...checked, filings: data.filings });
};
const story = tell(raw);
const year = (name) => story.years.find((y) => y.name === name);

test('the headline and summary come from the figures', () => {
  assert.equal(story.headline, 'Growth, a setback in 2019-20, then recovery');
  assert.deepEqual(story.summary, [
    'Revenue grew from ₹18.4 lakh in 2016-17 to ₹2.15 crore in 2018-19.',
    'In 2019-20 it fell to ₹1.98 crore, with a ₹22.6 lakh loss.',
    'The 2020-21 accounts are not in this file, but by 2024-25 revenue was 5.2 times its 2018-19 level, with a profit.',
  ]);
  assert.ok(story.summary.join(' ').match(/₹/g).length <= 4);
  for (const { value } of story.latest.figures) assert.ok(!story.summary.join(' ').includes(value), 'not repeated from the figures below');
  assert.equal(tell({ ...raw, filings: raw.filings.filter((f) => f.id === 'S1014') }).headline, 'Revenue was ₹18.4 lakh in 2016-17');
});

test('events sit in the April-March year of their filing date', () => {
  const has = (name, text) => assert.ok(year(name).events.some((e) => e.text.includes(text)), `${name}: ${text}`);
  has('2016-17', 'incorporated');
  has('2018-19', '15,000 shares');
  has('2019-20', 'was registered');
  has('2019-20', 'recorded as repaid');
  has('2020-21', 'Arvind Rao left');
  has('2020-21', 'Farah Khan joined');
});

test('the year without accounts shows a gap and no figures', () => {
  assert.equal(year('2020-21').figures, null);
  assert.equal(year('2020-21').title, 'Accounts not in this file');
  assert.equal(story.chart.find((p) => p.name === '2020-21').missing, true);
});

test('a reading of ours is labelled in the year, the chart and the findings', () => {
  assert.equal(year('2023-24').notes[0].tag, 'Our reading');
  assert.match(year('2023-24').notes[0].text, /8\.91 lakhs/);
  assert.equal(story.chart.find((p) => p.name === '2023-24').reading, true);
  assert.equal(story.issues.find((i) => i.type === 'unit-reading').corrections[0].original, '8.91 lakhs');
});

test('mixed units are one of the first two issues', () => {
  assert.ok(story.issues.slice(0, 2).some((i) => i.type === 'mixed-units'));
});

test('absent filings are "not in this file", never "never filed" or a breach', () => {
  const words = JSON.stringify(story);
  assert.doesNotMatch(words, /never filed|breach|illegal|penalt/i);
});

test('the story never claims a cause', () => {
  const told = JSON.stringify([story.headline, story.summary, story.latest, story.years]);
  assert.doesNotMatch(told, /because|due to|led to|caused|thanks to|as a result|driven by|helped/i);
});

test('every filing is listed as supplied, including the duplicate', () => {
  assert.equal(story.filings.length, 19);
  assert.ok(story.filings.some((f) => f.filed === '29/10/2019'));
});

test('a file with events but no accounts still tells a story', () => {
  const small = tell({ filings: [{ id: 'A', form: 'Director left', filed: '2020-05-01' }, { id: 'B', form: 'Director joined', filed: '2021-05-01' }] });
  assert.equal(small.latest, null);
  assert.deepEqual(small.chart, []);
  assert.equal(small.years.length, 2);
});

const sample = (name) => JSON.parse(readFileSync(new URL(`../samples/${name}.json`, import.meta.url), 'utf8'));

test('a headline that rests on a doubtful year says so', () => {
  assert.match(tell(sample('some-bad-records')).summary[0], /care.*2018-19/);
  assert.doesNotMatch(story.summary[0], /care/);
});

test('accounts with a bad date are still used in their stated year', () => {
  const mixed = tell(sample('some-bad-records'));
  assert.ok(mixed.years.find((y) => y.name === '2022-23').figures);
  assert.match(mixed.issues.find((i) => i.type === 'bad-date' && i.ids[0] === 'M5').did, /still use it/);
});

test('a very long history is counted, not listed, in the opening', () => {
  assert.match(tell(sample('very-long')).summary[0], /loss in 8 of its 75 years/);
});

test('a year with a warning shows a tag before it is opened', () => {
  const tags = Object.fromEntries(story.years.filter((y) => y.tag).map((y) => [y.name, y.tag]));
  assert.deepEqual(tags, { '2016-17': 'Part year', '2019-20': '2 warnings', '2021-22': 'Revised', '2023-24': 'Our reading' });
  assert.deepEqual(year('2019-20').notes.map((n) => n.tag), ['Filed later than usual', 'Loan dates']);
});

test('all 9 problems have one short line for the problem and one for what we did', () => {
  assert.equal(story.issues.length, 9);
  for (const { title, short, found, did } of story.issues) {
    assert.ok(title.length <= 42 && short.length <= 42, `${title} / ${short}`);
    assert.doesNotMatch(title + short, /S1\d{3}/, 'filing IDs wait until it is opened');
    assert.ok(found && did);
  }
});

test('the annual return and loan warnings are each given once', () => {
  assert.doesNotMatch(JSON.stringify(story.years), /annual return/i);
  const told = JSON.stringify([story.years, story.issues]);
  assert.equal(told.match(/annual returns? (is|are) not in this file/g).length, 1);
  assert.equal(told.match(/settle whether/g).length, 1);
});

test('text uses crores from 1 crore up and lakhs below', () => {
  assert.equal(year('2017-18').figures.revenue, '₹96.4 lakh');
  assert.equal(year('2018-19').figures.revenue, '₹2.15 crore');
  assert.equal(year('2024-25').figures.profit, '₹1.02 crore');
  assert.ok(year('2019-20').events.every((e) => e.text.includes('₹1.2 crore')));
  const told = JSON.stringify([story.headline, story.summary, story.latest, story.years, story.issues.map((i) => [i.found, i.did])]);
  assert.doesNotMatch(told, /₹[\d,]*\d{3}(\.\d+)? lakh/, 'no text shows 100 lakh or more');
});

// [revenue, profit] for each year from 2016-17
const tellYears = (...pairs) => tell({ filings: pairs.map(([revenue, profit], i) => ({
  id: `Y${i}`, form: 'Accounts', filed: `${2017 + i}-10-20`, financial_year: `${2016 + i}-${17 + i}`, unit: 'lakhs', revenue, profit,
})) });

test('growth, setback and recovery is told only when the figures have that shape', () => {
  assert.match(tellYears([10, 1], [20, 2], [15, -1], [30, 3]).headline, /setback in 2018-19, then recovery/);
  assert.match(tellYears([10, 1], [20, 2], [15, 1], [12, -1], [30, 3]).headline, /setback in 2018-19 to 2019-20/);
  assert.equal(tellYears([10, 1], [20, 2], [15, -1], [30, 3]).summary[2], 'By 2019-20 revenue was above its 2017-18 level, with a profit.');
  const others = {
    'steady growth': [[10, 1], [20, 2], [30, 3]],
    'no recovery yet': [[10, 1], [20, 2], [15, -1]],
    'only partly recovered': [[10, 1], [20, 2], [12, -1], [15, 1]],
    'two setbacks': [[10, 1], [20, 2], [15, 1], [30, 3], [25, 2], [40, 4]],
    'no growth first': [[20, 2], [10, 1], [30, 3]],
  };
  for (const [name, figures] of Object.entries(others)) assert.match(tellYears(...figures).headline, /^Revenue/, name);
});

test('the opening marks a figure that is our reading', () => {
  const filings = raw.filings.filter((f) => f.id !== 'S1204'); // 2022-23 gone, so 2023-24 sits beside the gap
  assert.match(JSON.stringify(tell({ ...raw, filings }).latest), /our reading/);
});

test('the revenue chart is in crores and matches the text, and profit is in lakhs', () => {
  const shown = story.chart.filter((p) => !p.missing);
  assert.equal(revenueUnit(shown.map((p) => p.revenue)), 'crore');
  assert.deepEqual(shown.map((p) => CHART_UNITS.crore.label(p.revenue)), ['0.18', '0.96', '2.15', '1.98', '4.13', '6.38', '8.91', '11.25']);
  assert.equal(CHART_UNITS.crore.full(shown[7].revenue), story.latest.figures[0].value);
  assert.equal(CHART_UNITS.lakh.label(shown[3].profit), '−22.6');
  assert.equal(revenueUnit([20, 60]), 'lakh', 'a company below 1 crore stays in lakhs');
});

test('nothing says that every amount is shown in lakhs', () => {
  const pages = ['index.html', 'README.md', 'DECISIONS.md'].map((f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
  assert.doesNotMatch([JSON.stringify(story.issues), ...pages].join(' '), /(every|all) amounts? (is |are )?(converted |shown )?(to|in) lakhs/i);
});

test('problems that change the story are separate from smaller notes', () => {
  const types = (smaller) => story.issues.filter((i) => i.smaller === smaller).map((i) => i.type);
  assert.deepEqual(types(false), ['unit-reading', 'mixed-units', 'missing-accounts', 'loan-order', 'revised']);
  assert.deepEqual(types(true), ['duplicate', 'missing-returns', 'late-accounts', 'date-format']);
});

test('each year with events has one short line, and other years have none', () => {
  const lines = Object.fromEntries(story.years.filter((y) => y.happened).map((y) => [y.name, y.happened]));
  assert.deepEqual(lines, {
    '2016-17': 'Incorporated with ₹1 lakh of capital',
    '2018-19': 'Shares allotted, raising ₹45 lakh',
    '2019-20': '₹1.2 crore loan, repayment dated first',
    '2020-21': 'Directors: Arvind Rao left, Farah Khan joined',
  });
  for (const y of story.years) assert.equal(Boolean(y.happened), y.events.length > 0);
});

test('late accounts are described as later than usual', () => {
  assert.doesNotMatch(JSON.stringify(story), /filed late\b/i);
});

// The same filings with every type rewritten.
const retype = (change) => ({ ...raw, filings: raw.filings.map((f) => ({ ...f, form: change(f.form) })) });

test('capital letters and extra spaces in any filing type change nothing in the story', () => {
  const told = ({ filings, ...rest }) => rest;
  for (const change of [(t) => t.toUpperCase(), (t) => t.toLowerCase(), (t) => `  ${t.replace(' ', '   ')}\t`]) {
    assert.deepEqual(told(tell(retype(change))), told(story));
  }
});

test('the list of filings shows each type exactly as written', () => {
  const loud = retype((t) => ` ${t.toUpperCase()}  `);
  assert.deepEqual(tell(loud).filings.map((f) => f.form), loud.filings.map((f) => f.form));
  assert.ok(tell(loud).filings.every((f) => !f.skipped));
});

test('an unrecognised type is reported and listed, but never used', () => {
  const misspelt = { ...raw, filings: raw.filings.map((f) => (f.id === 'S1042' ? { ...f, form: 'Acounts' } : f)) };
  const result = tell(misspelt);
  const issue = result.issues.find((i) => i.type === 'unknown-type');
  assert.match(issue.found, /S1042 is written “Acounts”/);
  assert.equal(issue.smaller, false);
  assert.ok(issue.title.length <= 42 && issue.short.length <= 42);

  const listed = result.filings.find((f) => f.id === 'S1042');
  assert.equal(listed.form, 'Acounts');
  assert.match(listed.skipped, /recognise/);

  const missed = result.years.find((y) => y.name === '2017-18');
  assert.equal(missed.figures, null);
  assert.match(missed.notes[0].text, /S1042.*Acounts/);
  assert.ok(result.years.every((y) => !JSON.stringify(y.events).includes('Acounts')));
});

test('a file with only unrecognised types says why there are no figures', () => {
  const result = tell(retype(() => 'Acounts'));
  assert.match(result.headline, /no usable accounts/);
  assert.match(result.summary.join(' '), /don’t recognise the type of 19 filings, including “Acounts”/);
  assert.deepEqual(result.years, []);
  assert.equal(result.filings.length, 19);
});
