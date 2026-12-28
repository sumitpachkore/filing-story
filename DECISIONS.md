# Decisions

How the page handles the data in `filings.json`. The source file itself is never changed.

| # | Topic | Decision | Reason |
|---|---|---|---|
| 1 | Units | In the text, show amounts of ₹1 crore or more in crores and smaller ones in lakhs. Show the revenue chart in crores and the profit chart in lakhs, each with its unit in the title. The list of changes stays in lakhs. | We first drew both charts in lakhs, but then the chart said 1,125 where the text said ₹11.25 crore. Profit stays in lakhs because most years are below ₹1 crore. |
| 2 | S1239 (2023-24 accounts) | Read as crores, label it as our reading, and show the original value. | 8.91 lakhs would mean a 99% fall and then a 126-fold rise; crores fits the years on either side, but the file doesn't prove it. |
| 3 | S1081 (2018-19 accounts) | Count once. | Both copies have the same ID and figures; only the date format differs. |
| 4 | 2021-22 accounts (S1166, S1171) | Use the revised accounts (S1171) and mention the first version (S1166). | S1171 is marked "Revised", and readers should know the figures changed. |
| 5 | 2020-21 accounts | Show a gap, never an estimate. | There are no accounts for that year in the file, and an estimate could be mistaken for a filed figure. |
| 6 | Loan (S1102, S1190) | Show both dates as filed, with a warning. | The repayment is dated before the loan was registered; it may be a wrong date or a different loan, and the file can't settle which. |
| 7 | Missing annual returns | Say "not in this file", not "never filed". | The file shows only that they are absent here, not whether the company filed them. |
| 8 | Late 2019-20 accounts (S1129) | Mention it, but don't call it a breach. | They were filed in January 2021, not the usual October, but the file doesn't give the deadline that applied. |
| 9 | Timeline | Accounts go under the year they describe, and other events under the April–March year of their filing date. | Accounts are filed after the year they cover, and other events have only a filing date. |
| 10 | Unit check (rule 5) | Compare each year with the nearest years that have accounts. If the first or last year looks wrong, warn but don't change it. | A year may sit beside a gap, and one neighbour alone isn't enough evidence for a correction. |
| 11 | Annual returns that may not have been due | Don't count one as missing if it may not have been due when the data ends. | The file stops on 30 October 2025, and earlier returns were filed in late November. |
| 12 | Mixed units | Show them as a main issue in "What we found". | Comparing the raw numbers would give a badly wrong story. |
| 13 | Story wording | Generate it from the data, and never state a cause the filings don't prove. | Filings show what happened and when, not why. |
| 14 | Opening | Tell it as growth, setback and recovery only when the figures have that shape; otherwise describe them plainly. | The same page must stay truthful for other data. |
| 15 | Filing types | Ignore capital letters and extra spaces. If a type still isn't recognised, don't guess: list it as written, leave it out of the story, and say so. | "ACCOUNTS" can only mean Accounts, but "Acounts" is a guess, and a wrong guess would put wrong figures in the story. |
