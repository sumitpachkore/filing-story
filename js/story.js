// Step 4: turn cleaned filings into words. Everything here comes from the data.
// Say what the filings show and when. Never say why: filings don't prove causes.
import { FILING_TYPES, SETTINGS } from './settings.js';
import * as format from './format.js';
import { filingType } from './check.js';
import { sorted } from './helpers.js';

const { money, yearName, yearOfDate, yearRanges, list, count } = format;
const day = format.date;
const result = (profit) => (profit < 0 ? 'loss' : 'profit');
const isReading = (account) => account.readAs !== account.unit;
const readingMark = (account) => (isReading(account) ? ' (our reading)' : '');
const unique = (items) => [...new Set(items)];
const MANY = 4; // more years than this are counted, not listed, in the opening
const share = (value) => Math.round(Math.abs(value) * 100);

export function buildStory(cleaned, { company, filings, skipped }) {
  const years = buildYears(cleaned);
  const issues = buildIssues(cleaned, skipped);
  return {
    company, years, issues,
    ...buildOpening(cleaned, years),
    chart: buildChart(cleaned),
    filings: listFilings(filings, skipped),
  };
}

/* The opening: a short story, and the latest figures */

function buildOpening({ accounts, missingAccounts, unrecognised }, years) {
  if (!accounts.length) {
    const summary = [years.length ? 'Revenue and profit can’t be shown, but what we could read is listed below.' : 'Revenue and profit can’t be shown.'];
    if (unrecognised.length) {
      summary.push(`We don’t recognise the type of ${count(unrecognised.length, 'filing')}, including “${unrecognised[0].raw.form.trim()}”.`);
    }
    return { headline: 'These filings contain no usable accounts', summary, latest: null };
  }
  const last = accounts[accounts.length - 1];
  const { headline, summary } = growthSetbackRecovery(accounts, missingAccounts) ?? plainOpening(accounts, missingAccounts);

  const previous = accounts[accounts.length - 2];
  return {
    headline, summary,
    latest: {
      year: yearName(last.year),
      figures: [
        { label: 'Revenue', value: money(last.revenue), note: compareRevenue(last, previous) },
        {
          label: last.profit < 0 ? 'Loss' : 'Profit', value: money(Math.abs(last.profit)),
          note: previous ? `${money(Math.abs(previous.profit))} ${result(previous.profit)} in ${yearName(previous.year)}${readingMark(previous)}` : '',
        },
      ],
      warning: last.scaleWarning ? 'This year looks out of line with the year before. Check the original filing.' : '',
    },
  };
}

// Told only when the figures have this shape: growth, one setback, then revenue
// above its earlier level with a profit. Any other shape returns null.
function growthSetbackRecovery(accounts, missingAccounts) {
  if (accounts.some((a) => a.scaleWarning)) return null;
  const isSetback = accounts.map((a, i) => i > 0
    && (a.revenue < accounts[i - 1].revenue || (a.profit < 0 && accounts.slice(0, i).some((b) => b.profit > 0))));
  const start = isSetback.indexOf(true);
  const end = isSetback.lastIndexOf(true);
  const oneSetback = start > 1 && end < accounts.length - 1 && isSetback.slice(start, end + 1).every(Boolean);
  if (!oneSetback) return null;

  const [first, peak, low, last] = [accounts[0], accounts[start - 1], accounts[end], accounts[accounts.length - 1]];
  if (peak.revenue <= first.revenue || last.revenue <= peak.revenue || last.profit <= 0) return null;

  // Three sentences and at most four amounts. The latest figures are shown just below, so they aren't repeated here.
  const at = (account) => `${money(account.revenue)}${readingMark(account)}`;
  const oneYear = start === end;
  const when = oneYear ? yearName(low.year) : `${yearName(accounts[start].year)} to ${yearName(low.year)}`;
  const outcome = low.profit === 0 ? 'no profit or loss' : `a ${money(Math.abs(low.profit))} ${result(low.profit)}`;
  const change = Math.sign(low.revenue - peak.revenue); // -1 fell, 0 level, 1 rose
  const verb = (oneYear ? ['fell to', 'stayed at', 'rose to'] : ['had fallen to', 'was', 'had risen to'])[change + 1];

  const ratio = last.revenue / peak.revenue;
  const level = `its ${yearName(peak.year)} level${readingMark(peak)}`;
  const above = ratio >= 2 ? `${ratio.toLocaleString('en-IN', { maximumFractionDigits: 1 })} times ${level}` : `above ${level}`;
  const missing = missingAccounts.length > MANY ? `Accounts for ${missingAccounts.length} years are` : `The ${yearRanges(missingAccounts)} accounts are`;
  const recovery = `by ${yearName(last.year)} revenue was ${above}${readingMark(last)}, with a profit.`;

  return {
    headline: `Growth, a setback in ${when}, then recovery`,
    summary: [
      `Revenue grew from ${at(first)} in ${yearName(first.year)} to ${at(peak)} in ${yearName(peak.year)}.`,
      `${oneYear ? 'In' : 'By'} ${yearName(low.year)} it ${verb} ${at(low)}, with ${outcome}.`,
      missingAccounts.length ? `${missing} not in this file, but ${recovery}` : `B${recovery.slice(1)}`,
    ],
  };
}

