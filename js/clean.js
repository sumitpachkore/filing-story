// Step 3: apply general rules to the filings.
// Each rule may change filings, but must record what it changed and why:
//   corrections: { type, id, field, original, used, reason, certainty, kind }
//   findings:    { type, ids, years, ...facts } - story.js puts these into words
// No rule may mention a particular filing ID.
import { SETTINGS, LAKHS_PER_UNIT } from './settings.js';
import { filingType, yearStart } from './check.js';
import { yearOfDate } from './format.js';
import { groupBy, last, sorted } from './helpers.js';

const MONEY_FIELDS = ['capital_inr', 'raised_inr', 'amount_inr'];
const CERTAIN = 'certain';
const OUR_READING = 'our reading';

const tidy = (value) => Math.round(value * 10000) / 10000; // hides 637.9999999
const unique = (items) => [...new Set(items)];
const sameText = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
const timesApart = (a, b) => Math.max(a / b, b / a);

export function clean(records, { skipped = [], today = new Date().toISOString().slice(0, 10) } = {}) {
  const all = records.map((raw) => ({ raw, id: raw.id, form: filingType(raw.form), year: yearStart(raw.financial_year) }));
  const state = {
    filings: all.filter((f) => f.form),
    unrecognised: all.filter((f) => !f.form), // no rule uses these, because we don't know what they are
    corrections: [],
    findings: [],
    accounts: [],
    unreadableYears: skipped
      .filter(({ record }) => filingType(record?.form) === 'Accounts')
      .map(({ record }) => yearStart(record.financial_year))
      .filter((year) => year !== null),
  };

  if (state.unrecognised.length) {
    state.findings.push({ type: 'unknown-type', ids: state.unrecognised.map((f) => f.id), years: [], filings: state.unrecognised });
  }
  fixDates(state, today);
  removeDuplicates(state);
  convertUnits(state);
  chooseRevisedAccounts(state);
  checkScale(state);
  checkLoanOrder(state);
  findMissingFilings(state);
  findLateAccounts(state);
  return state;
}

// Rule 1: DD/MM/YYYY becomes YYYY-MM-DD.
function fixDates(state, today) {
  const real = (y, m, d) => {
    const iso = `${y}-${m}-${d}`;
    const parsed = new Date(`${iso}T00:00:00Z`);
    const exists = !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso;
    return exists && iso >= '1850-01-01' && iso <= today ? iso : null;
  };
  for (const filing of state.filings) {
    const original = String(filing.raw.filed ?? '');
    const standard = /^(\d{4})-(\d{2})-(\d{2})$/.exec(original);
    const dayFirst = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(original);
    filing.filed = null;
    if (standard) filing.filed = real(standard[1], standard[2], standard[3]);
    if (dayFirst) {
      const [day, month] = [dayFirst[1].padStart(2, '0'), dayFirst[2].padStart(2, '0')];
      filing.filed = real(dayFirst[3], month, day);
      if (filing.filed) {
        const couldBeMonthFirst = Number(day) <= 12 && day !== month;
        state.corrections.push({
          type: 'date-format', id: filing.id, field: 'filed', original, used: filing.filed, kind: 'correction',
          reason: 'The date was written day first. Every date now uses the same format.',
          certainty: couldBeMonthFirst ? OUR_READING : CERTAIN,
        });
        state.findings.push({ type: 'date-format', ids: [filing.id], years: [], original, used: filing.filed, unsure: couldBeMonthFirst });
      }
    }
    if (!filing.filed) state.findings.push({ type: 'bad-date', ids: [filing.id], years: years(filing), original });
  }
}

// Rule 2: the same ID with the same content is one filing.
function removeDuplicates(state) {
  const content = (filing) => JSON.stringify(
    Object.entries({ ...filing.raw, form: filing.form, filed: filing.filed ?? filing.raw.filed }).sort(([a], [b]) => (a < b ? -1 : 1)),
  );
  const groups = groupBy(state.filings, (filing) => filing.id);
  state.filings = [];
  for (const [id, group] of groups) {
    const versions = groupBy(group, content);
    for (const copies of versions.values()) {
      state.filings.push(copies[0]);
      if (copies.length === 1) continue;
      state.corrections.push({
        type: 'duplicate', id, field: 'record', original: `${copies.length} copies`, used: '1 copy', kind: 'correction',
        reason: 'The copies have the same ID and the same content.', certainty: CERTAIN,
      });
      state.findings.push({ type: 'duplicate', ids: [id], years: years(copies[0]), copies: copies.length });
    }
    if (versions.size > 1) state.findings.push({ type: 'id-conflict', ids: [id], years: [], versions: versions.size });
  }
}
const years = (filing) => (filing.year === null ? [] : [filing.year]);

