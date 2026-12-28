// Step 1: get the text and turn it into data. Never decides what the data means.
import { SETTINGS } from './settings.js';

const fail = (title, detail) => ({ ok: false, title, detail });

export function parse(text) {
  if (!text.trim()) return fail('This file is empty', 'There is nothing in it to read.');
  try {
    return { ok: true, raw: JSON.parse(text.replace(/^\uFEFF/, '')), text };
  } catch {
    return fail('This file can’t be read', 'It isn’t valid JSON. It may be cut off, or saved in another format.');
  }
}

export async function loadUrl(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) return fail('The filings didn’t load', `The site answered with error ${response.status}. Reload the page to try again.`);
    return parse(await response.text());
  } catch {
    return fail('The filings didn’t load', 'Check your connection, then reload the page.');
  }
}

export async function loadFile(file) {
  if (file.size > SETTINGS.maxFileBytes) return fail('This file is too large', 'Choose a JSON file smaller than 5 MB.');
  try {
    return parse(await file.text());
  } catch {
    return fail('This file can’t be opened', 'Try choosing it again.');
  }
}
