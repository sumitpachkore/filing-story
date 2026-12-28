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
  $('opening').replaceChildren(...opening(story));
  $('chart-section').hidden = story.chart.length === 0;
  $('filings-section').hidden = false;
  $('test-tool').open = false;
  $('story').hidden = false; // the charts need a visible container to measure
  drawCharts($('charts'), story.chart);
  $('years-section').hidden = story.years.length === 0;
  $('years').replaceChildren(...showInParts(story.years, SETTINGS.yearsShown, 'years', yearCard));
  $('found-lead').textContent = story.issues.length
    ? 'Each problem, and what we did about it. Open one for the details.'
    : 'We checked these filings and found no problems.';
  $('issues').replaceChildren(...[
    issueGroup('Changes the story', story.issues.filter((i) => !i.smaller), 'main'),
    issueGroup('Smaller notes', story.issues.filter((i) => i.smaller), 'smaller'),
  ].filter(Boolean));
  $('filings-summary').textContent = `${story.filings.length} original records`;
  $('filings').replaceChildren(...filingsTable(story.filings));
  setDownload(sourceText);
}

export function showProblem({ title, detail }) {
  document.title = title;
  $('company').textContent = 'Company filings';
  $('story').hidden = true;
  $('filings-section').hidden = true;
  $('test-tool').open = true; // with no story to read, trying another file is the next step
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

/* Sections */

function opening({ headline, summary, latest, issues }) {
  return [
    el('div', { class: 'opening' },
      el('h1', {}, headline),
      el('div', {},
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

// Year, main event, revenue and profit are always on show. The rest opens on tap.
function yearCard({ name, title, tag, happened, figures, notes, events, shareholders }) {
  const figure = (kind, label, value) => el('span', { class: `figure ${kind}` }, el('span', { class: 'label' }, `${label} `), value);
  return el('details', { class: figures ? 'year' : 'year gap' },
    el('summary', {},
      el('span', { class: 'year-name' }, name),
      el('span', { class: 'event' }, el('span', { class: 'title' }, title), tag ? el('span', { class: 'tag' }, tag) : ''),
      happened ? el('span', { class: 'happened' }, happened) : '',
      figure('revenue', 'Revenue', figures ? figures.revenue : '–'),
      figure(figures?.profitLabel === 'Loss' ? 'profit loss' : 'profit', figures?.profitLabel ?? 'Profit', figures ? figures.profit : '–')),
    el('div', { class: 'more-detail' },
      figures?.change ? el('p', {}, `Revenue: ${figures.change[0].toLowerCase()}${figures.change.slice(1)}.`) : '',
      notes.map(({ tag: label, text }) => el('p', { class: 'flag' }, el('strong', {}, `${label}:`), ` ${text}`)),
      events.length ? el('ul', { class: 'events' }, events.map((event) => el('li', {},
        event.text, el('span', { class: 'source' }, ` ${event.source}`)))) : '',
      shareholders ? el('p', {}, shareholders) : '',
      figures ? el('p', { class: 'source' }, `Accounts: ${figures.source}.`) : '',
      !figures && !events.length && !shareholders ? el('p', {}, 'Nothing else in this file for this year.') : ''));
}

function issueGroup(heading, issues, kind) {
  return issues.length ? el('div', { class: `issue-group ${kind}` },
    el('h3', {}, heading), showInParts(issues, SETTINGS.issuesShown, 'issues', issueCard)) : null;
}

// Two lines per problem: what it is and what we did. The rest opens on tap.
function issueCard({ title, short, found, did, corrections }) {
  return el('details', { class: 'issue' },
    el('summary', {}, el('span', { class: 'line' }, el('span', { class: 'title' }, title), el('span', { class: 'short' }, short))),
    el('div', { class: 'more-detail' },
      el('p', {}, found),
      el('p', {}, el('strong', {}, 'What we did:'), ` ${did}`),
      corrections.length ? el('ul', { class: 'changes' }, corrections.map((c) => el('li', {},
        el('span', { class: 'change-id' }, `${c.id} ${FIELDS[c.field] ?? c.field}`),
        el('span', {}, 'Original: ', el('b', {}, c.original)),
        el('span', {}, 'Used: ', el('b', {}, c.used)),
        el('span', { class: 'source' }, `${c.reason} ${c.certainty === 'certain' ? 'Certain.' : 'This is our reading.'}`)))) : ''));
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
