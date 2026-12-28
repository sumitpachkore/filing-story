// Limits and shared wording. Change these first when adjusting the page.
export const SETTINGS = {
  // Unit check: a year must be this many times off BOTH neighbours to look wrong...
  outlierTimes: 20,
  // ...and the new reading must land within this many times of both.
  fitTimes: 3,

  // Month and day, in the year after the financial year starts.
  lateAfter: '12-31',
  accountsDueBy: '10-30',
  annualReturnDueBy: '11-30',

  // Amounts in the text switch to crores from this many lakhs (100 lakhs = 1 crore).
  croresFromLakhs: 100,

  // How much to show before "Show more".
  yearsShown: 12,
  filingsShown: 25,
  issuesShown: 12,

  maxFileBytes: 5 * 1024 * 1024,
};

// Every filing type the page understands. Capital letters and extra spaces are ignored when matching.
export const FILING_TYPES = [
  'Accounts', 'Annual return', 'Incorporation', 'Share allotment',
  'Loan registered', 'Loan repaid', 'Director joined', 'Director left',
];

// How many lakhs one of each unit is worth.
export const LAKHS_PER_UNIT = { rupees: 1 / 100000, lakhs: 1, crores: 100 };

// The files a visitor can open from the page. Only these names are accepted.
export const SAMPLES = {
  empty: { file: 'samples/empty.json', label: 'No filings' },
  broken: { file: 'samples/broken.json', label: 'Broken file' },
  mixed: { file: 'samples/some-bad-records.json', label: 'Some bad records' },
  long: { file: 'samples/very-long.json', label: 'Very long history' },
};
