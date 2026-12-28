// Step 5: put the story on the page. Makes no decisions about the data.
// All text goes in as text, never as HTML, so nothing in a file can run as code.
import { SETTINGS, SAMPLES } from './settings.js';
import { drawCharts } from './chart.js';

const $ = (id) => document.getElementById(id);

export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value !== false && value !== null && value !== undefined) node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.flat()
    .filter((child) => child !== '' && child !== null && child !== undefined)
    .map((child) => (typeof child === 'string' ? keepTogether(child) : child)));
  return node;
}

// Stops line breaks inside "₹45 lakh" and, in sentences, inside "2016-17".
const keepTogether = (text) => {
  const amounts = text.replace(/(₹[\d,.]+) (lakh|crore)/g, '$1\u00a0$2');
  return text.length > 10 ? amounts.replace(/\b(\d{4})-(\d{2})(?![\d-])/g, '$1\u2060-\u2060$2') : amounts;
};

export function showStory(story, sourceText) {
  document.title = `${story.company}: a story from its filings`;
  $('company').textContent = story.company;
  $('made-up').textContent = story.note;
  $('opening').replaceChildren(...opening(story));
  $('chart-section').hidden = story.chart.length === 0;
  $('story').hidden = false; // the charts need a visible container to measure
  drawCharts($('charts'), story.chart);
  $('years').replaceChildren(...showInParts(story.years, SETTINGS.yearsShown, 'years', yearCard));
  $('found-lead').textContent = story.issues.length
    ? 'The filings have some problems. Here is each one, and what we did about it.'
    : 'We checked these filings and found no problems.';
  $('issues').replaceChildren(...showInParts(story.issues, SETTINGS.issuesShown, 'issues', issueCard));
  $('filings-summary').textContent = `${story.filings.length} original records`;
  $('filings').replaceChildren(...filingsTable(story.filings));
  setDownload(sourceText);
}

export function showProblem({ title, detail }) {
  document.title = title;
  $('company').textContent = 'Company filings';
  $('made-up').textContent = '';
  $('story').hidden = true;
  $('opening').replaceChildren(el('h1', {}, title), el('p', { class: 'summary' }, detail));
}

export function showSource(label) {
  $('viewing').hidden = !label;
  $('viewing').replaceChildren(...(label ? [`You’re viewing: ${label}. `, el('a', { href: './' }, 'Back to the original story')] : []));
}

export function showSamples(current) {
  $('samples').replaceChildren(...Object.entries(SAMPLES).map(([key, { label }]) => el('li', {},
    el('a', { href: `?sample=${key}`, 'aria-current': key === current && 'page' }, label))));
}

let downloadUrl;
function setDownload(text) {
  URL.revokeObjectURL(downloadUrl);
  downloadUrl = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  $('download').href = downloadUrl;
  $('download').download = 'filings.json';
}

// The timeline hides routine filing IDs and dates until asked. Warnings always show.
$('sources').addEventListener('click', () => {
  const compact = $('years').classList.toggle('compact');
  $('sources').textContent = `${compact ? 'Show' : 'Hide'} filing IDs and dates`;
  $('sources').setAttribute('aria-expanded', String(!compact));
});

/* Sections */

function opening({ headline, summary, latest, issues }) {
  return [
    el('div', { class: 'opening' },
      el('div', {},
        el('h1', {}, headline),
        el('p', { class: 'summary' }, summary.join(' ')),
        issues.length ? el('p', { class: 'data-note' },
          `We found ${issues.length} ${issues.length === 1 ? 'issue' : 'issues'} in this data. `, el('a', { href: '#found' }, 'See what we did')) : ''),
      latest ? el('div', { class: 'latest' },
        el('h2', {}, `Latest accounts, ${latest.year}`),
        el('dl', {}, latest.figures.map(({ label, value, note }) => el('div', {},
          el('dt', {}, label), el('dd', { class: 'figure' }, value), note ? el('dd', { class: 'note' }, note) : ''))),
        latest.warning ? el('p', {}, latest.warning) : '') : ''),
  ];
}

