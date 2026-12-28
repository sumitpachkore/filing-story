# A company's story, from its filings

A web page that turns one made-up company's yearly filings into a short story: what happened each year, how revenue and profit changed, and which problems were hiding in the data.

It uses plain HTML, CSS and JavaScript. There is no backend, no build step and nothing to install.

## Run it

The page needs a small local server; opening `index.html` by double-clicking won't work.

```
python -m http.server 8000
```

Then open http://localhost:8000. To run the tests, use Node 22 or later:

```
npm test
```

## How it works

| Step | File | What it does |
|---|---|---|
| 1. Load | `js/load.js` | Gets the JSON from the site or from a file the visitor picks |
| 2. Check | `js/check.js` | Stops on unusable files, sets bad records aside with a reason, and matches filing types |
| 3. Clean | `js/clean.js` | Applies eight general rules and records every correction |
| 4. Build the story | `js/story.js` | Turns the clean data into headlines, years and explanations |
| 5. Display | `js/view.js`, `js/chart.js` | Puts the story on the page and draws the charts |

`js/main.js` runs the steps in order. `js/format.js` and `js/helpers.js` hold small shared functions. Only step 5 touches the page.

## The cleaning rules

Capital letters and extra spaces in filing types are ignored. A type that still isn't recognised, such as "Acounts", is never guessed at: the filing stays in the list as written, isn't used in the story, and is reported under "What we found". The known types are listed in `js/settings.js`.

1. Dates written day first are converted to one format.
2. Filings with the same ID and the same content count once.
3. All amounts are converted to one unit, so they can be compared. The page then shows ₹1 crore or more in crores and smaller amounts in lakhs; the revenue chart is in crores and the profit chart in lakhs.
4. Revised accounts replace the first version, which is still mentioned.
5. If a year's revenue is at least 20 times away from both nearest years with accounts, and exactly one other unit brings it close to both, it is read in that unit and labelled "our reading". The first and last years are only warned about.
6. A loan repaid before it was registered is reported, and neither date is changed.
7. Missing filings are described as "not in this file". An annual return that may not have been due when the data ends is not counted.
8. Accounts filed after 31 December are mentioned as late, but not called a breach.

No rule mentions a filing ID. Every correction keeps the original value, the value used, the reason, and whether it is certain or our reading. `filings.json` is never edited. The reasoning is in [DECISIONS.md](DECISIONS.md).

## Changing things

| To change | Edit |
|---|---|
| Limits, such as "20 times" or how many years show | `js/settings.js` |
| Wording | `js/story.js`, or `index.html` for section headings |
| Colours and spacing | The top of `css/style.css` |
| A cleaning rule | Its function in `js/clean.js`, and its test in `tests/clean.test.js` |
| The order of sections | `index.html` |

## Difficult input

"Test this page with another file", at the bottom of the page, opens an empty file, a broken file, a file with some bad records and a 75-year history. A file you open yourself stays in your browser.
