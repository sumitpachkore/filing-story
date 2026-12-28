// Draws the revenue and profit charts as SVG.
// Solid bar = as filed. Striped bar = our reading. Dashed outline = not in this file.
import { CHART_UNITS, revenueUnit } from './format.js';

const SVG = 'http://www.w3.org/2000/svg';
const SLOT_MIN = 31;   // narrowest year column (nine fit on a 320px phone); more than fit will scroll
const SLOT_ONE_LINE = 44; // below this, a year name goes on two lines: 2016 / -17
const BAR_MAX = 30;
const PLOT = 170;      // height of the bars from highest to lowest
const PLOT_PAIR = 200; // the same, when the charts sit side by side
const TOP = 22;        // room for a number above the tallest bar
const YEAR_LABEL = 26; // room for year names on one line
const LINE = 14;

const svg = (tag, attributes = {}, text) => {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (text !== undefined) node.textContent = text;
  return node;
};
const html = (tag, className, text = '') => Object.assign(document.createElement(tag), { className, textContent: text });

let watcher;
export function drawCharts(container, points) {
  watcher?.disconnect();
  container.replaceChildren();
  if (!points.length) return;

  const units = { revenue: revenueUnit(points.filter((p) => !p.missing).map((p) => p.revenue)), profit: 'lakh' };
  const charts = [
    { key: 'revenue', title: 'Revenue', unit: units.revenue },
    { key: 'profit', title: 'Profit or loss', unit: units.profit },
  ].map((chart) => {
    const figure = html('figure', 'chart');
    const caption = html('figcaption', '', `${chart.title}, in ₹ ${chart.unit}`);
    const hint = html('span', 'hint');
    caption.append(hint);
    const scroller = html('div', 'scroller');
    figure.append(caption, scroller);
    return { ...chart, figure, scroller, hint };
  });

  const pair = html('div', 'chart-pair');
  pair.append(...charts.map((c) => c.figure));
  container.append(pair, legend(points), table(points, units));

  let started = false;
  const draw = () => {
    // Side by side, both charts share one layout, so their zero lines and years line up.
    const sideBySide = charts[0].figure.offsetTop === charts[1].figure.offsetTop;
    const shared = sideBySide ? layout(points, ['revenue', 'profit'], PLOT_PAIR) : null;
    charts.forEach((chart) => drawOne(chart, shared ?? layout(points, [chart.key], PLOT)));
  };
  const drawOne = (chart, room) => {
    const width = chart.scroller.clientWidth;
    if (!width) return;
    const from = chart.scroller.scrollLeft;
    const scrolls = points.length * SLOT_MIN > width;
    chart.scroller.replaceChildren(columns(points, chart, width, room));
    chart.scroller.scrollLeft = started ? from : chart.scroller.scrollWidth; // open at the latest years
    chart.hint.textContent = scrolls ? `. Scroll sideways for all ${points.length} years.` : '';
    // A chart that scrolls must also be reachable by keyboard.
    if (scrolls) {
      chart.scroller.tabIndex = 0;
      chart.scroller.setAttribute('role', 'region');
      chart.scroller.setAttribute('aria-label', `${chart.title} chart, scrolls sideways`);
    } else {
      for (const name of ['tabindex', 'role', 'aria-label']) chart.scroller.removeAttribute(name);
    }
  };
  draw();
  started = true;
  watcher = new ResizeObserver(draw);
  watcher.observe(container);
}

// How much height goes above and below the zero line, for one chart or for both together.
function layout(points, keys, plot) {
  const shares = keys.map((key) => {
    const values = points.filter((p) => !p.missing).map((p) => p[key]);
    const low = Math.min(0, ...values);
    return low < 0 ? low / (low - Math.max(0, ...values)) : 0;
  });
  // With two charts, keep at least half the height above zero, so revenue stays readable.
  const share = keys.length > 1 ? Math.min(0.5, Math.max(...shares)) : shares[0];
  return { above: plot * (1 - share), below: plot * share };
}

