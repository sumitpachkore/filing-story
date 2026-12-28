// Runs the five steps in order: load, check, clean, build the story, display.
import { SAMPLES } from './settings.js';
import { loadUrl, loadFile } from './load.js';
import { check } from './check.js';
import { clean } from './clean.js';
import { buildStory } from './story.js';
import { showStory, showProblem, showSource, showSamples } from './view.js';

function tell(loaded) {
  try {
    if (!loaded.ok) return showProblem(loaded);
    const checked = check(loaded.raw);
    if (!checked.ok) return showProblem(checked);
    const cleaned = clean(checked.records, { skipped: checked.skipped });
    const story = buildStory(cleaned, { ...checked, filings: loaded.raw.filings });
    return showStory(story, loaded.text);
  } catch (error) {
    console.error(error);
    return showProblem({ title: 'We couldn’t tell this story', detail: 'Something in this file stopped the page from working. Try another file.' });
  }
}

async function start() {
  const wanted = new URLSearchParams(location.search).get('sample');
  const sample = Object.keys(SAMPLES).includes(wanted) ? SAMPLES[wanted] : null;
  showSamples(sample ? wanted : null);
  showSource(sample?.label);
  tell(await loadUrl(sample?.file ?? 'filings.json'));
}

document.getElementById('file').addEventListener('change', async (event) => {
  const [file] = event.target.files;
  event.target.value = ''; // so the same file can be chosen again
  if (!file) return;
  const loaded = await loadFile(file);
  showSource(file.name);
  showSamples(null);
  tell(loaded);
  window.scrollTo(0, 0);
  document.getElementById('opening').focus();
});

start();
