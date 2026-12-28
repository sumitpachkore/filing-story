// Step 4: turn cleaned filings into words. Everything here comes from the data.
// Say what the filings show and when. Never say why: filings don't prove causes.
import { SETTINGS } from './settings.js';
import * as format from './format.js';
import { sorted } from './helpers.js';

const { lakhs, yearName, yearOfDate, yearRanges, list, count } = format;
const day = format.date;
const result = (profit) => (profit < 0 ? 'loss' : 'profit');
const isReading = (account) => account.readAs !== account.unit;
const readingMark = (account) => (isReading(account) ? ' (our reading)' : '');
const unique = (items) => [...new Set(items)];
const MANY = 4; // more years than this are counted, not listed, in the opening
const share = (value) => Math.round(Math.abs(value) * 100);

export function buildStory(cleaned, { company, note, filings, skipped }) {
  const years = buildYears(cleaned);
  const issues = buildIssues(cleaned, skipped);
  return {
    company, note, years, issues,
    ...buildOpening(cleaned),
    chart: buildChart(cleaned),
    filings: listFilings(filings, skipped),
  };
}

/* The opening: headline, summary and latest figures */

function buildOpening({ accounts, missingAccounts }) {
  if (!accounts.length) {
    return { headline: 'These filings contain no usable accounts', summary: ['Revenue and profit can’t be shown, but the other events are listed below.'], latest: null };
  }
  const first = accounts[0];
  const last = accounts[accounts.length - 1];
  const amount = (account) => format.headline(account.revenue);

  let headline = `Revenue was ${amount(last)} in ${yearName(last.year)}`;
  if (first !== last) {
    const verb = last.revenue > first.revenue ? 'grew' : last.revenue < first.revenue ? 'fell' : 'stayed level';
    headline = verb === 'stayed level'
      ? `Revenue was ${amount(last)} in both ${yearName(first.year)} and ${yearName(last.year)}`
      : `Revenue ${verb} from ${amount(first)} to ${amount(last)} in ${count(last.year - first.year, 'year')}`;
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
  if (accounts.length > 1 && falls.length) {
    summary.push(falls.length === 1 ? `In the years with accounts, revenue fell once, in ${yearName(falls[0])}.`
      : `In the years with accounts, revenue fell ${falls.length > MANY ? `${falls.length} times` : `in ${yearRanges(falls)}`}.`);
  }
  if (missingAccounts.length) summary.push(`Accounts for ${yearRanges(missingAccounts)} are not in this file.`);

  const previous = accounts[accounts.length - 2];
  return {
    headline, summary,
    latest: {
      year: yearName(last.year),
      figures: [
        { label: 'Revenue', value: format.headline(last.revenue), note: compareRevenue(last, previous) },
        {
          label: last.profit < 0 ? 'Loss' : 'Profit', value: format.headline(Math.abs(last.profit)),
          note: previous ? `${lakhs(Math.abs(previous.profit))} ${result(previous.profit)} in ${yearName(previous.year)}${readingMark(previous)}` : '',
        },
      ],
      warning: last.scaleWarning ? 'This year looks out of line with the year before. Check the original filing.' : '',
    },
  };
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
  const { accounts, filings, findings, unreadableYears, missingReturns } = cleaned;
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
    years.push({
      name: yearName(year),
      title,
      figures: account ? {
        revenue: lakhs(account.revenue), profit: lakhs(Math.abs(account.profit)), profitLabel: account.profit < 0 ? 'Loss' : 'Profit',
        change: saidInTitle ? '' : compareRevenue(account, previous),
        source: `${account.id}${account.filed ? `, filed ${day(account.filed)}` : ''}`,
      } : null,
      notes: account ? accountNotes(account, incorporated) : [],
      events: inYear.map((f) => ({ text: eventText(f), source: `${f.id}, filed ${day(f.filed)}`, warning: loanWarning(f, findings) })),
      shareholders: annualReturn ? shareholderText(annualReturn, returns) : null,
      returnMissing: missingReturns.includes(year),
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
  if (!previous) return `The first accounts show a ${result(account.profit)}`;
  const direction = account.revenue < previous.revenue ? 'fell' : account.revenue > previous.revenue ? 'grew' : 'was level';
  if (loss) return `Revenue ${direction}, with a loss for the year`;
  if (previous.profit < 0) {
    const earlierProfit = accounts.some((a) => a.year < account.year && a.profit > 0);
    return earlierProfit ? `In profit, after a loss in ${yearName(previous.year)}` : 'The first profit in these accounts';
  }
  const passed = [10000, 1000, 100].find((mark) => previous.revenue < mark && account.revenue >= mark);
  if (passed) return `Revenue passed ₹${(passed / 100).toLocaleString('en-IN')} crore`;
  if (direction === 'was level' || previous.revenue <= 0) return `Revenue ${direction}`;
  return `Revenue ${direction} ${share(account.revenue / previous.revenue - 1)}%${isReading(account) ? ', on our reading' : ''}`;
}

function accountNotes(account, incorporated) {
  const notes = [];
  if (isReading(account)) {
    notes.push({ tag: 'Our reading', text: `Filed as ${account.raw.revenue} ${account.unit} revenue and ${account.raw.profit} ${account.unit} profit. We read both as ${account.readAs}.` });
  }
  if (account.scaleWarning) notes.push({ tag: 'Check this', text: 'Revenue looks far out of line with the nearest years. We left it as filed.' });
  for (const old of account.replaced ?? []) {
    notes.push({ tag: 'Revised', text: `An earlier version (${old.id}) showed ${lakhs(old.revenue)} revenue and a ${lakhs(Math.abs(old.profit))} ${result(old.profit)}.` });
  }
  if (account.late) notes.push({ tag: 'Filed late', text: 'These accounts were filed after 31 December, later than is usual.' });
  if (incorporated && yearOfDate(incorporated) === account.year) {
    notes.push({ tag: 'Part of a year', text: `The company was incorporated on or before ${day(incorporated)}, so its first year may be shorter than the others.` });
  }
  return notes;
}

function eventText({ form, raw, amount }) {
  const money = amount === undefined ? 'an amount not given' : lakhs(amount);
  const lender = raw.lender ?? 'an unnamed lender';
  const directors = Array.isArray(raw.directors) ? raw.directors.filter((d) => typeof d === 'string') : [];
  switch (form) {
    case 'Incorporation':
      return `The company was incorporated${amount === undefined ? '' : ` with ${money} of capital`}.${directors.length ? ` ${directors.length === 1 ? 'Director' : 'Directors'}: ${list(directors)}.` : ''}`;
    case 'Share allotment':
      return `${Number.isFinite(raw.shares) ? `${raw.shares.toLocaleString('en-IN')} shares` : 'Shares'} were allotted, raising ${money}.`;
    case 'Loan registered': return `A loan from ${lender} was registered, for ${money}.`;
    case 'Loan repaid': return `A loan from ${lender} was recorded as repaid, for ${money}.`;
    case 'Director left': return `${raw.name ?? 'An unnamed director'} left as a director.`;
    case 'Director joined': return `${raw.name ?? 'An unnamed director'} joined as a director.`;
    default: return `${form} filed.`;
  }
}

function loanWarning(filing, findings) {
  const order = findings.find((f) => f.type === 'loan-order' && f.ids.includes(filing.id));
  if (!order) return '';
  return filing.id === order.repaid.id
    ? `This is dated before the only matching loan was registered, on ${day(order.loan.filed)}.`
    : `A matching repayment is dated earlier, on ${day(order.repaid.filed)}. This file doesn’t settle whether this loan was repaid.`;
}

function shareholderText(annualReturn, returns) {
  const now = annualReturn.raw.shareholders;
  if (!Number.isFinite(now)) return null;
  const previous = returns[returns.indexOf(annualReturn) - 1];
  const before = previous?.raw.shareholders;
  const change = Number.isFinite(before) && before !== now
    ? `, ${now > before ? 'up' : 'down'} from ${before} in ${yearName(previous.year)}${previous.year < annualReturn.year - 1 ? '. The annual returns in between are not in this file' : ''}`
    : '';
  return { text: `${count(now, 'shareholder')}${change}.`, changed: change !== '' };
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

const WORDS = {
  'unit-reading': (f) => ({
    status: 'Our reading',
    title: `${yearName(f.years[0])} accounts seem to use the wrong unit`,
    found: `Revenue is filed as ${f.account.raw.revenue} ${f.account.unit}, at least ${SETTINGS.outlierTimes} times away from both ${list(f.compared.map(yearName))}.`,
    did: `We read the figures as ${f.account.readAs}, which puts revenue at ${lakhs(f.account.revenue)}. The filings don’t prove this, so it is labelled wherever it appears.`,
  }),
  'mixed-units': (f) => ({
    status: 'Converted',
    title: `The accounts mix ${list(f.groups.map((g) => g.unit))}`,
    found: `${f.groups.map((g) => `${g.unit[0].toUpperCase()}${g.unit.slice(1)}: ${list(g.ids)}`).join('. ')}. Compared as written, the numbers would tell the wrong story.`,
    did: `We converted every amount to lakhs.${f.rupeeIds.length ? ` Amounts in ${list(f.rupeeIds)} have no stated scale, so we read them as whole rupees.` : ''}`,
  }),
  'missing-accounts': (f) => ({
    status: 'Gap',
    title: `Accounts for ${yearRanges(f.years)} are not in this file`,
    found: 'The file doesn’t show whether they were filed.',
    did: 'We left a gap and did not estimate any figures.',
  }),
  'loan-order': (f) => ({
    status: 'Not settled',
    title: 'A loan is repaid before it is registered',
    found: `${f.repaid.id} records ${lakhs(f.repaid.amount ?? 0)} repaid to ${f.repaid.raw.lender ?? 'the lender'} on ${day(f.repaid.filed)}. The matching loan, ${f.loan.id}, was registered on ${day(f.loan.filed)}.`,
    did: 'We show both dates as filed. One date may be wrong, or these may be two different loans. This file doesn’t settle whether the registered loan was repaid.',
  }),
  'loan-unmatched': (f) => ({
    status: 'Not settled', title: 'A loan repayment has no matching loan',
    found: `${f.repaid.id} records a repayment, but no loan with the same lender and amount is in this file.`,
    did: 'We show the repayment as filed.',
  }),
  revised: (f) => ({
    status: 'Corrected', title: `${yearName(f.years[0])} accounts were filed more than once`,
    found: `${f.used.id} is marked “Revised”. Revenue is ${lakhs(f.used.revenue)}, first filed as ${lakhs(f.first.revenue)}. The ${result(f.used.profit)} is ${lakhs(Math.abs(f.used.profit))}, first filed as a ${lakhs(Math.abs(f.first.profit))} ${result(f.first.profit)}.`,
    did: 'We use the revised accounts and mention the first version in that year.',
  }),
  'several-accounts': (f) => ({
    status: 'Our reading', title: `${yearName(f.years[0])} has more than one set of accounts`,
    found: `${list(f.ids)} cover the same year, and none is marked “Revised”.`,
    did: `We use ${f.used.id}, the last one filed.`,
  }),
  'scale-edge': (f) => ({
    status: 'Check this', title: `${yearName(f.years[0])} revenue looks out of line`,
    found: `Revenue of ${lakhs(f.account.revenue)} is far from ${yearName(f.compared[0])}, the only neighbouring year with accounts.`,
    did: 'We left it as filed. One neighbouring year isn’t enough evidence to change it.',
  }),
  'scale-unexplained': (f) => ({
    status: 'Check this', title: `${yearName(f.years[0])} revenue looks out of line`,
    found: `Revenue of ${lakhs(f.account.revenue)} is far from both ${list(f.compared.map(yearName))}.`,
    did: 'We left it as filed, because reading it in another unit doesn’t clearly explain it.',
  }),
  'unknown-unit': (f) => ({
    status: 'Not used', title: `${yearName(f.years[0])} accounts use a unit we don’t know`,
    found: `${f.ids[0]} gives its unit as “${f.unit ?? 'nothing'}”. We can read rupees, lakhs and crores.`,
    did: 'We left these figures out.',
  }),
  duplicate: (f) => ({
    status: 'Corrected', title: `${f.ids[0]} appears ${f.copies === 2 ? 'twice' : `${f.copies} times`}`,
    found: 'The copies have the same ID and the same content.', did: 'We counted it once.',
  }),
  'id-conflict': (f) => ({
    status: 'Check this', title: `${f.ids[0]} is used for different filings`,
    found: `${f.versions} filings share this ID but have different content.`, did: 'We kept them all.',
  }),
  'missing-returns': (f) => ({
    status: 'Gap',
    title: `${count(f.years.length, 'annual return')} ${f.years.length === 1 ? 'is' : 'are'} not in this file`,
    found: `The gaps are ${yearRanges(f.years)}. The file doesn’t show whether they were filed.`,
    did: `We marked them in each year.${f.notYetDue.length ? ` ${yearRanges(f.notYetDue)} is not counted, because it may not have been due when the file ends.` : ''}`,
  }),
  'late-accounts': (f) => ({
    status: 'Worth knowing', title: `${yearName(f.years[0])} accounts were filed later than usual`,
    found: `${f.ids[0]} was filed on ${day(f.filed)}. Accounts are usually filed by the end of October.`,
    did: 'We mention it, but the file doesn’t show which deadline applied.',
  }),
  'date-format': (f) => ({
    status: f.unsure ? 'Our reading' : 'Corrected', title: `${f.ids[0]} has a date in a different format`,
    found: `Its date is written ${f.original}. The standard format in these files is year, month, day.`,
    did: `We read it as ${day(f.used)}.`,
  }),
  'bad-date': (f) => ({
    status: 'Check this', title: `${f.ids[0]} has no usable filing date`,
    found: f.original ? `Its date is written “${f.original}”.` : 'Its date is missing.',
    did: f.years.length
      ? `It states its financial year, ${yearName(f.years[0])}, so we still use it there.`
      : 'We can’t place it in a year. It is still in the list of filings.',
  }),
};
const ORDER = Object.keys(WORDS); // the most important kinds come first

function buildIssues({ findings, corrections }, skipped) {
  const issues = sorted(findings, (a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type))
    .map((finding) => ({
      ...WORDS[finding.type](finding),
      type: finding.type,
      ids: finding.ids,
      corrections: corrections.filter((c) => c.type === finding.type && (finding.type === 'mixed-units' || finding.ids.includes(c.id))),
    }));
  if (skipped.length) {
    issues.unshift({
      type: 'skipped', status: 'Not used', ids: [], corrections: [],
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
      skipped: reasons.get(index + 1) ?? '',
    };
  });
}
