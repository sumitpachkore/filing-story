// Step 2: is this usable? Bad records are set aside with a reason, never guessed at.
import { FILING_TYPES } from './settings.js';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const isText = (value) => typeof value === 'string' && value.trim() !== '';

const fail = (title, detail) => ({ ok: false, title, detail });

// "2019-20" -> 2019. Anything else -> null.
export function yearStart(value) {
  const match = /^(\d{4})-(\d{2})$/.exec(value ?? '');
  if (!match) return null;
  const start = Number(match[1]);
  const plausible = start >= 1850 && start <= new Date().getFullYear();
  return plausible && (start + 1) % 100 === Number(match[2]) ? start : null;
}

// " ACCOUNTS " -> "Accounts". A type we don't know, such as "Acounts" -> null, never a guess.
export function filingType(value) {
  const plain = (text) => String(text ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  return FILING_TYPES.find((type) => plain(type) === plain(value)) ?? null;
}

function problemWith(record) {
  if (!isObject(record)) return 'It isn’t a filing record.';
  if (!isText(record.id)) return 'It has no filing ID.';
  if (!isText(record.form)) return 'It doesn’t say what type of filing it is.';
  const type = filingType(record.form); // an unknown type passes: clean.js sets it aside and reports it
  if (type === 'Accounts') {
    if (yearStart(record.financial_year) === null) return 'Its financial year is missing or unreadable.';
    if (!isNumber(record.revenue)) return 'Its revenue isn’t a number.';
    if (!isNumber(record.profit)) return 'Its profit isn’t a number.';
    if (record.revenue < 0) return 'Its revenue is below zero.';
  }
  if (type === 'Annual return' && yearStart(record.financial_year) === null) {
    return 'Its financial year is missing or unreadable.';
  }
  return null;
}

export function check(raw) {
  if (!isObject(raw) || !Array.isArray(raw.filings)) {
    return fail('This isn’t a filings file', 'It should contain a list named “filings”.');
  }
  const company = isText(raw.company) ? raw.company.trim() : 'Unnamed company';
  if (raw.filings.length === 0) {
    return fail('No filings to show', `The file for ${company} has no filings in it.`);
  }

  const records = [];
  const skipped = [];
  raw.filings.forEach((record, index) => {
    const reason = problemWith(record);
    if (reason) skipped.push({ position: index + 1, record, reason });
    else records.push(record);
  });
  if (records.length === 0) {
    return fail('None of these filings can be used', `We checked ${raw.filings.length}. The first problem: ${skipped[0].reason}`);
  }
  return { ok: true, company, records, skipped };
}