function yearCard({ name, title, figures, notes, events, shareholders, returnMissing }) {
  return el('article', { class: figures ? 'year' : 'year gap' },
    el('p', { class: 'year-name' }, name),
    el('div', { class: 'year-body' },
      el('h3', {}, title),
      figures ? el('dl', { class: 'figures' },
        el('div', {}, el('dt', {}, 'Revenue'), el('dd', {}, figures.revenue), figures.change ? el('dd', { class: 'note' }, figures.change) : ''),
        el('div', { class: figures.profitLabel === 'Loss' && 'loss' }, el('dt', {}, figures.profitLabel), el('dd', {}, figures.profit))) : '',
      notes.map(({ tag, text }) => el('p', { class: 'flag' }, el('strong', {}, `${tag}:`), ` ${text}`)),
      events.length ? el('ul', { class: 'events' }, events.map((event) => el('li', {},
        event.text, el('span', { class: event.warning ? 'source' : 'source extra' }, ` ${event.source}`),
        event.warning ? el('p', { class: 'flag' }, el('strong', {}, 'Not settled:'), ` ${event.warning}`) : ''))) : '',
      shareholders ? el('p', { class: shareholders.changed ? '' : 'extra' }, shareholders.text) : '',
      figures ? el('p', { class: 'source extra' }, `Accounts: ${figures.source}.`) : '',
      returnMissing ? el('p', { class: 'source' }, 'Annual return: not in this file.') : ''));
}

function issueCard({ status, title, found, did, corrections }) {
  return el('article', { class: 'issue' },
    el('p', { class: `status ${status.toLowerCase().replace(/ /g, '-')}` }, status),
    el('div', {},
      el('h3', {}, title),
      el('p', {}, found),
      el('p', { class: 'did' }, el('strong', {}, 'What we did:'), ` ${did}`),
      corrections.length ? el('details', {},
        el('summary', {}, ['', 'See the change', 'See both changes'][corrections.length] ?? `See all ${corrections.length} changes`),
        el('ul', { class: 'changes' }, corrections.map((c) => el('li', {},
          el('span', { class: 'change-id' }, `${c.id} ${FIELDS[c.field] ?? c.field}`),
          el('span', {}, 'Original: ', el('b', {}, c.original)),
          el('span', {}, 'Used: ', el('b', {}, c.used)),
          el('span', { class: 'source' }, `${c.reason} ${c.certainty === 'certain' ? 'Certain.' : 'This is our reading.'}`))))) : ''));
}
const FIELDS = { filed: 'date', record: 'record', capital_inr: 'capital', raised_inr: 'amount raised', amount_inr: 'loan amount' };

function filingsTable(filings) {
  const body = el('tbody', { role: 'rowgroup' });
  const row = (filing) => el('tr', { role: 'row', class: filing.skipped && 'skipped' },
    cell('ID', filing.id), cell('Filing', filing.form), cell('Filed', filing.filed), cell('Year', filing.year || '–'),
    el('td', { role: 'cell', 'data-label': 'Details' }, el('div', { class: 'details' },
      filing.details.map(({ name, value }) => el('span', {}, `${name}: ${value}`)),
      filing.skipped ? el('span', {}, el('strong', {}, 'Not used. '), filing.skipped) : '',
      !filing.details.length && !filing.skipped ? '–' : '')));
  const cell = (label, text) => el('td', { role: 'cell', 'data-label': label }, text);
  const table = el('table', { role: 'table' },
    el('caption', { class: 'visually-hidden' }, 'Original filing records'),
    el('thead', { role: 'rowgroup' }, el('tr', { role: 'row' },
      ['ID', 'Filing', 'Filed', 'Year', 'Details'].map((name) => el('th', { role: 'columnheader', scope: 'col' }, name)))),
    body);
  const [button] = addInParts(body, filings, SETTINGS.filingsShown, 'filings', row);
  return [table, button].filter(Boolean);
}

/* Long lists: show the first part, then more on request */

function showInParts(items, size, what, make) {
  const box = el('div');
  return [box, ...addInParts(box, items, size, what, make)];
}

function addInParts(box, items, size, what, make) {
  let shown = 0;
  const addMore = () => {
    const added = items.slice(shown, shown + size).map(make);
    box.append(...added);
    shown += added.length;
    return added[0];
  };
  addMore();
  if (shown >= items.length) return [];
  const button = el('button', { type: 'button', class: 'button quiet more' });
  const label = () => { button.textContent = `Show more ${what} (${items.length - shown} left)`; };
  label();
  button.addEventListener('click', () => {
    const first = addMore();
    first.tabIndex = -1;
    first.focus({ preventScroll: true });
    if (shown >= items.length) button.remove();
    else label();
  });
  return [button];
}