function plainOpening(accounts, missingAccounts) {
  const first = accounts[0];
  const last = accounts[accounts.length - 1];

  let headline = `Revenue was ${money(last.revenue)} in ${yearName(last.year)}`;
  if (first !== last) {
    headline = last.revenue === first.revenue
      ? `Revenue was ${money(last.revenue)} in both ${yearName(first.year)} and ${yearName(last.year)}`
      : `Revenue ${last.revenue > first.revenue ? 'grew' : 'fell'} from ${money(first.revenue)} to ${money(last.revenue)} in ${count(last.year - first.year, 'year')}`;
  }

  const summary = [];
  const doubtful = unique([first, last]).filter((a) => a.scaleWarning).map((a) => a.year);
  if (doubtful.length) summary.push(`Treat this with care: ${yearRanges(doubtful)} revenue looks out of line.`);
  const losses = accounts.filter((a) => a.profit < 0).map((a) => a.year);
  if (!losses.length) summary.push('It didn’t make a loss in any year with accounts.');
  else if (losses.length === accounts.length) summary.push('It made a loss in every year with accounts.');
  else if (losses.length > MANY) summary.push(`It made a loss in ${losses.length} of its ${accounts.length} years with accounts.`);
  else summary.push(`It made a loss in ${yearRanges(losses)}, but not in any other year with accounts.`);

  const falls = accounts.filter((a, i) => i > 0 && a.revenue < accounts[i - 1].revenue).map((a) => a.year);
  if (falls.length) {
    summary.push(falls.length === 1 ? `In the years with accounts, revenue fell once, in ${yearName(falls[0])}.`
      : `In the years with accounts, revenue fell ${falls.length > MANY ? `${falls.length} times` : `in ${yearRanges(falls)}`}.`);
  }
  if (missingAccounts.length) summary.push(`Accounts for ${yearRanges(missingAccounts)} are not in this file.`);
  return { headline, summary };
}

function compareRevenue(account, previous) {
  if (!previous || previous.revenue <= 0) return '';
  const ratio = account.revenue / previous.revenue;
  const than = yearName(previous.year) + readingMark(previous) + (previous.year === account.year - 1 ? '' : ', the last year with accounts');
  if (ratio >= 2) return `${ratio.toLocaleString('en-IN', { maximumFractionDigits: 1 })} times ${than}`;
  if (share(ratio - 1) === 0) return `Level with ${than}`;
  return `${ratio > 1 ? 'Up' : 'Down'} ${share(ratio - 1)}% on ${than}`;
}

/* Year by year */

