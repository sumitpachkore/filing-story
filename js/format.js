import { SETTINGS } from './settings.js';
import { last } from './helpers.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

const number = (value, digits) => Math.abs(value).toLocaleString('en-IN', { maximumFractionDigits: digits });
const minus = (value) => (value < 0 ? '−' : '');

export const lakhs = (value) => `${minus(value)}₹${number(value, 2)} lakh`;

// For text: crores from ₹1 crore up, lakhs below. Charts use lakhs() and bare() instead.
export const money = (value) => (Math.abs(value) >= SETTINGS.croresFromLakhs
  ? `${minus(value)}₹${number(value / 100, 2)} crore`
  : lakhs(value));

// Chart labels: no unit, because the chart title states it.
export const bare = (value) => `${minus(value)}${number(value, Math.abs(value) < 100 ? 1 : 0)}`;

export const date = (iso) => {
  const [year, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
};

// 2019 -> "2019-20"
export const yearName = (start) => `${start}-${String((start + 1) % 100).padStart(2, '0')}`;

// Indian financial years run from April to March.
export const yearOfDate = (iso) => {
  const [year, month] = iso.split('-').map(Number);
  return month >= 4 ? year : year - 1;
};

export const list = (items) => (items.length < 2
  ? items.join('')
  : `${items.slice(0, -1).join(', ')} and ${last(items)}`);

export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// [2018, 2019, 2020, 2023] -> "2018-19 to 2020-21 and 2023-24"
export const yearRanges = (starts) => {
  const runs = [];
  for (const year of [...starts].sort((a, b) => a - b)) {
    const run = last(runs);
    if (run && last(run) === year - 1) run.push(year);
    else runs.push([year]);
  }
  return list(runs.map((run) => (run.length < 3
    ? list(run.map(yearName))
    : `${yearName(run[0])} to ${yearName(last(run))}`)));
};