// Rule 3: every amount is held in lakhs while we compare. How it is shown is decided later.
function convertUnits(state) {
  const unitsSeen = new Map();
  const convert = (filing, field, value, unit) => {
    const result = tidy(value * LAKHS_PER_UNIT[unit]);
    if (unit !== 'lakhs') {
      state.corrections.push({
        type: 'mixed-units', id: filing.id, field, original: `${value} ${unit}`, used: `${result} lakhs`, kind: 'conversion',
        reason: 'Converted so that every amount can be compared. The amount itself is unchanged.', certainty: CERTAIN,
      });
    }
    return result;
  };

  for (const filing of state.filings) {
    if (filing.form === 'Accounts') {
      const unit = readUnit(filing.raw.unit);
      if (!unit) {
        state.findings.push({ type: 'unknown-unit', ids: [filing.id], years: years(filing), unit: filing.raw.unit });
        state.unreadableYears.push(filing.year);
        continue;
      }
      unitsSeen.set(unit, [...(unitsSeen.get(unit) ?? []), filing]);
      state.accounts.push({
        ...filing, unit, readAs: unit,
        revenue: convert(filing, 'revenue', filing.raw.revenue, unit),
        profit: convert(filing, 'profit', filing.raw.profit, unit),
      });
    } else {
      // These fields have no unit. Their "_inr" ending is read as whole rupees.
      for (const field of MONEY_FIELDS) {
        if (Number.isFinite(filing.raw[field])) filing.amount = convert(filing, field, filing.raw[field], 'rupees');
      }
    }
  }
  if (unitsSeen.size > 1) {
    const groups = [...unitsSeen].map(([unit, filings]) => ({ unit, ids: filings.map((f) => f.id) }));
    state.findings.push({
      type: 'mixed-units', groups, years: [],
      ids: groups.filter((g) => g.unit !== 'lakhs').flatMap((g) => g.ids),
      rupeeIds: state.filings.filter((f) => f.amount !== undefined).map((f) => f.id),
    });
  }
}
function readUnit(value) {
  const name = String(value ?? '').trim().toLowerCase();
  return Object.keys(LAKHS_PER_UNIT).find((unit) => unit === name || unit === `${name}s`) ?? null;
}

// Rule 4: one set of accounts per year. "Revised" wins, then the latest filed.
function chooseRevisedAccounts(state) {
  const byYear = groupBy(state.accounts, (a) => a.year);
  state.accounts = [...byYear.values()].map((versions) => {
    if (versions.length === 1) return versions[0];
    const inOrder = sorted(versions, (a, b) => (a.filed ?? '').localeCompare(b.filed ?? ''));
    const revised = inOrder.filter((a) => /\brevised\b/i.test(a.raw.note ?? ''));
    const used = last(revised.length ? revised : inOrder);
    const others = inOrder.filter((a) => a !== used);
    for (const other of others) {
      for (const field of ['revenue', 'profit']) {
        if (other[field] === used[field]) continue;
        state.corrections.push({
          type: revised.length ? 'revised' : 'several-accounts', id: other.id, field, original: `${other[field]} lakhs`, used: `${used[field]} lakhs (${used.id})`, kind: 'correction',
          reason: revised.length ? `${used.id} is marked “Revised”, so it replaces this version.` : `${used.id} was filed later. Neither is marked “Revised”.`,
          certainty: revised.length ? CERTAIN : OUR_READING,
        });
      }
    }
    state.findings.push({
      type: revised.length ? 'revised' : 'several-accounts', years: [used.year],
      ids: [...others.map((a) => a.id), used.id], used, first: others[0],
    });
    return { ...used, replaced: others };
  }).sort((a, b) => a.year - b.year);
}

