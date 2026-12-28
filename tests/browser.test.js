import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the page avoids recent features that would crash older browsers', () => {
  const recent = /\bgroupBy\(.*Map|(Map|Object)\.groupBy|\.toSorted\(|\.toReversed\(|\.toSpliced\(|\.with\(|\.at\(|Object\.hasOwn\(|\.replaceAll\(|\.findLast|structuredClone\(/;
  for (const file of readdirSync(new URL('../js/', import.meta.url))) {
    const code = read(`js/${file}`).replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(code, recent, file);
  }
  assert.doesNotMatch(read('css/style.css'), /:has\(|:is\(/);
});