function buildYears(cleaned) {
  const { accounts, filings, findings, unreadableYears } = cleaned;
  const events = filings.filter((f) => f.form !== 'Accounts' && f.form !== 'Annual return' && f.filed);
  const returns = filings.filter((f) => f.form === 'Annual return').sort((a, b) => a.year - b.year);
  const known = [...accounts, ...returns].map((f) => f.year)
    .concat(events.map((f) => yearOfDate(f.filed)), unreadableYears, cleaned.missingAccounts);
  if (!known.length) return [];

  const incorporated = events.find((f) => f.form === 'Incorporation')?.filed;
  const years = [];
  for (let year = Math.min(...known); year <= Math.max(...known); year += 1) {
    const index = accounts.findIndex((a) => a.year === year);
    const account = accounts[index];
    const inYear = events.filter((f) => yearOfDate(f.filed) === year).sort((a, b) => a.filed.localeCompare(b.filed));
    const annualReturn = returns.find((r) => r.year === year);
    const previous = accounts[index - 1];
    const title = yearTitle({ account, previous, accounts, year, unreadableYears, cleaned });
    // "Revenue grew 55%" already says it, unless the comparison itself needs explaining.
    const saidInTitle = title.includes('%') && previous.year === year - 1 && !isReading(previous);
    const notes = account ? accountNotes(account, incorporated) : [];
    // Without this, "Accounts not in this file" would hide a filing that may be a misspelt set of accounts.
    if (!account) {
      for (const f of cleaned.unrecognised.filter((u) => u.year === year)) {
        notes.push({ tag: 'Unknown type', text: `${f.id} is for this year, but we don’t recognise its type, “${f.raw.form.trim()}”.` });
      }
    }
    // The loan warning itself is given once, under "What we found".
    const loanDoubt = findings.some((f) => f.type === 'loan-order' && inYear.some((event) => f.ids.includes(event.id)));
    if (loanDoubt) notes.push({ tag: 'Loan dates', text: 'See “What we found in the data”.' });
    years.push({
      name: yearName(year),
      title,
      happened: eventLine(inYear, loanDoubt),
      tag: notes.length > 1 ? `${notes.length} warnings` : notes[0]?.tag ?? '',
      figures: account ? {
        revenue: money(account.revenue), profit: money(Math.abs(account.profit)), profitLabel: account.profit < 0 ? 'Loss' : 'Profit',
        change: saidInTitle ? '' : compareRevenue(account, previous),
        source: `${account.id}${account.filed ? `, filed ${day(account.filed)}` : ''}`,
      } : null,
      notes,
      events: inYear.map((f) => ({ text: eventText(f), source: `${f.id}, filed ${day(f.filed)}` })),
      shareholders: annualReturn ? shareholderText(annualReturn, returns) : '',
    });
  }
  return years;
}

function yearTitle({ account, previous, accounts, year, unreadableYears, cleaned }) {
  if (!account) {
    if (unreadableYears.includes(year)) return 'Accounts could not be read';
    return cleaned.missingAccounts.includes(year) ? 'Accounts not in this file' : 'No accounts for this year yet';
  }
  const loss = account.profit < 0;
  if (!previous) return `First accounts: a ${result(account.profit)}`;
  const direction = account.revenue < previous.revenue ? 'fell' : account.revenue > previous.revenue ? 'grew' : 'was level';
  if (loss) return `Revenue ${direction}, with a loss`;
  if (previous.profit < 0) {
    const earlierProfit = accounts.some((a) => a.year < account.year && a.profit > 0);
    return earlierProfit ? 'Back in profit' : 'First profit';
  }
  const passed = [10000, 1000, 100].find((mark) => previous.revenue < mark && account.revenue >= mark);
  if (passed) return `Revenue passed ₹${(passed / 100).toLocaleString('en-IN')} crore`;
  if (direction === 'was level' || previous.revenue <= 0) return `Revenue ${direction}`;
  return `Revenue ${direction} ${share(account.revenue / previous.revenue - 1)}%`;
}

function accountNotes(account, incorporated) {
  const notes = [];
  if (isReading(account)) {
    notes.push({ tag: 'Our reading', text: `Filed as ${account.raw.revenue} ${account.unit} revenue and ${account.raw.profit} ${account.unit} profit. We read both as ${account.readAs}.` });
  }
  if (account.scaleWarning) notes.push({ tag: 'Check this', text: 'Revenue looks far out of line with the nearest years. We left it as filed.' });
  for (const old of account.replaced ?? []) {
    notes.push({ tag: 'Revised', text: `An earlier version (${old.id}) showed ${money(old.revenue)} revenue and a ${money(Math.abs(old.profit))} ${result(old.profit)}.` });
  }
  if (account.late) notes.push({ tag: 'Filed later than usual', text: 'These accounts were filed after 31 December.' });
  if (incorporated && yearOfDate(incorporated) === account.year) {
    notes.push({ tag: 'Part year', text: `The company was incorporated on or before ${day(incorporated)}, so its first year may be shorter than the others.` });
  }
  return notes;
}