// Rule 5: a year far off BOTH nearest years with accounts was probably filed in another unit.
// The first and last years have one neighbour, so they are only ever warned about.
function checkScale(state) {
  const { outlierTimes, fitTimes } = SETTINGS;
  const comparable = state.accounts.filter((a) => a.revenue > 0);
  const farOff = (value, neighbours) => neighbours.every((n) => value >= n * outlierTimes)
    || neighbours.every((n) => value * outlierTimes <= n);
  const neighboursOf = (i) => [comparable[i - 1], comparable[i + 1]].filter(Boolean);

  // Decide every change from the filed numbers first, then apply them together.
  const changes = [];
  comparable.forEach((account, i) => {
    const neighbours = neighboursOf(i);
    const revenues = neighbours.map((n) => n.revenue);
    if (neighbours.length < 2 || !farOff(account.revenue, revenues)) return;
    const fits = Object.keys(LAKHS_PER_UNIT).filter((unit) => unit !== account.unit
      && revenues.every((r) => timesApart(account.raw.revenue * LAKHS_PER_UNIT[unit], r) <= fitTimes));
    if (fits.length === 1) changes.push({ account, unit: fits[0], neighbours });
  });
  for (const { account, unit, neighbours } of changes) {
    const compared = neighbours.map((n) => n.year);
    for (const field of ['revenue', 'profit']) {
      account[field] = tidy(account.raw[field] * LAKHS_PER_UNIT[unit]);
      state.corrections.push({
        type: 'unit-reading', id: account.id, field, kind: 'correction', certainty: OUR_READING,
        original: `${account.raw[field]} ${account.unit}`, used: `${account.raw[field]} ${unit} (${account[field]} lakhs)`,
        reason: `As filed, revenue is at least ${outlierTimes} times away from both nearest years with accounts. Read as ${unit}, it is close to both.`,
      });
    }
    account.readAs = unit;
    state.findings.push({ type: 'unit-reading', ids: [account.id], years: [account.year], account, compared });
  }

  // Anything still far off is reported, not changed.
  comparable.forEach((account, i) => {
    const neighbours = neighboursOf(i);
    if (!neighbours.length || !farOff(account.revenue, neighbours.map((n) => n.revenue))) return;
    account.scaleWarning = true;
    state.findings.push({
      type: neighbours.length === 1 ? 'scale-edge' : 'scale-unexplained',
      ids: [account.id], years: [account.year], account, compared: neighbours.map((n) => n.year),
    });
  });
}

// Rule 6: a repayment dated before its matching loan is reported, never moved.
function checkLoanOrder(state) {
  const dated = state.filings.filter((f) => f.filed).sort((a, b) => a.filed.localeCompare(b.filed));
  const free = new Set(dated.filter((f) => f.form === 'Loan registered'));
  for (const repaid of dated.filter((f) => f.form === 'Loan repaid')) {
    const matches = [...free].filter((loan) => sameText(loan.raw.lender, repaid.raw.lender) && loan.amount === repaid.amount);
    const loan = matches.find((m) => m.filed <= repaid.filed) ?? matches[0];
    if (!loan) {
      state.findings.push({ type: 'loan-unmatched', ids: [repaid.id], years: [], repaid });
      continue;
    }
    free.delete(loan);
    if (loan.filed > repaid.filed) state.findings.push({ type: 'loan-order', ids: [loan.id, repaid.id], years: [], loan, repaid });
  }
}

// Rule 7: which yearly filings are absent, counting only those due before the data ends.
function findMissingFilings(state) {
  const dates = state.filings.map((f) => f.filed).filter(Boolean).sort();
  const yearly = state.filings.filter((f) => f.form === 'Accounts' || f.form === 'Annual return');
  state.dataEnd = last(dates) ?? null;
  state.missingAccounts = [];
  state.missingReturns = [];
  state.returnsNotYetDue = [];
  if (!yearly.length) return;

  const present = (form) => new Set(yearly.filter((f) => f.form === form).map((f) => f.year));
  const accounts = new Set([...present('Accounts'), ...state.unreadableYears]);
  const returns = present('Annual return');
  const first = Math.min(...yearly.map((f) => f.year));
  const lastPresent = Math.max(...yearly.map((f) => f.year));
  // The last year that had ended by the time the data stops.
  const lastEnded = state.dataEnd ? yearOfDate(state.dataEnd) - 1 : lastPresent;
  const due = (year, monthDay) => state.dataEnd && state.dataEnd >= `${year + 1}-${monthDay}`;

  for (let year = first; year <= Math.max(lastPresent, lastEnded); year += 1) {
    if (!accounts.has(year) && (year < lastPresent || due(year, SETTINGS.accountsDueBy))) state.missingAccounts.push(year);
    if (!returns.has(year)) {
      (due(year, SETTINGS.annualReturnDueBy) ? state.missingReturns : state.returnsNotYetDue).push(year);
    }
  }
  if (state.missingAccounts.length) state.findings.push({ type: 'missing-accounts', ids: [], years: state.missingAccounts });
  if (state.missingReturns.length) {
    state.findings.push({ type: 'missing-returns', ids: [], years: state.missingReturns, notYetDue: state.returnsNotYetDue });
  }
}

// Rule 8: accounts first filed after 31 December are later than usual. Not called a breach.
function findLateAccounts(state) {
  for (const account of state.accounts) {
    const filed = [account, ...(account.replaced ?? [])].filter((a) => a.filed).sort((a, b) => a.filed.localeCompare(b.filed));
    if (filed.length && filed[0].filed > `${account.year + 1}-${SETTINGS.lateAfter}`) {
      account.late = true;
      state.findings.push({ type: 'late-accounts', ids: [filed[0].id], years: [account.year], filed: filed[0].filed });
    }
  }
}