function columns(points, { key, title, unit }, available, { above, below }) {
  const { label, full } = CHART_UNITS[unit];
  const slot = Math.max(SLOT_MIN, available / points.length);
  const bar = Math.min(BAR_MAX, slot * 0.62);
  const values = points.filter((p) => !p.missing).map((p) => p[key]);
  const high = Math.max(0, ...values);
  const low = Math.min(0, ...values);
  const scale = Math.min(high > 0 ? above / high : Infinity, low < 0 ? below / -low : Infinity, 1e6);
  const bottomRoom = below > 0 ? 18 : 0; // a loss has its number below the bar
  const zero = TOP + above;
  const twoLines = slot < SLOT_ONE_LINE;
  const height = TOP + above + below + bottomRoom + YEAR_LABEL + (twoLines ? LINE : 0);
  const width = slot * points.length;

  const root = svg('svg', { width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': `${title} by year, in ₹ ${unit}. The same figures are in the table below.` });
  const stripes = (name) => {
    const pattern = svg('pattern', { id: `${key}-${name}`, width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
    pattern.append(svg('rect', { width: 3, height: 6, class: `fill-${name}` }));
    return pattern;
  };
  const defs = svg('defs');
  defs.append(stripes('gain'), stripes('loss'));
  root.append(defs);

  points.forEach((point, i) => {
    const middle = slot * i + slot / 2;
    const group = svg('g');
    if (point.missing) {
      const boxHeight = 92;
      const top = Math.max(2, zero - boxHeight);
      group.append(
        svg('title', {}, `${point.name}: ${point.why}`),
        svg('rect', { x: middle - bar / 2, y: top, width: bar, height: zero - top, class: 'gap-box' }),
        svg('text', { x: middle, y: (top + zero) / 2, transform: `rotate(-90 ${middle} ${(top + zero) / 2})`, class: 'gap-text', dy: '.35em' },
          point.why.includes('read') ? 'unreadable' : 'not in file'),
      );
    } else {
      const value = point[key];
      const size = Math.max(Math.abs(value) * scale, value === 0 ? 0 : 1.5);
      const kind = value < 0 ? 'loss' : 'gain';
      group.append(
        svg('title', {}, `${point.name}: ${full(value)}${point.reading ? ' (our reading)' : ''}`),
        svg('path', {
          d: roundedBar(middle - bar / 2, zero, bar, size, value < 0),
          class: point.reading ? `reading-${kind}` : `fill-${kind}`,
          ...(point.reading && { fill: `url(#${key}-${kind})` }),
        }),
        svg('text', { x: middle, y: value < 0 ? zero + size + 14 : zero - size - 6, class: 'value' }, label(value) + (point.warned ? ' ?' : '')),
      );
    }
    const yearLabel = (text, y) => group.append(svg('text', { x: middle, y, class: 'year-label' }, text));
    if (twoLines) {
      yearLabel(point.name.slice(0, 4), height - 6 - LINE);
      yearLabel(point.name.slice(4), height - 6);
    } else {
      yearLabel(slot < 56 ? point.name.slice(2) : point.name, height - 6);
    }
    root.append(group);
  });
  root.append(svg('line', { x1: 0, x2: width, y1: zero, y2: zero, class: 'baseline' }));
  return root;
}

// Flat on the zero line, rounded at the far end.
function roundedBar(x, zero, width, size, down) {
  const r = Math.min(3, size, width / 2);
  const s = down ? 1 : -1;
  const end = zero + s * size;
  return `M${x} ${zero}V${end - s * r}Q${x} ${end} ${x + r} ${end}H${x + width - r}Q${x + width} ${end} ${x + width} ${end - s * r}V${zero}Z`;
}

function legend(points) {
  const list = html('ul', 'legend');
  const item = (kind, text) => {
    const li = html('li', '');
    li.append(html('span', `key key-${kind}`), text);
    list.append(li);
  };
  item('gain', 'As filed');
  if (points.some((p) => p.profit < 0)) item('loss', 'A loss');
  if (points.some((p) => p.reading)) item('reading', 'Our reading of the filing');
  if (points.some((p) => p.missing)) item('gap', 'No usable accounts');
  return list;
}

function table(points, units) {
  const details = html('details', 'chart-table');
  const grid = html('table', '');
  const row = (cells, tag) => {
    const tr = html('tr', '');
    tr.append(...cells.map((text, i) => {
      const cell = html(i === 0 ? 'th' : tag, '', text);
      if (cell.tagName === 'TH') cell.scope = tag === 'th' ? 'col' : 'row';
      return cell;
    }));
    return tr;
  };
  const head = html('thead', '');
  head.append(row(['Year', 'Revenue', 'Profit'], 'th'));
  const body = html('tbody', '');
  body.append(...points.map((p) => (p.missing
    ? row([p.name, p.why, '–'], 'td')
    : row([p.name + (p.reading ? ' (our reading)' : ''), CHART_UNITS[units.revenue].full(p.revenue), CHART_UNITS[units.profit].full(p.profit)], 'td'))));
  grid.append(head, body);
  details.append(html('summary', '', 'See these figures as a table'), grid);
  return details;
}