// One short line for the closed row, such as "Shares allotted, raising ₹45 lakh". eventText() has the full wording.
function eventLine(events, loanDoubt) {
  const of = (form) => events.filter((f) => f.form === form);
  const sum = (event) => (event.amount === undefined ? '' : money(event.amount));
  const loan = (event) => (sum(event) ? `${sum(event)} loan` : 'Loan');
  const names = (form) => of(form).map((f) => f.raw.name ?? 'one director');

  const parts = of('Incorporation').map((f) => `Incorporated${sum(f) ? ` with ${sum(f)} of capital` : ''}`);
  parts.push(...of('Share allotment').map((f) => `Shares allotted${sum(f) ? `, raising ${sum(f)}` : ''}`));
  const [registered, repaid] = [of('Loan registered'), of('Loan repaid')];
  if (loanDoubt && registered.length === 1 && repaid.length === 1) parts.push(`${loan(registered[0])}, repayment dated first`);
  else parts.push(...registered.map((f) => `${loan(f)} registered`), ...repaid.map((f) => `${loan(f)} recorded as repaid`));
  const directors = [['Director left', 'left'], ['Director joined', 'joined']]
    .filter(([form]) => of(form).length).map(([form, verb]) => `${list(names(form))} ${verb}`);
  if (directors.length) parts.push(`Directors: ${directors.join(', ')}`);
  return parts.join('; ');
}

function eventText({ form, raw, amount }) {
  const sum = amount === undefined ? 'an amount not given' : money(amount);
  const lender = raw.lender ?? 'an unnamed lender';
  const directors = Array.isArray(raw.directors) ? raw.directors.filter((d) => typeof d === 'string') : [];
  switch (form) {
    case 'Incorporation':
      return `The company was incorporated${amount === undefined ? '' : ` with ${sum} of capital`}.${directors.length ? ` ${directors.length === 1 ? 'Director' : 'Directors'}: ${list(directors)}.` : ''}`;
    case 'Share allotment':
      return `${Number.isFinite(raw.shares) ? `${raw.shares.toLocaleString('en-IN')} shares` : 'Shares'} were allotted, raising ${sum}.`;
    case 'Loan registered': return `A loan from ${lender} was registered, for ${sum}.`;
    case 'Loan repaid': return `A loan from ${lender} was recorded as repaid, for ${sum}.`;
    case 'Director left': return `${raw.name ?? 'An unnamed director'} left as a director.`;
    case 'Director joined': return `${raw.name ?? 'An unnamed director'} joined as a director.`;
    default: return '';
  }
}

function shareholderText(annualReturn, returns) {
  const now = annualReturn.raw.shareholders;
  if (!Number.isFinite(now)) return '';
  const previous = returns[returns.indexOf(annualReturn) - 1];
  const before = previous?.raw.shareholders;
  const change = Number.isFinite(before) && before !== now
    ? `, ${now > before ? 'up' : 'down'} from ${before} in ${yearName(previous.year)}`
    : '';
  return `${count(now, 'shareholder')}${change}.`;
}

/* The chart */

function buildChart({ accounts, unreadableYears }) {
  if (!accounts.length) return [];
  const points = [];
  for (let year = accounts[0].year; year <= accounts[accounts.length - 1].year; year += 1) {
    const account = accounts.find((a) => a.year === year);
    points.push(account
      ? { name: yearName(year), revenue: account.revenue, profit: account.profit, reading: isReading(account), warned: Boolean(account.scaleWarning) }
      : { name: yearName(year), missing: true, why: unreadableYears.includes(year) ? 'Accounts could not be read' : 'Accounts not in this file' });
  }
  return points;
}

/* What we found: each finding becomes a title, the evidence and what we did */

// title and short are the two lines always on show, so keep them to about 40 characters.
// found and did are the full explanation, with filing IDs, shown when opened.
const WORDS = {
  'unknown-type': (f) => ({
    title: `${count(f.filings.length, 'filing')} of a type we don’t recognise`,
    short: 'Kept in the list, not in the story.',
    found: `${list(f.filings.slice(0, 5).map((u) => `${u.id} is written “${u.raw.form.trim()}”`))}.${f.filings.length > 5 ? ` And ${f.filings.length - 5} more.` : ''} We recognise ${list(FILING_TYPES)}.`,
    did: 'We didn’t guess what was meant, so nothing from these filings is used in the story. If a type is misspelt, a year we show as missing may be one of these. They are marked in the list of filings.',
  }),
  'unit-reading': (f) => ({
    title: `${yearName(f.years[0])} accounts: unit looks wrong`,
    short: `Read as ${f.account.readAs}, not ${f.account.unit}. Our reading.`,
    found: `${f.ids[0]} gives revenue as ${f.account.raw.revenue} ${f.account.unit}, at least ${SETTINGS.outlierTimes} times away from both ${list(f.compared.map(yearName))}.`,
    did: `We read the figures as ${f.account.readAs}, which puts revenue at ${money(f.account.revenue)}. The filings don’t prove this, so it is labelled wherever it appears.`,
  }),
  'mixed-units': (f) => ({
    title: `Accounts mix ${list(f.groups.map((g) => g.unit))}`,
    short: 'Converted before we compared them.',
    found: `${f.groups.map((g) => `${g.unit[0].toUpperCase()}${g.unit.slice(1)}: ${list(g.ids)}`).join('. ')}. Compared as written, the numbers would tell the wrong story.`,
    did: `We converted every amount to the same unit before comparing them.${f.rupeeIds.length ? ` Amounts in ${list(f.rupeeIds)} have no stated scale, so we read them as whole rupees.` : ''}`,
  }),
  'missing-accounts': (f) => ({
    title: `${yearRanges(f.years)} accounts are not in this file`,
    short: 'Left as a gap, with no estimate.',
    found: 'The file doesn’t show whether they were filed.',
    did: 'We left a gap and did not estimate any figures.',
  }),
  'loan-order': (f) => ({
    title: 'Loan repaid before it was registered',
    short: 'Both dates shown as filed. Not settled.',
    found: `${f.repaid.id} records ${money(f.repaid.amount ?? 0)} repaid to ${f.repaid.raw.lender ?? 'the lender'} on ${day(f.repaid.filed)}. The matching loan, ${f.loan.id}, was registered on ${day(f.loan.filed)}.`,
    did: 'We show both dates as filed. One date may be wrong, or these may be two different loans. This file doesn’t settle whether the registered loan was repaid.',
  }),
  'loan-unmatched': (f) => ({
    title: 'A loan repayment has no matching loan',
    short: 'Shown as filed.',
    found: `${f.repaid.id} records a repayment, but no loan with the same lender and amount is in this file.`,
    did: 'We show the repayment as filed.',
  }),
  revised: (f) => ({
    title: `${yearName(f.years[0])} accounts were later revised`,
    short: 'We use the revised version.',
    found: `${f.used.id} is marked “Revised”. Revenue is ${money(f.used.revenue)}, first filed as ${money(f.first.revenue)}. The ${result(f.used.profit)} is ${money(Math.abs(f.used.profit))}, first filed as a ${money(Math.abs(f.first.profit))} ${result(f.first.profit)}.`,
    did: `We use the revised accounts and mention the first version, ${f.first.id}, in that year.`,
  }),
  'several-accounts': (f) => ({
    title: `${yearName(f.years[0])} has more than one set of accounts`,
    short: 'We use the last one filed. Our reading.',
    found: `${list(f.ids)} cover the same year, and none is marked “Revised”.`,
    did: `We use ${f.used.id}, the last one filed.`,
  }),
  'scale-edge': (f) => ({
    title: `${yearName(f.years[0])} revenue looks out of line`,
    short: 'Left as filed. Check this year.',
    found: `${f.ids[0]} gives revenue of ${money(f.account.revenue)}, far from ${yearName(f.compared[0])}, the only neighbouring year with accounts.`,
    did: 'We left it as filed. One neighbouring year isn’t enough evidence to change it.',
  }),
  'scale-unexplained': (f) => ({
    title: `${yearName(f.years[0])} revenue looks out of line`,
    short: 'Left as filed. Check this year.',
    found: `${f.ids[0]} gives revenue of ${money(f.account.revenue)}, far from both ${list(f.compared.map(yearName))}.`,
    did: 'We left it as filed, because reading it in another unit doesn’t clearly explain it.',
  }),
  'unknown-unit': (f) => ({
    title: `${yearName(f.years[0])} accounts use an unknown unit`,
    short: 'These figures are not used.',
    found: `${f.ids[0]} gives its unit as “${f.unit ?? 'nothing'}”. We can read rupees, lakhs and crores.`,
    did: 'We left these figures out.',
  }),
  duplicate: (f) => ({
    title: `One filing appears ${f.copies === 2 ? 'twice' : `${f.copies} times`}`,
    short: 'Counted once.',
    found: `The copies of ${f.ids[0]} have the same ID and the same content.`,
    did: 'We counted it once.',
  }),
  'id-conflict': (f) => ({
    title: `${f.versions} different filings share one ID`,
    short: 'All of them are kept.',
    found: `${f.ids[0]} is used for ${f.versions} filings with different content.`,
    did: 'We kept them all.',
  }),
  'missing-returns': (f) => ({
    title: `${count(f.years.length, 'annual return')} ${f.years.length === 1 ? 'is' : 'are'} not in this file`,
    short: 'Listed here. They may have been filed.',
    found: `The gaps are ${yearRanges(f.years)}. The file doesn’t show whether they were filed.`,
    did: `We list the years here.${f.notYetDue.length ? ` ${yearRanges(f.notYetDue)} is not counted, because it may not have been due when the file ends.` : ''}`,
  }),
  'late-accounts': (f) => ({
    title: `${yearName(f.years[0])} accounts filed later than usual`,
    short: 'Noted only. The file gives no deadline.',
    found: `${f.ids[0]} was filed on ${day(f.filed)}. Accounts are usually filed by the end of October.`,
    did: 'We mention it, but the file doesn’t show which deadline applied.',
  }),
  'date-format': (f) => ({
    title: 'One date is written differently',
    short: `Read as ${day(f.used)}.${f.unsure ? ' Our reading.' : ''}`,
    found: `The date on ${f.ids[0]} is written ${f.original}. The standard format in these files is year, month, day.`,
    did: `We read it as ${day(f.used)}.`,
  }),
  'bad-date': (f) => ({
    title: 'One filing has no usable date',
    short: f.years.length ? `Still used in ${yearName(f.years[0])}.` : 'Left out of the timeline.',
    found: f.original ? `The date on ${f.ids[0]} is written “${f.original}”.` : `${f.ids[0]} has no date.`,
    did: f.years.length
      ? `It states its financial year, ${yearName(f.years[0])}, so we still use it there.`
      : 'We can’t place it in a year. It is still in the list of filings.',
  }),
};
const ORDER = Object.keys(WORDS); // the most important kinds come first
// Shown under "Smaller notes". Every other kind changes the figures or events in the story.
const SMALLER = ['loan-unmatched', 'duplicate', 'id-conflict', 'missing-returns', 'late-accounts', 'date-format', 'bad-date'];

function buildIssues({ findings, corrections }, skipped) {
  const issues = sorted(findings, (a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type))
    .map((finding) => ({
      ...WORDS[finding.type](finding),
      type: finding.type,
      smaller: SMALLER.includes(finding.type),
      ids: finding.ids,
      corrections: corrections.filter((c) => c.type === finding.type && (finding.type === 'mixed-units' || finding.ids.includes(c.id))),
    }));
  if (skipped.length) {
    issues.unshift({
      type: 'skipped', smaller: false, short: 'Left out of the story.', ids: [], corrections: [],
      title: `${count(skipped.length, 'record')} could not be used`,
      found: skipped.slice(0, 5).map((s) => `Record ${s.position}: ${s.reason}`).join(' ') + (skipped.length > 5 ? ` And ${skipped.length - 5} more.` : ''),
      did: 'We left them out of the story. They are marked in the list of filings.',
    });
  }
  return issues;
}

/* Every filing, exactly as it was supplied */

const FIELD_NAMES = {
  capital_inr: 'Capital (₹)', raised_inr: 'Raised (₹)', amount_inr: 'Amount (₹)', unit: 'Unit', revenue: 'Revenue', profit: 'Profit',
  directors: 'Directors', shareholders: 'Shareholders', shares: 'Shares', lender: 'Lender', name: 'Name', note: 'Note',
};

function listFilings(filings, skipped) {
  const reasons = new Map(skipped.map((s) => [s.position, s.reason]));
  return filings.map((record, index) => {
    const isRecord = record !== null && typeof record === 'object' && !Array.isArray(record);
    const { id, form, filed, financial_year: year, ...rest } = isRecord ? record : {};
    const text = (value) => (value === null || value === undefined || value === '' ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value));
    return {
      id: text(id) || `Record ${index + 1}`, form: text(form) || 'Unknown', filed: text(filed) || 'No date', year: text(year),
      details: Object.entries(rest).filter(([, value]) => text(value) !== '').map(([key, value]) => ({
        name: FIELD_NAMES[key] ?? key, value: Array.isArray(value) ? value.map(text).join(', ') : text(value),
      })),
      skipped: reasons.get(index + 1) ?? (filingType(form) ? '' : 'We don’t recognise this filing type.'),
    };
  });
}
